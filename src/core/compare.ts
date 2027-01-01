import { fromBase64, toBase64 } from './crypto'
import { latest, type Row } from './rows'

/**
 * Finds out what two devices do not share, without sending what they do.
 *
 * Counting changes says what is new, but not whether something got lost on the way: a phone that was full, a browser
 * restored from a backup. Ids alone would not tell either, since an older version of a note has the same one. So each
 * row is boiled down to a number made of its id and the time of every field. All of them added up say whether two
 * devices have the same. If not, the rows are sorted into groups by id, and the sums of the groups say where to look.
 */

/** Two numbers of 32 bits (cyrb53). Good against chance, not against an attacker, who cannot get in here without the key. */
function hash(s: string): [number, number] {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return [a >>> 0, b >>> 0]
}

interface Mark {
  /** Says which group it belongs to. Stays the same when the row changes. */
  group: number
  version: [number, number]
}
/** Rows are never changed in place, so each is only worked out once. */
const known = new WeakMap<Row, Mark>()
function markOf(r: Row): Mark {
  let m = known.get(r)
  if (!m) {
    // Of a deleted row, only that it is gone.
    const rest = r.del ? '' : `${r.made ?? ''} ${Object.keys(r.t).sort().map((k) => `${k} ${r.t[k]}`).join(' ')}`
    known.set(r, (m = { group: hash(r.id)[0], version: r.stub ?? hash(`${r.id} ${r.life ?? ''} ${r.del ?? ''} ${rest}`) }))
  }
  return m
}

/** Enough of a row to go on comparing it, without having it. Its contents cannot be worked out from that. */
export const stubOf = (r: Row): Row => ({ id: r.id, kind: r.kind, f: {}, t: { '': latest(r) }, stub: markOf(r).version })

/** The same on two devices if they have the same. */
export function sumOf(rows: Row[]): string {
  let a = 0
  let b = 0
  for (const r of rows) {
    const { version } = markOf(r)
    a = (a + version[0]) >>> 0
    b = (b + version[1]) >>> 0
  }
  return `${rows.length}.${a.toString(36)}.${b.toString(36)}`
}

/** About 16 rows in a group: 16 kB for 50,000 rows, and one missing row brings some 12 along. */
const groupsFor = (n: number) => 2 ** Math.min(12, Math.max(4, Math.ceil(Math.log2(n / 16 || 1))))

function sums(rows: Row[], n: number) {
  const out = new Uint32Array(n)
  for (const r of rows) {
    const m = markOf(r)
    out[m.group % n] += m.version[0]
  }
  return out
}

/** What a device has, in short. */
export function partsOf(rows: Row[]): string {
  const s = sums(rows, groupsFor(rows.length))
  const b = new DataView(new ArrayBuffer(s.length * 4))
  s.forEach((x, i) => b.setUint32(i * 4, x))
  return toBase64(new Uint8Array(b.buffer))
}

/** The rows in every group that is not the same there. In the order of the groups, so that whole ones arrive if it is cut off. */
export function unlike(rows: Row[], parts: string): Row[] {
  const b = fromBase64(parts)
  const n = b.length / 4
  if (!Number.isInteger(n) || n < 1 || n > 4096) throw new Error('The other device sent something this version does not understand.')
  const theirs = new DataView(b.buffer)
  const mine = sums(rows, n)
  const group = (r: Row) => markOf(r).group % n
  return rows.filter((r) => !r.stub && mine[group(r)] !== theirs.getUint32(group(r) * 4)).sort((x, y) => group(x) - group(y))
}
