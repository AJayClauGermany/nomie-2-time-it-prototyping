import { aesKey, join, open, passphraseKey, randomKey, seal, text, toBase64, unzip, utf8, zip } from './crypto'
import { isRow, type Row } from './rows'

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

export async function pack(b: Bundle, pass: string, rounds?: number): Promise<Uint8Array<ArrayBuffer>> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await passphraseKey(pass, salt, rounds)
  const parts: Uint8Array[] = []
  const add = async (data: Uint8Array<ArrayBuffer>, about: string) => {
    const sealed = await seal(key, data, about)
    const size = new Uint8Array(4)
    new DataView(size.buffer).setUint32(0, sealed.length)
    parts.push(size, sealed)
  }
  const head = { device: b.device, name: b.name, rows: b.rows, media: b.media.map(({ id, type }) => ({ id, type })) }
  await add(await zip(utf8(JSON.stringify(head))), 'rows')
  // Recordings and pictures are compressed already.
  for (const m of b.media) await add(m.data, m.id)
  return join(MAGIC, new Uint8Array([1]), salt, ...parts)
}

export async function unpack(file: Uint8Array<ArrayBuffer>, pass: string, rounds?: number): Promise<Bundle> {
  if (text(file.subarray(0, MAGIC.length)) !== 'TIMEIT1' || file[MAGIC.length] !== 1) throw new Error('This is not a Time It file.')
  let at = MAGIC.length + 1
  const key = await passphraseKey(pass, file.slice(at, (at += 16)), rounds)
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
  return { device: String(head.device), name: String(head.name), rows: head.rows.filter(isRow), media }
}

/** Easy to read out loud, hard to guess: five of 1,024 short words are 50 bits, slowed down by PBKDF2. */
export function phrase(words: string[]): string {
  const pick = crypto.getRandomValues(new Uint32Array(5))
  return [...pick].map((n) => words[n % words.length]).join('-')
}
export { aesKey, randomKey, toBase64 }
