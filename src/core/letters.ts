import { aesKey, derive, open, seal, sha256, text, toBase64, unzip, utf8, zip } from './crypto'
import { isRow, type Row } from './rows'
import type { Host } from './sync'

type Bytes = Uint8Array<ArrayBuffer>

/**
 * Syncing between devices that are never awake at the same time, which phones and laptops rarely are.
 *
 * Each device has one letter in a shared box: everything the other has not confirmed yet, and how far it has read
 * itself. A letter replaces the one before and can be read any number of times, so nothing has to arrive in order,
 * or only once, or at all. The box sees sealed bytes.
 */
export interface Box {
  put(name: string, data: Bytes): Promise<void>
  get(name: string): Promise<Bytes | undefined>
  drop(name: string): Promise<void>
}
export interface Mark {
  epoch: string
  rev: number
}
interface Letter {
  v: 1
  device: string
  name: string
  epoch: string
  rev: number
  /** How far the writer has read our changes. */
  read?: Mark
  rows: Row[]
}
/** What has to be remembered about the other device. */
export interface Mate {
  secret: Bytes
  role: 'a' | 'b'
  device?: string
  name?: string
  /** How far the other device has read our changes. */
  read?: Mark
}

const keyFor = async (m: Mate) => aesKey(await derive(m.secret, 'letters'))
const other = (m: Mate) => (m.role === 'a' ? 'b' : 'a')
/** A recording's name in the box must not say which recording it is: the same picture could be recognised. */
const nameOf = async (m: Mate, id: string) => `m-${toBase64(await derive(m.secret, `media/${id}`)).slice(0, 32)}`

export async function send(box: Box, host: Host, mate: Mate): Promise<{ rows: number }> {
  const from = mate.read?.epoch === host.epoch ? mate.read.rev : 0
  const { rows, rev } = host.changes(from, from && mate.device ? mate.device : '')
  const letter: Letter = { v: 1, device: host.device, name: host.name, epoch: host.epoch, rev, read: mate.device ? host.cursor(mate.device) : undefined, rows }
  await box.put(mate.role, await seal(await keyFor(mate), await zip(utf8(JSON.stringify(letter))), mate.role))
  return { rows: rows.length }
}

/** Leaves recordings and pictures the other one lacks. */
export async function sendMedia(box: Box, host: Host, mate: Mate, ids: string[]) {
  const key = await keyFor(mate)
  for (const id of ids) {
    const b = await host.blob(id)
    if (b) await box.put(await nameOf(mate, id), await seal(key, b.data, `${id} ${b.type}`))
  }
}

export async function receive(box: Box, host: Host, mate: Mate): Promise<{ mate: Mate; rows: number } | undefined> {
  const raw = await box.get(other(mate))
  if (!raw) return
  let letter: Letter
  try {
    letter = JSON.parse(text(await unzip(await open(await keyFor(mate), raw, other(mate)))))
  } catch {
    throw new Error('A letter could not be opened. Connect these devices again.')
  }
  if (letter.device === host.device) throw new Error('This is the same device.')
  const at = host.cursor(letter.device)
  const news = at?.epoch !== letter.epoch || at.rev < letter.rev
  const rows = news ? letter.rows.filter(isRow) : []
  if (news) {
    await host.apply(rows, letter.device)
    await host.setCursor(letter.device, letter.epoch, letter.rev)
  }
  return { mate: { ...mate, device: letter.device, name: letter.name, ...(letter.read ? { read: letter.read } : {}) }, rows: rows.length }
}

/** Fetches what is still missing here. Things not left in the box yet come another time. */
export async function receiveMedia(box: Box, host: Host, mate: Mate, typeOf: (id: string) => string): Promise<string[]> {
  const key = await keyFor(mate)
  const got: string[] = []
  for (const id of await host.missing()) {
    const name = await nameOf(mate, id)
    const raw = await box.get(name)
    if (!raw) continue
    const type = typeOf(id)
    const data = await open(key, raw, `${id} ${type}`).catch(() => undefined)
    if (!data || (await sha256(data)) !== id) continue
    await host.store(id, type, data)
    got.push(id)
    await box.drop(name)
  }
  return got
}
