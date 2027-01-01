import { partsOf, sumOf, unlike } from './compare'
import { aesKey, derive, open, seal, sha256, text, toBase64, unzip, utf8, zip } from './crypto'
import { readRows, slim, type Row } from './rows'
import { maySend, VERSION, type Host } from './sync'

type Bytes = Uint8Array<ArrayBuffer>

/**
 * Syncing between devices that are never awake at the same time, which phones and laptops rarely are.
 *
 * Each device has one letter in a shared box: everything the other has not confirmed yet, and how far it has read
 * itself. A letter replaces the one before and can be read any number of times, so nothing has to arrive in order,
 * or only once, or at all. The box sees sealed bytes.
 *
 * It also says what the writer has: one number for everything, which shows the reader whether something got lost. A
 * writer who does not know the reader yet, or found something missing, adds the numbers of all groups. Those are
 * answered for as long as that letter lies in the box, so the answer can get lost as well.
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
  v: number
  device: string
  name: string
  epoch: string
  rev: number
  /** How far the writer has read our changes. */
  read?: Mark
  rows: Row[]
  /** Everything the writer had, in one number. */
  sum?: string
  /** The same in groups: a question for whatever is not in there. */
  parts?: string
  /** The rows contain an answer to such a question, so they count even if nothing is new. */
  answer?: true
}
/** What has to be remembered about the other device. */
export interface Mate {
  secret: Bytes
  role: 'a' | 'b'
  device?: string
  name?: string
  /** How far the other device has read our changes. */
  read?: Mark
  /** What the other device understands. 1 until it said something else. */
  v?: number
}

const keyFor = async (m: Mate) => aesKey(await derive(m.secret, 'letters'))
const other = (m: Mate) => (m.role === 'a' ? 'b' : 'a')
/** A recording's name in the box must not say which recording it is: the same picture could be recognised. */
const nameOf = async (m: Mate, id: string) => `m-${toBase64(await derive(m.secret, `media/${id}`)).slice(0, 32)}`

/** `parts` is what the other one asked, `ask` whether to ask as well. */
export async function send(box: Box, host: Host, mate: Mate, { parts, ask }: { parts?: string; ask?: boolean } = {}): Promise<{ rows: number }> {
  const from = mate.read?.epoch === host.epoch ? mate.read.rev : 0
  const all = host.changes(0, '').rows
  const { rows: news, rev } = host.changes(from, from && mate.device ? mate.device : '')
  const answer = parts ? unlike(all, parts) : []
  const rows = (!parts ? news : from ? [...new Set([...news, ...answer])] : answer).filter((r) => maySend(host, r))
  const read = mate.device ? host.cursor(mate.device) : undefined
  const letter: Letter = {
    v: VERSION, device: host.device, name: host.name, epoch: host.epoch, rev, read, rows: (mate.v ?? 1) < 2 ? rows : rows.map(slim),
    sum: sumOf(all), ...(ask || !read ? { parts: partsOf(all) } : {}), ...(parts ? { answer: true } : {}),
  }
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

export interface News {
  mate: Mate
  rows: number
  /** Whether both have the same. Unknown while one of them has not read everything yet. */
  same?: boolean
  /** What the other one asked. */
  parts?: string
}

export async function receive(box: Box, host: Host, mate: Mate): Promise<News | undefined> {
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
  // A lower number is news as well: the writer lost its last changes in a crash, and counts on from there.
  const news = at?.epoch !== letter.epoch || at.rev !== letter.rev
  const rows = news || letter.answer ? readRows(letter.rows) : []
  // They can only be compared if the writer had read everything from here.
  const caughtUp = letter.read?.epoch === host.epoch && letter.read.rev === host.changes(Number.MAX_SAFE_INTEGER, '').rev
  if (rows.length) await host.apply(rows, letter.device)
  if (news) {
    await host.setCursor(letter.device, letter.epoch, letter.rev)
  }
  return {
    // Without it, the writer starts over, for example because it takes what it did not before.
    mate: { ...mate, device: letter.device, name: letter.name, v: letter.v, read: letter.read },
    rows: rows.length,
    ...(letter.sum && caughtUp ? { same: letter.sum === sumOf(host.changes(0, '').rows) } : {}),
    ...(letter.parts ? { parts: letter.parts } : {}),
  }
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
