import type { Colour, Note, Span, Tracker, TrackerType } from './types'
import { offsetAt } from './time'
import { tokens } from './text'

/**
 * Reads a Nomie 4–6 backup. Nomie kept a finished timer as a value in a note, `#sleep(07:45:00)`, with the time it
 * ended. That is enough to rebuild the stretch it covered, so old data lands on the timeline as real spans.
 * Based on the migration in Tymeit, including its choice to report whatever it could not read.
 */
export interface NomieImport {
  version: string
  notes: Note[]
  spans: Span[]
  trackers: Tracker[]
  tiles: string[]
  warnings: string[]
}

export class ImportError extends Error {}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const text = (x: unknown) => (typeof x === 'string' ? x : '')
const num = (x: unknown) => (x === '' || x === null || x === undefined || Number.isNaN(Number(x)) ? undefined : Number(x))

const COLOURS: [Colour, number][] = [['red', 0], ['orange', 25], ['yellow', 45], ['green', 120], ['aqua', 170], ['blue', 212], ['violet', 255], ['magenta', 325]]
/** The nearest of our eight, since those are chosen to work in light and dark and for colour-blind people. */
export function nearestColour(hex: string): Colour {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) return 'blue'
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16) / 255)
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  if (d < 0.05) return 'blue'
  const h = ((max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360
  const far = (x: number) => Math.min(Math.abs(x - h), 360 - Math.abs(x - h))
  return COLOURS.toSorted((x, y) => far(x[1]) - far(y[1]))[0][0]
}

const TYPES: Record<string, TrackerType> = { tick: 'tick', value: 'value', range: 'range', picker: 'choice', timer: 'timer', note: 'form' }

export function readNomie(input: string): NomieImport {
  let data: unknown
  try {
    data = JSON.parse(input)
  } catch {
    throw new ImportError('This file is not valid JSON, so it cannot be a Nomie backup.')
  }
  if (!isRecord(data) || !isRecord(data.nomie)) throw new ImportError('This file is not a Nomie backup.')
  const version = String(data.nomie.number ?? '')
  if (!(Number.parseInt(version, 10) >= 4)) throw new ImportError(`Nomie ${version || '(no version)'} backups are not supported. Export it again from Nomie 5 or 6.`)

  const warnings: string[] = []
  const trackers: Tracker[] = []
  for (const [key, t] of Object.entries(isRecord(data.trackers) ? data.trackers : {})) {
    if (!isRecord(t)) continue
    const tag = (text(t.tag) || key).toLowerCase()
    const type = TYPES[text(t.type)] ?? 'tick'
    const uom = text(t.uom)
    const def: Tracker = {
      id: `tracker:${tag}`, tag, type, label: text(t.label) || tag.replaceAll('_', ' '), emoji: text(t.emoji) || '•',
      colour: nearestColour(text(t.color)), math: t.math === 'mean' ? 'mean' : 'sum',
    }
    if (uom && !['num', 'number', 'timer'].includes(uom)) def.unit = uom
    if (type === 'range') Object.assign(def, { min: num(t.min) ?? 1, max: num(t.max) ?? 10, step: num(t.step) ?? 1 })
    if (type === 'range' && text(t.minLabel)) def.minLabel = text(t.minLabel)
    if (type === 'range' && text(t.maxLabel)) def.maxLabel = text(t.maxLabel)
    if (type === 'choice' && Array.isArray(t.picks)) def.picks = t.picks.map(String)
    if (type === 'form') def.items = tokens(text(t.note)).filter((x) => x.type === 'tracker').map((x) => x.name)
    trackers.push(def)
  }
  const timers = new Set(trackers.filter((t) => t.type === 'timer').map((t) => t.tag))

  const events = data.events ?? []
  if (!Array.isArray(events)) throw new ImportError('The logs in this backup cannot be read.')
  const notes: Note[] = []
  const spans: Span[] = []
  const seen = new Set<string>()
  events.forEach((e: unknown, i) => {
    if (!isRecord(e)) return void warnings.push(`Log ${i + 1} was skipped: it is not a log.`)
    const at = [e.end, e.start].map((x) => (typeof x === 'string' && x ? Date.parse(x) : typeof x === 'number' ? x : NaN)).find((x) => !Number.isNaN(x))
    if (at === undefined) return void warnings.push(`Log ${i + 1} was skipped: it has no valid date.`)
    const body = text(e.note) || text(e.notes)
    const lat = num(e.lat)
    const lng = num(e.lng)
    if (!body.trim() && lat === undefined) return void warnings.push(`Log ${i + 1} was skipped: it is empty.`)
    const id = `nomie-${text(e._id) || `${at}-${body.length}`}`
    if (seen.has(id)) return
    seen.add(id)
    // Nomie stored minutes behind UTC, as JavaScript does.
    const off = typeof e.offset === 'number' ? 0 - e.offset : offsetAt(at)
    let rest = body
    for (const t of tokens(body).toReversed()) {
      if (t.type !== 'tracker' || !timers.has(t.name)) continue
      // Nomie writes timers as `7:45:00` or as plain seconds.
      const ms = t.value.kind === 'length' ? t.value.ms : t.value.kind === 'number' ? t.value.n * 1000 : 0
      if (ms <= 0) continue
      spans.push({ id: `${id}-${t.name}-${t.from}`, tag: t.name, start: at - ms, off, end: at, endOff: off, by: 'nomie' })
      rest = `${rest.slice(0, t.from)}${rest.slice(t.to)}`
    }
    rest = rest.replace(/[ \t]{2,}/g, ' ').trim()
    const mine = spans.filter((s) => s.id.startsWith(`${id}-`))
    if (rest || lat !== undefined) {
      const note: Note = { id, at, off, text: rest, by: 'nomie' }
      if (mine.length === 1) Object.assign(note, { span: mine[0].id, mark: 'end' })
      if (lat !== undefined && lng !== undefined) note.place = { lat, lng, ...(text(e.location) ? { name: text(e.location) } : {}) }
      notes.push(note)
    }
  })
  const tiles = (Array.isArray(data.boards) ? data.boards : []).flatMap((b) => (isRecord(b) && Array.isArray(b.elements) ? b.elements.map((x) => String(x).replace(/^#/, '').toLowerCase()) : []))
  for (const what of ['goals', 'dashboards', 'people'] as const) {
    const n = Array.isArray(data[what]) ? data[what].length : isRecord(data[what]) ? Object.keys(data[what]).length : 0
    if (n) warnings.push(`${n} ${what} were left out: Time It has nothing like them.`)
  }
  return { version, notes, spans, trackers, tiles: [...new Set(tiles)], warnings }
}
