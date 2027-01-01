import type { Row } from '../core/rows'
import { trying } from './space'

/** A row as this device keeps it: with the order it changed in, and which device it came from. */
export interface Stored {
  id: string
  row: Row
  rev: number
  from?: string
  /** What `rev` was when it began here, or 0 if another device had it first. */
  first?: number
  /** Deleted on this device only, and when. The row itself is as it was. */
  hid?: string
  /** No other device ever had it, and none will hear of it. */
  own?: true
}
export interface StoredBlob {
  id: string
  type: string
  data: ArrayBuffer
  /** When it was stored here. */
  at?: number
}

/**
 * IndexedDB, because it is the only storage all WebKit versions have for this much data: WebKitGTK, which Tauri uses
 * on Linux, has no file system access from the web. Contents are plain buffers, since blobs in IndexedDB have a long
 * history of bugs in Safari.
 */
const opening = new Map<string, Promise<IDBDatabase>>()
/** The person's own data, and a copy of it to try something out on. */
export const REAL = 'time-it'
export const TRIAL = 'time-it-trial'
const HERE = trying ? TRIAL : REAL

/**
 * Reading 50,000 small records takes IndexedDB 1.8 seconds, and the same rows in packs 0.1. So a change is written as
 * a record of its own, in the moment it happens, and moved into its pack when there is time. Which pack a row
 * belongs to follows from its id, so tabs need not agree on anything.
 */
const PACKS = 128
interface Pack {
  id: number
  rows: Stored[]
}
export function packOf(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0
  return (h >>> 0) % PACKS
}

function database(name = HERE): Promise<IDBDatabase> {
  const have = opening.get(name)
  if (have) return have
  const db = new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(name, 2)
    r.onupgradeneeded = (e) => {
      if (e.oldVersion < 1) {
        r.result.createObjectStore('rows', { keyPath: 'id' })
        r.result.createObjectStore('blobs', { keyPath: 'id' })
        r.result.createObjectStore('local')
      }
      r.result.createObjectStore('packs', { keyPath: 'id' })
    }
    r.onsuccess = () => {
      r.result.onversionchange = () => r.result.close()
      resolve(r.result)
    }
    r.onerror = () => reject(r.error ?? new Error('The storage could not be opened.'))
    r.onblocked = () => reject(new Error('Another tab is using an older version. Close it and try again.'))
  })
  opening.set(name, db)
  return db
}

type StoreName = 'rows' | 'blobs' | 'local'

async function run<T>(store: StoreName, mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void, name = HERE): Promise<T | undefined> {
  const db = await database(name)
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode)
    const r = work(tx.objectStore(store))
    // Without this it ends when nothing more is asked of it, which can be after the page was closed.
    if (mode === 'readwrite') tx.commit()
    tx.oncomplete = () => resolve(r ? r.result : undefined)
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('The storage refused a change.'))
  })
}

const finished = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('The storage refused a change.'))
  })

export async function allRows(name = HERE): Promise<Stored[]> {
  const tx = (await database(name)).transaction(['rows', 'packs'], 'readonly')
  const packs = tx.objectStore('packs').getAll() as IDBRequest<Pack[]>
  const loose = tx.objectStore('rows').getAll() as IDBRequest<Stored[]>
  await finished(tx)
  const out = new Map<string, Stored>()
  for (const p of packs.result) for (const r of p.rows) out.set(r.id, r)
  for (const r of loose.result) out.set(r.id, r)
  return [...out.values()]
}
/** Writes in the moment it is called. An import goes straight into the packs, where nothing is lost if it is cut off. */
export const putRows = (rows: Stored[]) => (rows.length > 1000 ? tidy(rows) : run('rows', 'readwrite', (s) => rows.forEach((r) => void s.put(r))))

/**
 * Moves rows into their packs, in one transaction: either all of them are there afterwards, or everything is as it
 * was. It also makes a deletion final, since the pack still has what was deleted until then.
 */
export async function tidy(more: Stored[] = [], name = HERE) {
  const tx = (await database(name)).transaction(['rows', 'packs'], 'readwrite')
  const rows = tx.objectStore('rows')
  const packs = tx.objectStore('packs')
  const loose = rows.getAll() as IDBRequest<Stored[]>
  loose.onsuccess = () => {
    const by = new Map<number, Map<string, Stored>>()
    for (const r of [...loose.result, ...more]) {
      const k = packOf(r.id)
      const pack = by.get(k) ?? by.set(k, new Map()).get(k)!
      if ((pack.get(r.id)?.rev ?? -1) <= r.rev) pack.set(r.id, r)
    }
    for (const [id, changed] of by) {
      const old = packs.get(id) as IDBRequest<Pack | undefined>
      old.onsuccess = () => packs.put({ id, rows: [...(old.result?.rows ?? []).filter((r) => !changed.has(r.id)), ...changed.values()] } satisfies Pack)
    }
    for (const r of loose.result) rows.delete(r.id)
  }
  await finished(tx)
}

/** As if they had never been here. */
export async function forgetRows(ids: ReadonlySet<string>, name = HERE) {
  const tx = (await database(name)).transaction(['rows', 'packs'], 'readwrite')
  for (const id of ids) tx.objectStore('rows').delete(id)
  const packs = tx.objectStore('packs')
  for (const k of new Set([...ids].map(packOf))) {
    const old = packs.get(k) as IDBRequest<Pack | undefined>
    old.onsuccess = () => old.result && packs.put({ id: k, rows: old.result.rows.filter((r) => !ids.has(r.id)) } satisfies Pack)
  }
  await finished(tx)
}

/** A trial has only the files that were added in it. The others are still where they were. */
export const getBlob = async (id: string) => (await run<StoredBlob>('blobs', 'readonly', (s) => s.get(id))) ?? (trying ? run<StoredBlob>('blobs', 'readonly', (s) => s.get(id), REAL) : undefined)
export const putBlob = (b: StoredBlob, name = HERE) => run('blobs', 'readwrite', (s) => void s.put({ at: Date.now(), ...b }), name)
export const dropBlob = (id: string) => run('blobs', 'readwrite', (s) => void s.delete(id))
export const blobIds = async (): Promise<string[]> => ((await run('blobs', 'readonly', (s) => s.getAllKeys())) as string[]) ?? []

/** Things that belong to this device and never sync. */
export const getLocal = async <T>(key: string, name = HERE): Promise<T | undefined> => (await run('local', 'readonly', (s) => s.get(key), name)) as T | undefined
export const putLocal = (key: string, value: unknown, name = HERE) => run('local', 'readwrite', (s) => void (value === undefined ? s.delete(key) : s.put(value, key)), name)

export async function erase(name = HERE) {
  const db = await opening.get(name)
  db?.close()
  opening.delete(name)
  await new Promise<void>((resolve, reject) => {
    const r = indexedDB.deleteDatabase(name)
    r.onsuccess = () => resolve()
    r.onerror = () => reject(r.error)
    r.onblocked = () => reject(new Error('Close the other tabs of this app first.'))
  })
}
