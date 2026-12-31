import { aesKey, derive, join, open, passphraseKey, seal, text, unzip, utf8, zip } from './crypto'
import { readRows, type Row } from './rows'

/**
 * Everything, or everything since a moment, in one encrypted file. It needs nothing but a way to move a file, and
 * phones have a good one: the share sheet, so AirDrop and Nearby Share work without any code of ours.
 *
 * Layout: "TIMEIT1" · kind (1 byte) · salt (16) · sealed parts, each preceded by its length (4 bytes).
 * The first part is the rows, the rest are recordings and pictures.
 */
const MAGIC = utf8('TIMEIT1')

export interface Bundle {
  device: string
  name: string
  rows: Row[]
  media: { id: string; type: string; data: Uint8Array<ArrayBuffer> }[]
}

/** With a passphrase for anyone, or with the key two devices share already, so nothing has to be typed. */
const PASSPHRASE = 1
const PAIRED = 2
type Lock = string | Uint8Array<ArrayBuffer>
const keyOf = async (lock: Lock, salt: Uint8Array<ArrayBuffer>, rounds?: number) => (typeof lock === 'string' ? passphraseKey(lock, salt, rounds) : aesKey(await derive(join(lock, salt), 'file')))

/** Whether a file is meant for a device it was paired with. */
export const isPaired = (file: Uint8Array) => file[MAGIC.length] === PAIRED

export async function pack(b: Bundle, pass: Lock, rounds?: number): Promise<Uint8Array<ArrayBuffer>> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await keyOf(pass, salt, rounds)
  const parts: Uint8Array[] = []
  const add = async (data: Uint8Array<ArrayBuffer>, about: string) => {
    const sealed = await seal(key, data, about)
    const size = new Uint8Array(4)
    new DataView(size.buffer).setUint32(0, sealed.length)
    parts.push(size, sealed)
  }
  // The rows as every version reads them: nobody knows which one will open this.
  const head = { device: b.device, name: b.name, rows: b.rows, media: b.media.map(({ id, type }) => ({ id, type })) }
  await add(await zip(utf8(JSON.stringify(head))), 'rows')
  // Recordings and pictures are compressed already.
  for (const m of b.media) await add(m.data, m.id)
  return join(MAGIC, new Uint8Array([typeof pass === 'string' ? PASSPHRASE : PAIRED]), salt, ...parts)
}

export async function unpack(file: Uint8Array<ArrayBuffer>, pass: Lock, rounds?: number): Promise<Bundle> {
  if (text(file.subarray(0, MAGIC.length)) !== 'TIMEIT1' || ![PASSPHRASE, PAIRED].includes(file[MAGIC.length])) throw new Error('This is not a Time It file.')
  let at = MAGIC.length + 1
  const key = await keyOf(pass, file.slice(at, (at += 16)), rounds)
  const next = async (about: string) => {
    const size = new DataView(file.buffer, file.byteOffset + at, 4).getUint32(0)
    at += 4
    if (at + size > file.length) throw new Error('This file is incomplete.')
    return open(key, file.slice(at, (at += size)), about)
  }
  let head: Bundle
  try {
    head = JSON.parse(text(await unzip(await next('rows'))))
  } catch (e) {
    if (e instanceof Error && e.message.includes('incomplete')) throw e
    throw new Error('Wrong passphrase, or the file is damaged.')
  }
  const media: Bundle['media'] = []
  for (const m of head.media) media.push({ ...m, data: await next(m.id) })
  return { device: String(head.device), name: String(head.name), rows: readRows(head.rows), media }
}

/** Easy to read out loud, hard to guess: 48 random bits as made-up words, slowed down by PBKDF2. */
export function phrase(): string {
  const [c, v] = ['bdfghjklmnprstvz', 'aiou']
  return [...crypto.getRandomValues(new Uint16Array(3))].map((n) => c[n >> 12] + v[(n >> 10) & 3] + c[(n >> 6) & 15] + v[(n >> 4) & 3] + c[n & 15]).join('-')
}
