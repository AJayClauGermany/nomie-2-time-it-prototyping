import type { Kind } from './types'

/**
 * Storage that several devices can change without asking each other.
 *
 * Every field carries the time it was last set, from a hybrid logical clock. Merging keeps the newest value of
 * each field, so it does not matter in which order, or how often, devices exchange rows. Laps and answers are rows
 * of their own, so two devices can add them to the same stopwatch at once.
 *
 * Deleting wins over anything done elsewhere at the same time, and empties the row. What remains is the fact that it
 * is gone, so nothing deleted lingers in storage, in a file, or on its way to another device. Taking a deletion back
 * starts the row again with `life`, and a newer life replaces an older one whole.
 */
export interface Row {
  id: string
  kind: Kind
  /** The values. */
  f: Record<string, unknown>
  /** When each was set. */
  t: Record<string, string>
  /** When it was deleted. */
  del?: string
  /** When it was last brought back. */
  life?: string
}

/** Wall-clock time that never runs backwards and never repeats. Stamps sort as text. */
export class Hlc {
  #ms = 0
  #n = 0
  constructor(
    readonly device: string,
    readonly now: () => number = Date.now,
  ) {}

  stamp(): string {
    const ms = this.now()
    if (ms > this.#ms) {
      this.#ms = ms
      this.#n = 0
    } else this.#n++
    return `${this.#ms.toString(36).padStart(9, '0')}.${this.#n.toString(36).padStart(4, '0')}.${this.device}`
  }

  /** Learn from another device, so that whatever happens here next counts as later. */
  see(stamp: string) {
    const [ms, n] = stamp.split('.')
    const at = parseInt(ms, 36)
    if (at > this.#ms) {
      this.#ms = at
      this.#n = parseInt(n, 36)
    } else if (at === this.#ms) this.#n = Math.max(this.#n, parseInt(n, 36))
  }
}

export const stampMs = (stamp: string) => parseInt(stamp.split('.')[0], 36)

/** The latest stamp anywhere in a row. */
export function latest(row: Row): string {
  let max = row.del ?? row.life ?? ''
  for (const k in row.t) if (row.t[k] > max) max = row.t[k]
  return max
}

export const alive = (row: Row): boolean => !row.del

export const gone = (row: Row, stamp: string): Row => ({ id: row.id, kind: row.kind, f: {}, t: {}, del: stamp, ...(row.life ? { life: row.life } : {}) })

/** The newest of each field. Returns `a` itself when `b` adds nothing, so callers can tell. */
export function merge(a: Row | undefined, b: Row): Row {
  // Written by a version, or a person, that left something in a deleted row.
  if (b.del && Object.keys(b.t).length) b = gone(b, b.del)
  if (!a) return b
  if ((a.life ?? '') !== (b.life ?? '')) return (a.life ?? '') > (b.life ?? '') ? a : b
  if (a.del || b.del) return (a.del ?? '') >= (b.del ?? '') ? a : b
  let out = a
  const own = () => (out === a ? (out = { ...a, f: { ...a.f }, t: { ...a.t } }) : out)
  for (const k in b.t) {
    if (!(k in a.t) || b.t[k] > a.t[k]) {
      const o = own()
      o.t[k] = b.t[k]
      if (b.f[k] === undefined) delete o.f[k]
      else o.f[k] = b.f[k]
    }
  }
  return out
}

/** Set fields. `undefined` clears one. Writing to a deleted row starts a new life, with only what is given here. */
export function write(row: Row | undefined, kind: Kind, id: string, fields: Record<string, unknown>, stamp: string): Row {
  const next: Row = !row ? { id, kind, f: {}, t: {} } : row.del ? { id, kind, f: {}, t: {}, life: stamp } : { ...row, f: { ...row.f }, t: { ...row.t } }
  for (const [k, v] of Object.entries(fields)) {
    if (k === 'id') continue
    if (v === undefined) delete next.f[k]
    else next.f[k] = v
    next.t[k] = stamp
  }
  return next
}

/** A row from outside: checked before it is trusted. */
export function isRow(x: unknown): x is Row {
  if (typeof x !== 'object' || x === null) return false
  const r = x as Row
  return (
    typeof r.id === 'string' && r.id.length > 0 && r.id.length < 200 && KINDS.has(r.kind) &&
    typeof r.f === 'object' && r.f !== null && typeof r.t === 'object' && r.t !== null &&
    Object.values(r.t).every((s) => typeof s === 'string' && STAMP.test(s)) &&
    Object.keys(r.f).every((k) => k in r.t) && [r.del, r.life].every((s) => s === undefined || (typeof s === 'string' && STAMP.test(s)))
  )
}
const STAMP = /^[0-9a-z]{9}\.[0-9a-z]{4,}\.[\w-]{1,40}$/
const KINDS = new Set<Kind>(['note', 'span', 'tracker', 'board', 'theme', 'day', 'nudge', 'plugin', 'media', 'setting', 'noun', 'said', 'context'])
