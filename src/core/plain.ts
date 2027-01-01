import { latest, stampMs, type Row } from './rows'
import { offsetAt } from './time'
import type { Kind, Rows } from './types'

/**
 * Everything as one JSON object that needs no explanation: a list for each kind of thing, with the things as the app
 * itself has them. See `docs/FORMAT.md`, which is all another program has to know.
 *
 * What makes syncing work is a time for every single field. In here, each thing says once when it was written down, and
 * when it was last changed if that was later. That is enough to bring a file in twice, or into a device that went on
 * in the meantime.
 */
export const VERSION = 1

/** Under which name each kind stands in the file, in this order. What is not here stays on the device. */
const LISTS = {
  note: 'notes', span: 'spans', media: 'media', tracker: 'trackers', noun: 'nouns', context: 'contexts', said: 'said', theme: 'themes', day: 'days', nudge: 'nudges', board: 'boards', goal: 'goals', dashboard: 'dashboards', template: 'templates', setting: 'settings',
} as const satisfies Partial<Record<Kind, string>>
type Listed = keyof typeof LISTS
const KINDS = Object.entries(LISTS) as [Listed, string][]

export type Dated<T> = T & {
  /** When it was first written down, whatever time it is about. */
  written?: number
  /** When it was last changed. Missing if it never was. */
  changed?: number
}
export type Plain = { timeit: number; created: number } & { [K in Listed as (typeof LISTS)[K]]?: Dated<Rows[K] & (K extends 'media' ? { file?: string } : unknown)>[] }

/** What a day or a week is depends on the first of these, and the others are what someone wrote or wants to see. The others are about one device, or allow something, which no file should. */
const SETTINGS = new Set(['dayStart', 'bySleep', 'hour12', 'weekStart', 'units', 'goals', 'dashboards', 'streaks', 'prompts', 'searches'])
/** Which device has a picture means nothing to others. */
const OWN = new Set(['from', 'on'])

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav' }
export const pathOf = (id: string, type: string) => `media/${id}.${EXT[type] ?? 'bin'}`

/** `have`: the recordings and pictures that go along, by their id. */
export function toPlain(rows: Iterable<Row>, created: number, have: ReadonlySet<string> = new Set()): Plain {
  const by = new Map<Kind, Record<string, unknown>[]>()
  for (const row of rows) {
    if (row.del || !(row.kind in LISTS)) continue
    const id = row.id.slice(row.kind.length + 1)
    if (row.kind === 'setting' && !SETTINGS.has(id)) continue
    const x: Record<string, unknown> = { id, ...row.f }
    if (row.kind === 'media') {
      for (const k of OWN) delete x[k]
      if (have.has(id)) x.file = pathOf(id, String(row.f.type))
    }
    const changed = stampMs(latest(row))
    if (row.made !== undefined) x.written = row.made
    if (row.made === undefined || Math.abs(changed - row.made) >= 1000) x.changed = changed
    const list = by.get(row.kind)
    if (list) list.push(x)
    else by.set(row.kind, [x])
  }
  const when = (x: Record<string, unknown>) => Number(x.at ?? x.start ?? 0)
  const lists = KINDS.flatMap(([kind, name]) => {
    const list = by.get(kind)
    return list ? [[name, list.sort((a, b) => when(a) - when(b) || (String(a.id) < String(b.id) ? -1 : 1))]] : []
  })
  return { timeit: VERSION, created, ...Object.fromEntries(lists) }
}

/** What each kind cannot do without. A program that writes such a file needs no more than this. */
const NEEDS: Record<Listed, Record<string, 'string' | 'number' | 'object'>> = {
  note: { at: 'number', text: 'string' }, span: { tag: 'string', start: 'number' }, media: { type: 'string' }, tracker: { tag: 'string', label: 'string', type: 'string' },
  noun: { name: 'string', label: 'string', what: 'string' }, context: { name: 'string', label: 'string' }, said: { at: 'number', text: 'string' }, theme: { name: 'string', from: 'string', until: 'string', ideals: 'object' },
  day: { marks: 'object' }, nudge: { text: 'string', when: 'object', since: 'number', log: 'object' }, board: { tiles: 'object' }, goal: { of: 'string', what: 'string', is: 'string', target: 'number', per: 'string' }, dashboard: { name: 'string', widgets: 'object' }, template: { name: 'string', trackers: 'object' }, setting: {},
}
/** Where the app would trip over something missing. */
const USUAL: Partial<Record<Listed, Record<string, unknown>>> = { tracker: { emoji: '•', colour: 'blue' }, board: { name: 'Now', order: 0 }, goal: { order: 0 }, dashboard: { order: 0 }, template: { boards: [], dashboards: [], goals: [] }, theme: { why: '' }, said: { from: '' }, media: { bytes: 0 } }
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const HASH = /^[0-9a-f]{64}$/
/** Up to the year 2100, as when reading Nomie. */
const isTime = (x: unknown): x is number => typeof x === 'number' && x > -4.1e12 && x < 4.1e12

export class PlainError extends Error {}
export const isPlain = (x: unknown): x is Plain => isRecord(x) && typeof x.timeit === 'number'

/**
 * Back into rows, checked, since anybody can write such a file. `bad` counts what was left out, and `files` says where
 * recordings and pictures are. Nothing in it can count as changed later than `now`, or it could never be changed again.
 */
export function fromPlain(x: unknown, now: number): { rows: Row[]; files: { id: string; type: string; file: string }[]; bad: number } {
  if (!isPlain(x)) throw new PlainError('This is not a Time It file.')
  if (x.timeit > VERSION) throw new PlainError('This file is from a newer version of Time It. Update this one first.')
  const rows: Row[] = []
  const files: { id: string; type: string; file: string }[] = []
  let bad = 0
  for (const [kind, name] of KINDS) {
    const list: unknown = (x as Record<string, unknown>)[name]
    if (list === undefined) continue
    if (!Array.isArray(list)) throw new PlainError(`“${name}” in this file is not a list.`)
    for (const e of list) {
      const { id, written, changed, file, ...own } = isRecord(e) ? e : {}
      const ok = typeof id === 'string' && id.length > 0 && id.length < 180 &&
        Object.entries(NEEDS[kind]).every(([k, type]) => (type === 'object' ? typeof own[k] === 'object' && own[k] !== null : typeof own[k] === type)) &&
        ['at', 'start', 'end'].every((k) => own[k] === undefined || isTime(own[k])) &&
        (kind !== 'media' || HASH.test(id)) && (kind !== 'setting' || SETTINGS.has(id))
      if (!ok) {
        bad++
        continue
      }
      if (kind === 'media') for (const k of OWN) delete own[k]
      const f: Record<string, unknown> = { ...USUAL[kind], ...own }
      // Where nobody said which time zone it was, it is the one here.
      for (const [k, at] of [['off', own.at ?? own.start], ['endOff', own.end]] as const) if (typeof at === 'number' && typeof own[k] !== 'number') f[k] = offsetAt(at)
      const made = isTime(written) && written > 0 ? written : undefined
      const last = [changed, made, own.at, own.start].find((t): t is number => isTime(t) && t >= 0) ?? 0
      const stamp = `${Math.floor(Math.min(last, now)).toString(36).padStart(9, '0')}.0000.file`
      rows.push({ id: `${kind}:${id}`, kind, f, t: Object.fromEntries(Object.keys(f).map((k) => [k, stamp])), ...(made === undefined ? {} : { made }) })
      if (kind === 'media' && typeof file === 'string') files.push({ id, type: String(own.type), file })
    }
  }
  return { rows, files, bad }
}

/**
 * What of a file is new here. Of two versions of the same thing, the one changed last counts, whole. What was deleted
 * here stays deleted, as it does when syncing.
 */
export function newsIn(rows: Row[], have: (id: string) => Row | undefined): { rows: Row[]; deleted: number } {
  const out: Row[] = []
  let deleted = 0
  for (const row of rows) {
    const old = have(row.id)
    if (!old) out.push(row)
    else if (old.del) deleted++
    else {
      const last = latest(row)
      if (stampMs(last) <= stampMs(latest(old))) continue
      // What it no longer has was taken out of it. Only which device has a picture is not in a file.
      const lost = Object.keys(old.f).filter((k) => !(k in row.f) && !(row.kind === 'media' && OWN.has(k)))
      out.push({ ...row, t: { ...row.t, ...Object.fromEntries(lost.map((k) => [k, last])) }, ...(old.life ? { life: old.life } : {}) })
    }
  }
  return { rows: out, deleted }
}
