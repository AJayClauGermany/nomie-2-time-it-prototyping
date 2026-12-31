import { join, text, unzip, utf8, zip } from './crypto'

type Bytes = Uint8Array<ArrayBuffer>
export interface Entry {
  name: string
  data: Bytes
  /** Pictures and recordings are compressed already. */
  stored?: boolean
}

/** An ordinary .zip, as every system opens it. No library, since it is only this much. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n
})
export function crc32(data: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const LOCAL = 0x04034b50
const CENTRAL = 0x02014b50
const END = 0x06054b50
/** The names are UTF-8. */
const FLAGS = 0x800
/** 1 January 1980, the earliest there is. The real dates are in the file itself. */
const DATE = 0x21

function record(size: number, fill: (v: DataView<ArrayBuffer>) => void): Bytes {
  const b = new Uint8Array(size)
  fill(new DataView(b.buffer))
  return b
}

export async function toZip(entries: Entry[]): Promise<Bytes> {
  if (entries.length > 0xfffe) throw new Error('Too many files for one zip.')
  const parts: Bytes[] = []
  const list: Bytes[] = []
  let at = 0
  for (const e of entries) {
    const name = utf8(e.name)
    const body = e.stored ? e.data : await zip(e.data)
    const crc = crc32(e.data)
    // The same twelve fields stand before the file and in the list at the end.
    const about = (v: DataView, from: number) => {
      v.setUint16(from, 20, true)
      v.setUint16(from + 2, FLAGS, true)
      v.setUint16(from + 4, e.stored ? 0 : 8, true)
      v.setUint16(from + 8, DATE, true)
      v.setUint32(from + 10, crc, true)
      v.setUint32(from + 14, body.length, true)
      v.setUint32(from + 18, e.data.length, true)
      v.setUint16(from + 22, name.length, true)
    }
    const start = at
    parts.push(record(30, (v) => (v.setUint32(0, LOCAL, true), about(v, 4))), name, body)
    list.push(record(46, (v) => (v.setUint32(0, CENTRAL, true), v.setUint16(4, 20, true), about(v, 6), v.setUint32(42, start, true))), name)
    at += 30 + name.length + body.length
    if (at > 0xffffffff) throw new Error('Too much for one zip.')
  }
  const size = list.reduce((n, b) => n + b.length, 0)
  const end = record(22, (v) => {
    v.setUint32(0, END, true)
    v.setUint16(8, entries.length, true)
    v.setUint16(10, entries.length, true)
    v.setUint32(12, size, true)
    v.setUint32(16, at, true)
  })
  return join(...parts, ...list, end)
}

export const isZip = (b: Uint8Array) => b.length > 21 && b[0] === 0x50 && b[1] === 0x4b

/** Also what other programs packed, as long as it is neither encrypted nor larger than 4 GB. */
export async function fromZip(b: Bytes): Promise<Map<string, () => Promise<Bytes>>> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const broken = () => new Error('This zip is damaged or incomplete.')
  let end = b.length - 22
  while (end >= 0 && v.getUint32(end, true) !== END) end--
  if (end < 0) throw broken()
  const out = new Map<string, () => Promise<Bytes>>()
  try {
    let at = v.getUint32(end + 16, true)
    for (let n = v.getUint16(end + 10, true); n > 0; n--) {
      if (v.getUint32(at, true) !== CENTRAL) throw broken()
      const [method, crc, packed, size] = [v.getUint16(at + 10, true), v.getUint32(at + 16, true), v.getUint32(at + 20, true), v.getUint32(at + 24, true)]
      const [name, extra, note] = [28, 30, 32].map((k) => v.getUint16(at + k, true))
      const from = v.getUint32(at + 42, true)
      out.set(text(b.subarray(at + 46, at + 46 + name)), async () => {
        const start = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true)
        const body = b.slice(start, start + packed)
        if (method !== 0 && method !== 8) throw broken()
        const data = method ? await unzip(body).catch(() => Promise.reject(broken())) : body
        if (data.length !== size || crc32(data) !== crc) throw broken()
        return data
      })
      at += 46 + name + extra + note
    }
  } catch (e) {
    throw e instanceof RangeError ? broken() : e
  }
  return out
}
