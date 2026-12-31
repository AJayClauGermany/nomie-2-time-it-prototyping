import type { Context, Noun, Place } from './types'
import { offsetAt } from './time'
import { arithmetic } from './formula'
import { tokens, toTag } from './text'

/**
 * Reads what Nomie writes, exactly as Nomie would read it. What it becomes here is decided in `migrate.ts`.
 *
 * Nomie has written its data in three ways, and all of them are still on people's disks:
 *
 * - **Backup Now** in Nomie 6 writes `{ version, created, files }`: its whole storage, file by file. Logs are in
 *   books named after the year, the month and the first digit of the day (`data/books/2026-12-2`), which is a mistake
 *   that has become the format, so no name is relied on here.
 * - Nomie 4, 5 and early versions of 6 wrote `{ nomie, trackers, events, … }`.
 * - The CSV with one line for each note.
 */
export interface Backup {
  /** Nomie's version, if it says one. */
  version: string
  form: 'files' | 'older' | 'csv'
  /** Oldest first. */
  logs: Log[]
  trackers: Map<string, Definition>
  /** Tags on boards, in order. */
  tiles: string[]
  /** Timers that were running when it was made. */
  running: { tag: string; since: number }[]
  /** What Nomie knows about people and places, for the cards behind an @, and about contexts. */
  nouns: Omit<Noun, 'id'>[]
  contexts: Omit<Context, 'id'>[]
  /** What could not be read, by reason. */
  bad: { empty: number; undated: number; broken: number; again: number }
  /** Things of Nomie that Time It has no place for. */
  other: { what: string; n: number }[]
}
export interface Log {
  id: string
  /** When it was logged, which is also when a timer in it ended. */
  at: number
  /** Minutes east of UTC. */
  off: number
  text: string
  place?: Place
}
export interface Definition {
  tag: string
  label: string
  type: string
  emoji: string
  color: string
  uom: string
  mean: boolean
  hidden: boolean
  min?: number
  max?: number
  step?: number
  minLabel: string
  maxLabel: string
  picks: string[]
  /** For a combination: what it asks. */
  note: string
  /** What it writes into every log besides itself. */
  include: string
}

export class ImportError extends Error {}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const text = (x: unknown) => (typeof x === 'string' ? x : typeof x === 'number' ? String(x) : '')
const num = (x: unknown) => (x === '' || x === null || x === undefined || Number.isNaN(Number(x)) ? undefined : Number(x))
const size = (x: unknown) => (Array.isArray(x) ? x.length : isRecord(x) ? Object.keys(x).length : 0)

export function readNomie(input: string): Backup {
  const s = input.replace(/^\uFEFF/, '').trimStart()
  if (!/^[{[]/.test(s)) return fromCsv(s)
  let data: unknown
  try {
    data = JSON.parse(s)
  } catch {
    throw new ImportError('This file ends too early or is damaged. Try making the backup again.')
  }
  if (Array.isArray(data) && data.some(isLog)) return backup('', 'older', data, {})
  if (!isRecord(data)) throw new ImportError('This file is not a Nomie backup.')
  if ('timeit' in data) throw new ImportError('This file is from Time It itself. Bring it in under More → Your data.')
  if (isRecord(data.files)) return fromFiles(text(data.version), data.files)
  if (isRecord(data.nomie)) {
    const version = text(data.nomie.number)
    if (!(Number.parseInt(version, 10) >= 4)) throw new ImportError(`Backups of Nomie ${version || '(no version)'} are not supported. Bring it into Nomie 5 or 6 first and make a backup there.`)
    if (data.events !== undefined && !Array.isArray(data.events)) throw new ImportError('The logs in this backup cannot be read.')
    return backup(version, 'older', data.events ?? [], data)
  }
  if (data.type === 'template' || data.type === 'tracker') throw new ImportError('This is a Nomie template. It has trackers, but nothing that was logged. In Nomie, use More → Backup Now.')
  throw new ImportError('This file is not a Nomie backup.')
}

const isLog = (x: unknown): x is Record<string, unknown> => isRecord(x) && ('note' in x || 'notes' in x) && ('end' in x || 'start' in x)

function fromFiles(version: string, files: Record<string, unknown>): Backup {
  const by: Record<string, unknown> = {}
  const logs: unknown[] = []
  for (const [path, raw] of Object.entries(files)) {
    let x = raw
    if (typeof x === 'string' && /^[{[]/.test(x)) {
      try {
        x = JSON.parse(x)
      } catch {
        // Then it is a text that begins with a bracket.
      }
    }
    if (Array.isArray(x) && (/(^|\/)books\//.test(path) || x.some(isLog))) for (const l of x) logs.push(l)
    else by[path.replace(/^.*\//, '').replace(/\.json$/, '')] = x
  }
  return backup(version, 'files', logs, { ...by, boards: size(by.boards) ? by.boards : by.uniboards })
}

function backup(version: string, form: Backup['form'], raw: unknown[], data: Record<string, unknown>): Backup {
  const out: Backup = { version, form, logs: [], trackers: new Map(), tiles: [], running: [], nouns: [], contexts: [], bad: { empty: 0, undated: 0, broken: 0, again: 0 }, other: [] }
  for (const [key, t] of Object.entries(isRecord(data.trackers) ? data.trackers : {})) {
    if (!isRecord(t)) continue
    const tag = nameOf(`#${text(t.tag) || key}`)
    if (!tag) continue
    const uom = text(t.uom)
    out.trackers.set(tag, {
      tag, label: text(t.label).trim() || pretty(tag), type: text(t.type) || 'tick', emoji: text(t.emoji) || '•', color: text(t.color),
      uom: ['num', 'number', 'timer'].includes(uom) ? '' : uom, mean: t.math === 'mean', hidden: t.hidden === true,
      min: num(t.min), max: num(t.max), step: num(t.step), minLabel: text(t.minLabel), maxLabel: text(t.maxLabel),
      picks: Array.isArray(t.picks) ? t.picks.map(String).filter((p) => p.trim()) : [], note: text(t.note), include: text(t.include).trim(),
    })
    const since = num(t.started)
    if (since) out.running.push({ tag, since })
  }

  const seen = new Map<string, string>()
  for (const e of raw) {
    if (!isRecord(e)) {
      out.bad.broken++
      continue
    }
    const at = [e.end, e.start].map(moment).find((x) => x !== undefined)
    // `#water(2 #coffee` has a bracket nobody closed. Nomie ends it at the space, and here it would swallow the coffee.
    const body = (text(e.note) || text(e.notes)).replace(/\r\n?/g, '\n').replace(/([#@+][^\s(]+\([^\s()]*)(?= [^)\n]*(?:[#@]|\+\p{L}))/gu, '$1)')
    const lat = num(e.lat)
    const lng = num(e.lng)
    const placed = lat !== undefined && lng !== undefined && (lat !== 0 || lng !== 0)
    if (at === undefined) {
      out.bad.undated++
      continue
    }
    if (!body.trim() && !placed) {
      out.bad.empty++
      continue
    }
    // Nomie can hold a log in two books after its date was changed. The same id with other words is another log.
    const print = `${at}|${body}`
    let id = `nomie-${text(e._id) || hash(print)}`
    if (seen.has(id) && seen.get(id) !== print) id += `-${hash(print)}`
    if (seen.has(id)) {
      out.bad.again++
      continue
    }
    seen.set(id, print)
    // Nomie stored minutes behind UTC, as JavaScript does.
    const off = typeof e.offset === 'number' && Math.abs(e.offset) <= 16 * 60 ? 0 - e.offset : offsetAt(at)
    out.logs.push({ id, at, off, text: body, ...(placed ? { place: { lat, lng, ...(text(e.location) ? { name: text(e.location) } : {}) } } : {}) })
  }
  out.logs.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))

  const boards = Array.isArray(data.boards) ? data.boards.filter(isRecord) : []
  const tiles = boards.flatMap((b) => [b.elements, b.trackers].flatMap((l) => (Array.isArray(l) ? l.map(String) : [])))
  out.tiles = [...new Set(tiles.filter((t) => !/^[@+]/.test(t)).map((t) => nameOf(t.startsWith('#') ? t : `#${t}`)))].filter(Boolean)
  for (const [what, x] of [['goals', data.goals], ['dashboards', data.dashboards], ['plugins', data.plugins], ['saved searches', data.searches], ['writing prompts', data['writing-prompts']]] as const) {
    if (size(x)) out.other.push({ what, n: size(x) })
  }
  const list = (x: unknown) => (Array.isArray(x) ? x : isRecord(x) ? Object.values(x) : []).filter(isRecord)
  const [people, contexts, places] = [list(data.people), list(data.context), list(data.locations)]
  for (const p of people) {
    const name = mentioned(text(p.username) || text(p.displayName))
    const [label, about, emoji] = [text(p.displayName).trim(), text(p.notes).trim(), text(p.emoji)]
    // Nomie has an entry for everybody who was ever mentioned. Without anything in it, it says nothing new.
    if (name && (about || emoji || (label && mentioned(label) !== name))) out.nouns.push({ name, label: label || pretty(name), what: 'person', ...(emoji ? { emoji } : {}), ...(about ? { about } : {}) })
  }
  for (const p of places) {
    const [lat, lng, label] = [num(p.lat), num(p.lng), text(p.name).trim()]
    const name = mentioned(label)
    if (name && lat !== undefined && lng !== undefined && !out.nouns.some((n) => n.name === name)) out.nouns.push({ name, label, what: 'place', place: { lat, lng, name: label } })
  }
  for (const c of contexts) {
    const name = mentioned(text(c.tag))
    const emoji = text(c.emoji)
    if (name && !out.contexts.some((x) => x.name === name)) out.contexts.push({ name, label: text(c.label).replace(/^\+/, '').trim() || pretty(name), ...(emoji ? { emoji } : {}) })
  }
  const logs = raw.filter(isRecord)
  for (const [what, n] of [
    ['trackers that add text to each log', [...out.trackers.values()].filter((t) => t.include).length],
    ['pictures of people', people.filter((p) => p.avatar).length],
    ['contexts that last for days by themselves', contexts.filter((c) => (num(c.duration) ?? 1) > 1).length],
    ['pinned logs', logs.filter((e) => e.pinned === true).length],
    ['logs with a positivity score', logs.filter((e) => num(e.score)).length],
  ] as const) if (n) out.other.push({ what, n })
  return out
}
/** A name as `migrate` writes it behind an @ or a +, so that a card and its mentions find each other. */
function mentioned(name: string): string {
  const own = nameOf(`@${name.replace(/^[@+]/, '')}`)
  const t = tokens(`@${own}`)[0]
  return t?.name === own && t.to === own.length + 1 ? own : toTag(own)
}

function moment(x: unknown): number | undefined {
  const ms = typeof x === 'number' ? (x > 0 && x < 1e11 ? x * 1000 : x) : typeof x === 'string' && x ? (/^\d{9,}$/.test(x) ? moment(Number(x))! : Date.parse(x)) : NaN
  // Up to the year 2100. Anything else is a mistake.
  return ms > 0 && ms < 4.1e12 ? ms : undefined
}

function fromCsv(input: string): Backup {
  const [head = [], ...lines] = csv(input)
  const at = (name: string) => head.findIndex((h) => h.trim().toLowerCase() === name)
  const [note, epoch, end, offset, lat, lng, location] = ['note', 'epoch', 'end', 'offset', 'lat', 'lng', 'location'].map(at)
  if (at('date') === 0 && note < 0) throw new ImportError('This table only has one number a day. In Nomie, use More → Backup Now, which has everything.')
  if (note < 0 || (epoch < 0 && end < 0)) throw new ImportError('This file is not a Nomie backup.')
  return backup('', 'csv', lines.filter((l) => l.length > 1).map((l) => ({
    note: l[note], end: (epoch >= 0 && num(l[epoch])) || l[end], ...(num(l[offset]) === undefined ? {} : { offset: num(l[offset]) }), lat: l[lat], lng: l[lng], location: l[location],
  })), {})
}
function csv(input: string): string[][] {
  const rows: string[][] = [[]]
  for (const m of input.matchAll(/(?:"((?:[^"]|"")*)"|([^,\n\r]*))(,|\r?\n|\r|$)/g)) {
    rows.at(-1)!.push(m[1] === undefined ? m[2] : m[1].replaceAll('""', '"'))
    if (!m[3]) break
    if (m[3] !== ',') rows.push([])
  }
  return rows
}

/** Short and the same every time, so that bringing the same file in twice changes nothing. */
export function hash(s: string): string {
  let a = 0x811c9dc5
  let b = 0x1000193
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 0x01000193)
    b = Math.imul(b ^ s.charCodeAt(i), 0x85ebca6b)
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36)
}

export const pretty = (tag: string) => tag.replaceAll('_', ' ').trim().replace(/^./u, (c) => c.toUpperCase())

/** What Nomie sees in a note. */
export interface NomieToken {
  type: '#' | '@' | '+' | ''
  /** The tag, or the word as it stands. */
  name: string
  /** What Nomie counts. NaN where it shows nothing. */
  value: number
  /** What stands in the brackets, if there are any. */
  raw?: string
  unit?: string
  from: number
  to: number
}

const scrub = (word: string) => word.replace(/’s|'s|'|,|\.|!|’|\?|:/gi, '')
const nameOf = (word: string) => (/\d\d:\d\d/.test(word) ? word : scrub(word)).slice(1).split('(')[0].trim().toLowerCase()

/**
 * Nomie's own way to take a note apart, with all its peculiarities, from `tokenizer/lite.ts`. It splits at spaces, so
 * `#run (5)` is one run and `#run(5 km)` is five of them. `#pages(10+5)` is 15, but with a comma behind it, 0.
 */
export function nomieTokens(note: string): NomieToken[] {
  const out: NomieToken[] = []
  for (const m of note.matchAll(/[^ \n]+/g)) {
    const word = m[0].trim()
    if (!word) continue
    const from = m.index + m[0].indexOf(word)
    const to = from + word.length
    const type = word.length > 1 && /^[#@+]/.test(word) ? (word[0] as '#') : ''
    const name = type ? nameOf(word) : word
    if (!name) continue
    const parts = word.split('(')
    const inside = parts.length === 2 ? parts[1].replace(')', '') : ''
    out.push({ type, name, ...valueOf(inside || '1'), ...(parts.length > 1 ? { raw: word.slice(parts[0].length + 1).replace(/\)[^)]*$/, '') } : {}), from, to })
  }
  return out
}
function valueOf(s: string): { value: number; unit?: string } {
  const unit = /[a-z/%$]+/i.exec(s)?.[0]
  if (/[-+/*()]|Mod/.test(s)) return { value: arithmetic(s.replace(/[a-z]+/gi, '')) ?? 0, unit }
  if (s.split('.').length === 2) return { value: parseFloat(s), unit }
  if (s.includes(':')) {
    const [h, min, sec] = s.split(':').map((x) => parseInt(x) || 0)
    return { value: h * 3600 + (min ?? 0) * 60 + (sec ?? 0), unit: 'timer' }
  }
  return { value: parseInt(s), unit }
}
