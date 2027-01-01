import type { Note, Span } from './types'
import { tokensOf, type Index, type Sample } from './index'
import { written } from './about'
import { giveOfSpan, life } from './span'
import { flat, tokens } from './text'
import { addDays, clock, DAY, dayOf, hms, HOUR, MIN, minuteOf } from './time'

const when = (ms: number, off: number) => clock(minuteOf(ms, off))
const dateOf = (ms: number, off: number) => dayOf(ms, off, 0)
/** What a time without a date means on a day's page: before four, it is the night after. Anything else says its date. */
const usually = (day: string, hm: string) => (hm < '04:00' ? addDays(day, 1) : day)
const zone = (off: number) => (off < 0 ? '-' : '+') + clock(Math.abs(off))

/** How long it took, as `0:35:00`, `~0:35:00` or `30-40min`. */
function lengthText(s: Span, active: number): string {
  const by = giveOfSpan(s, active)
  if (!by || by === true) return (by ? '~' : '') + hms(active, true)
  // Seconds matter in the one that was timed badly, and would only be noise in the others.
  const whole = by % MIN === 0
  const each = whole ? MIN : 1000
  return written(Math.round(active / each), by / each, whole ? 'min' : 's')
}
/** The other way round, for the part that start and end do not say. */
function aboutOf(token: string): Span['about'] {
  const v = tokens(token)[0]?.value
  return v?.kind === 'length' && v.about ? (v.by ?? true) : undefined
}

/**
 * One Markdown file a day, readable anywhere and openable as an Obsidian vault. Times are where the person was.
 * `readMarkdown` turns it back, so this is also a backup that outlives the app.
 */
export function toMarkdown(ix: Index): Map<string, string> {
  const files = new Map<string, string[]>()
  const line = (day: string, at: number, text: string) => {
    const list = files.get(day)
    const entry = `${String(at).padStart(15, '0')}|${text}`
    if (list) list.push(entry)
    else files.set(day, [entry])
  }
  const attached = (n: Note) => (n.media ?? []).map((m) => ` ![[${m}]]`).join('')
  const body = (n: Note, indent: string) => n.text.replace(/\n/g, `\n${indent}  `) + attached(n)
  const inside = new Set<string>()
  for (const s of ix.spans) {
    const notes = (ix.bySpan.get(s.id) ?? []).toSorted((a, b) => a.at - b.at)
    const l = life(s, notes, ix.now)
    const day = ix.dayOf(s.end ?? s.start, s.endOff ?? s.off)
    const until = s.end === undefined ? '…' : when(s.end, s.endOff ?? s.off)
    // Only where a reader would guess wrong, as when someone went to bed at five in the morning.
    const guess = (() => {
      if (s.end === undefined) return usually(day, when(s.start, s.off))
      const last = dateOf(s.end, s.endOff ?? s.off)
      return when(s.start, s.off) > until ? addDays(last, -1) : last
    })()
    const from = dateOf(s.start, s.off)
    const to = s.end !== undefined && dateOf(s.end, s.endOff ?? s.off)
    const lines = [`- ${from === guess ? '' : `${from} `}${when(s.start, s.off)}–${to && to !== usually(day, until) ? `${to} ` : ''}${until} #${s.tag}${s.end === undefined ? '' : `(${lengthText(s, l.active)})`}`]
    for (const n of notes) {
      inside.add(n.id)
      const next = when(n.at, n.off) < when(s.start, s.off) ? addDays(from, 1) : from
      const on = dateOf(n.at, n.off)
      lines.push(`  - ${on === next ? '' : `${on} `}${when(n.at, n.off)}${n.mark ? ` *${n.mark}*` : ''}${n.text || n.media ? ` ${body(n, '  ')}` : ''}`)
    }
    line(day, s.start, lines.join('\n'))
  }
  for (const n of ix.notes) {
    if (inside.has(n.id)) continue
    const day = ix.dayOf(n.at, n.off)
    const on = dateOf(n.at, n.off)
    const hm = when(n.at, n.off)
    line(day, n.at, `- ${on === usually(day, hm) ? '' : `${on} `}${hm} ${body(n, '')}`)
  }
  const offs = new Map<string, number>()
  for (const s of ix.spans) offs.set(ix.dayOf(s.end ?? s.start, s.endOff ?? s.off), s.endOff ?? s.off)
  for (const n of ix.notes) offs.set(ix.dayOf(n.at, n.off), n.off)
  return new Map([...files].sort().map(([day, lines]) => [
    day, `---\ndate: ${day}\nzone: "${zone(offs.get(day) ?? 0)}"\n---\n\n${lines.sort().map((l) => l.slice(16)).join('\n')}\n`,
  ]))
}

export function readMarkdown(day: string, md: string): { notes: Omit<Note, 'id'>[]; spans: (Omit<Span, 'id'> & { notes: Omit<Note, 'id' | 'span'>[] })[] } {
  const z = /^zone: "?([+-])(\d\d):(\d\d)"?$/m.exec(md)
  const off = z ? (z[1] === '-' ? -1 : 1) * (Number(z[2]) * 60 + Number(z[3])) : 0
  const moment = (hm: string, date = usually(day, hm)) => Date.parse(`${date}T${hm}:00Z`) - off * MIN
  const first = (hm: string, after: number) => {
    let ms = moment(hm, day) - DAY
    while (ms < after) ms += DAY
    return ms
  }
  const notes: Omit<Note, 'id'>[] = []
  const spans: (Omit<Span, 'id'> & { notes: Omit<Note, 'id' | 'span'>[] })[] = []
  let last: { text: string } | undefined
  let open: (typeof spans)[number] | undefined
  const media = (n: Omit<Note, 'id'>) => {
    const found = [...n.text.matchAll(/ ?!\[\[([0-9a-f]{64})\]\]/g)].map((m) => m[1])
    if (found.length) Object.assign(n, { media: found, text: n.text.replace(/ ?!\[\[[0-9a-f]{64}\]\]/g, '') })
    return n
  }
  for (const raw of md.replace(/^---\n[\s\S]*?\n---\n/, '').split('\n')) {
    const span = /^- (?:(\d{4}-\d\d-\d\d) )?(\d\d:\d\d)–(?:(\d{4}-\d\d-\d\d) )?(\d\d:\d\d|…) #([^\s(]+)(\(.*\))?/.exec(raw)
    const child = /^ {2}- (?:(\d{4}-\d\d-\d\d) )?(\d\d:\d\d)(?: \*(start|lap|pause|resume|end)\*)?(?: (.*))?$/.exec(raw)
    const note = /^- (?:(\d{4}-\d\d-\d\d) )?(\d\d:\d\d) (.*)$/.exec(raw)
    if (span) {
      const [, from, hm, until, stop, tag, inside] = span
      if (stop === '…') open = { tag, start: moment(hm, from), off, notes: [] }
      else {
        const end = moment(stop, until)
        const start = from ? moment(hm, from) : first(hm, end - DAY + MIN)
        const about = aboutOf(`#${tag}${inside ?? ''}`)
        open = { tag, start, off, end, endOff: off, ...(about ? { about } : {}), notes: [] }
      }
      spans.push(open)
      last = undefined
    } else if (child && open) {
      const n: Omit<Note, 'id'> = { at: child[1] ? moment(child[2], child[1]) : first(child[2], open.start), off, text: child[4] ?? '', ...(child[3] ? { mark: child[3] as Note['mark'] } : {}) }
      open.notes.push(n)
      last = n
    } else if (note) {
      open = undefined
      const n = { at: moment(note[2], note[1]), off, text: note[3] }
      notes.push(n)
      last = n
    } else if (last && raw.startsWith('  ') && raw.trim()) last.text += '\n' + raw.replace(/^ {2,4}/, '')
  }
  for (const n of notes) media(n as Omit<Note, 'id'>)
  for (const s of spans) for (const n of s.notes) media(n as Omit<Note, 'id'>)
  return { notes, spans }
}

const cell = (v: unknown) => {
  const s = String(v ?? '')
  // A leading = + - @ would be run as a formula by spreadsheets.
  const safe = /^[=+@]|^-(?!\d)/.test(s) ? `'${s}` : s
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

/** Less than everything. Days count as they do in the app. */
export interface Part {
  from?: string
  until?: string
  tags?: string[]
}
const inside = (day: string, { from, until }: Part) => (!from || day >= from) && (!until || day <= until)

/**
 * One row for each value that was logged, and for each note without any. Times are where the person was. What was worked
 * out, such as the caffeine in a coffee, says so.
 */
export function toLogs(ix: Index, only: Part = {}): string {
  const HEAD = ['date', 'time', 'utc_offset', 'what', 'name', 'value', 'unit', 'low', 'high', 'started', 'ended', 'text', 'people', 'contexts', 'worked_out', 'latitude', 'longitude', 'place', 'id']
  const rows: { at: number; cells: unknown[] }[] = []
  const names = (n: Note | undefined, type: 'person' | 'context') => (n ? [...new Set(flat(tokensOf(n)).filter((t) => t.type === type).map((t) => t.name))].join(' ') : '')
  const round = (n: number) => Math.round(n * 1000) / 1000
  const row = (at: number, off: number, n: Note | undefined, s?: Sample) => {
    const time = !!s && ix.isTime(s.tag)
    const k = time ? HOUR : 1
    const span = s?.span
    rows.push({ at, cells: [
      dateOf(at, off), when(at, off), zone(off), s?.tag, s && (ix.trackers.get(s.tag)?.label ?? s.tag), s && (s.word ?? round(s.value / k)), s && (time ? 'h' : ix.unit(s.tag)),
      s?.by && round((s.value - s.by) / k), s?.by && round((s.value + s.by) / k), span && `${dateOf(span.start, span.off)} ${when(span.start, span.off)}`, span?.end && `${dateOf(span.end, span.endOff ?? span.off)} ${when(span.end, span.endOff ?? span.off)}`,
      n?.text, names(n, 'person'), names(n, 'context'), s?.estimate && 'yes', n?.place?.lat, n?.place?.lng, n?.place?.name, n?.id ?? span?.id,
    ] })
  }
  for (const [tag, list] of ix.samples) {
    if (only.tags && !only.tags.includes(tag)) continue
    // What counts for a shorter name as well has a row under its own.
    for (const s of list) if ((s.full ?? tag) === tag && inside(s.day, only)) row(s.at, s.off, s.note, s)
  }
  if (!only.tags) for (const n of ix.notes) if (n.text && inside(ix.dayOf(n.at, n.off), only) && !flat(tokensOf(n)).some((t) => t.type === 'tracker')) row(n.at, n.off, n)
  return [HEAD, ...rows.sort((a, b) => a.at - b.at).map((r) => r.cells)].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

/**
 * One row a day, one column a tracker: what spreadsheets and other tools want. Time is in hours. Whatever was not always
 * exact has two more columns, `_low` and `_high`.
 */
export function toCsv(ix: Index, only: Part = {}): string {
  const tags = [...ix.samples.keys()].filter((t) => ix.trackers.get(t)?.type !== 'text' && (!only.tags || only.tags.includes(t))).sort()
  const name = (t: string) => (ix.isTime(t) ? `${t}_hours` : t)
  const loose = new Set(tags.filter((t) => ix.giveOf(t).size))
  const rows = [['date', ...tags.flatMap((t) => (loose.has(t) ? [name(t), `${name(t)}_low`, `${name(t)}_high`] : [name(t)]))]]
  for (const d of ix.days) {
    if (!inside(d, only)) continue
    rows.push([d, ...tags.flatMap((t) => {
      const v = ix.daily(t).get(d)
      const by = ix.giveOf(t).get(d) ?? 0
      return (loose.has(t) ? [0, -by, by] : [0]).map((x) => (v === undefined ? '' : String(Math.round(((v + x) / (ix.isTime(t) ? HOUR : 1)) * 1000) / 1000)))
    })])
  }
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}
