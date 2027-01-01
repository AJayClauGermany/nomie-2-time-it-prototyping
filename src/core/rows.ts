import type { Kind } from './types'

/**
 * Storage that several devices can change without asking each other.
 *
 * Every field carries the time it was last set, from a hybrid logical clock. Merging keeps the newest value of
 * each field, so it does not matter in which order, or how often, devices exchange rows. Laps and answers are rows
 * of their own, so two devices can add them to the same stopwatch at once.
 *
 * Deleting wins over anything done elsewhere at the same time. Each device keeps what it had of the row for a while, so
 * that it can be brought back, but only the fact that it is deleted travels: not what was in it, neither to another
 * device nor in a file. `wiped` also empties it everywhere at once. Bringing it back starts the row again with `life`,
 * and a newer life replaces an older one whole.
 *
 * `made` is when the row was first written down, by the clock of the device. It is no field, so nothing that changes
 * fields can change it: not an edit, not a plugin, not another device. Should two devices disagree, the earlier counts.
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
  /** It was deleted for good, or never was what someone wanted. Nobody keeps anything of it. */
  wiped?: true
  /** When it was last brought back. */
  life?: string
  /** Not here, only known of: two numbers that stand for what it is elsewhere, see `compare.ts`. Never leaves the device. */
  stub?: [number, number]
  /** When it was first written down, in milliseconds. Missing in rows from before this was kept. */
  made?: number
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

/** When a row was first written down. Without `made`, its oldest field says that it was then or before, so `sure` is false. */
export function madeOf(row: Row): { at: number; sure: boolean } | undefined {
  if (row.made !== undefined) return { at: row.made, sure: true }
  const [first] = Object.values(row.t).sort()
  return first === undefined ? undefined : { at: stampMs(first), sure: false }
}

export const alive = (row: Row): boolean => !row.del

/** Deleted, but this device still knows what it was. */
export const binned = (row: Row, stamp: string): Row => ({ ...row, del: stamp })
/** Deleted for good. */
export const gone = (row: Row, stamp: string): Row => bare({ ...row, del: stamp, wiped: true })
/** Whether there is something left to bring back. */
export const held = (row: Row): boolean => !!row.del && Object.keys(row.t).length > 0

const bares = new WeakMap<Row, Row>()
/** Of a deleted row, only what others may know. The same object for the same row, since its sum is remembered by that. */
export function bare(row: Row): Row {
  if (!row.del || (!held(row) && row.made === undefined)) return row
  let b = bares.get(row)
  if (!b) bares.set(row, (b = { id: row.id, kind: row.kind, f: {}, t: {}, del: row.del, ...(row.life ? { life: row.life } : {}), ...(row.wiped ? { wiped: true as const } : {}) }))
  return b
}

/** The newest of each field. Returns `a` itself when `b` adds nothing, so callers can tell. */
export function merge(a: Row | undefined, b: Row): Row {
  // What was deleted elsewhere is kept there, if anywhere.
  b = bare(b)
  if (!a) return b
  if ((a.life ?? '') !== (b.life ?? '')) return (a.life ?? '') > (b.life ?? '') ? a : b
  if (b.del) {
    const wiped = a.wiped || b.wiped
    const next = (a.del ?? '') >= b.del && !a.wiped === !wiped ? a : { ...a, del: (a.del ?? '') > b.del ? a.del : b.del, ...(wiped ? { wiped } : {}) }
    return wiped ? bare(next) : next
  }
  // Changed on a device that had not heard of it: it stays deleted, but comes back as it was last. What was emptied stays empty.
  if (a.del && !held(a)) return a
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
  if (b.made !== undefined && !(a.made !== undefined && a.made <= b.made)) own().made = b.made
  return out
}

/**
 * Set fields. `undefined` clears one. Writing to a deleted row starts a new life, with only what is given here.
 * `made` counts only for a row that begins here. One that is there already keeps its own, or its lack of one.
 */
export function write(row: Row | undefined, kind: Kind, id: string, fields: Record<string, unknown>, stamp: string, made?: number): Row {
  const born = made === undefined ? {} : { made }
  const next: Row = !row ? { id, kind, f: {}, t: {}, ...born } : row.del ? { id, kind, f: {}, t: {}, life: stamp, ...born } : { ...row, f: { ...row.f }, t: { ...row.t } }
  for (const [k, v] of Object.entries(fields)) {
    if (k === 'id') continue
    if (v === undefined) delete next.f[k]
    else next.f[k] = v
    next.t[k] = stamp
  }
  return next
}

/**
 * A row as it travels. Nearly always, all fields were set at the same time, which is then said once: `''` stands for
 * every field that is not named. `made` counts from there, and is mostly 0.
 */
export function slim(row: Row): Row {
  const times = new Map<string, number>()
  for (const k in row.t) times.set(row.t[k], (times.get(row.t[k]) ?? 0) + 1)
  if (!times.size) return row
  const [usual] = [...times].reduce((a, b) => (b[1] > a[1] ? b : a))
  const t: Record<string, string> = { '': usual }
  // A field that was cleared has no value, so it has to be named.
  for (const k in row.t) if (row.t[k] !== usual || !(k in row.f)) t[k] = row.t[k]
  return { ...row, t, ...(row.made === undefined ? {} : { made: row.made - stampMs(usual) }) }
}
/** Back to how it is kept. Leaves alone what never was slim, as from older versions. */
export function full(x: unknown): unknown {
  const r = x as Row
  const usual = r?.t?.['']
  if (typeof usual !== 'string' || typeof r.f !== 'object' || r.f === null) return x
  const { '': _, ...named } = r.t
  return { ...r, t: { ...Object.fromEntries(Object.keys(r.f).map((k) => [k, usual])), ...named }, ...(typeof r.made === 'number' ? { made: r.made + stampMs(usual) } : {}) }
}

/** Rows from outside, without those that make no sense. */
export const readRows = (list: unknown[]): Row[] => list.map(full).filter((x) => isRow(x) && !x.stub) as Row[]

/** A row from outside: checked before it is trusted. */
export function isRow(x: unknown): x is Row {
  if (typeof x !== 'object' || x === null) return false
  const r = x as Row
  return (
    typeof r.id === 'string' && r.id.length > 0 && r.id.length < 200 && KINDS.has(r.kind) &&
    typeof r.f === 'object' && r.f !== null && typeof r.t === 'object' && r.t !== null &&
    Object.values(r.t).every((s) => typeof s === 'string' && STAMP.test(s)) &&
    Object.keys(r.f).every((k) => k in r.t) && [r.del, r.life].every((s) => s === undefined || (typeof s === 'string' && STAMP.test(s))) &&
    (r.made === undefined || (typeof r.made === 'number' && Number.isFinite(r.made) && r.made > 0))
  )
}
const STAMP = /^[0-9a-z]{9}\.[0-9a-z]{4,}\.[\w-]{1,40}$/
const KINDS = new Set<Kind>(['note', 'span', 'tracker', 'board', 'theme', 'day', 'nudge', 'plugin', 'media', 'setting', 'noun', 'said', 'context', 'goal', 'dashboard', 'template'])
