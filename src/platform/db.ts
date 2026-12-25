import type { Row } from '../core/rows'

/** A row as this device keeps it: with the order it changed in, and which device it came from. */
export interface Stored {
  id: string
  row: Row
  rev: number
  from?: string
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
let opening: Promise<IDBDatabase> | undefined
const NAME = 'time-it'

function database(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(NAME, 1)
    r.onupgradeneeded = () => {
      r.result.createObjectStore('rows', { keyPath: 'id' })
      r.result.createObjectStore('blobs', { keyPath: 'id' })
      r.result.createObjectStore('local')
    }
    r.onsuccess = () => {
      r.result.onversionchange = () => r.result.close()
      resolve(r.result)
    }
    r.onerror = () => reject(r.error ?? new Error('The storage could not be opened.'))
    r.onblocked = () => reject(new Error('Another tab is using an older version. Close it and try again.'))
  })
  return opening
}

type StoreName = 'rows' | 'blobs' | 'local'

async function run<T>(store: StoreName, mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode)
    const r = work(tx.objectStore(store))
    // Without this it ends when nothing more is asked of it, which can be after the page was closed.
    if (mode === 'readwrite') tx.commit()
    tx.oncomplete = () => resolve(r ? r.result : undefined)
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('The storage refused a change.'))
  })
}

export const allRows = async (): Promise<Stored[]> => (await run('rows', 'readonly', (s) => s.getAll() as IDBRequest<Stored[]>)) ?? []
export const putRows = (rows: Stored[]) => run('rows', 'readwrite', (s) => rows.forEach((r) => void s.put(r)))

export const getBlob = (id: string) => run<StoredBlob>('blobs', 'readonly', (s) => s.get(id))
export const putBlob = (b: StoredBlob) => run('blobs', 'readwrite', (s) => void s.put({ at: Date.now(), ...b }))
export const dropBlob = (id: string) => run('blobs', 'readwrite', (s) => void s.delete(id))
export const blobIds = async (): Promise<string[]> => ((await run('blobs', 'readonly', (s) => s.getAllKeys())) as string[]) ?? []

/** Things that belong to this device and never sync. */
export const getLocal = async <T>(key: string): Promise<T | undefined> => (await run('local', 'readonly', (s) => s.get(key))) as T | undefined
export const putLocal = (key: string, value: unknown) => run('local', 'readwrite', (s) => void s.put(value, key))

export async function erase() {
  const db = await database()
  db.close()
  opening = undefined
  await new Promise<void>((resolve, reject) => {
    const r = indexedDB.deleteDatabase(NAME)
    r.onsuccess = () => resolve()
    r.onerror = () => reject(r.error)
    r.onblocked = () => reject(new Error('Close the other tabs of this app first.'))
  })
}
