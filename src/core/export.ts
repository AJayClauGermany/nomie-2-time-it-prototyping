import type { Note, Span } from './types'
import type { Index } from './index'
import { life } from './span'
import { clock, dayOf, DAY, hms, HOUR, MIN, minuteOf } from './time'

const when = (ms: number, off: number) => clock(minuteOf(ms, off))
const zone = (off: number) => (off < 0 ? '-' : '+') + clock(Math.abs(off))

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
    const day = dayOf(s.end ?? s.start, s.endOff ?? s.off, ix.dayStart)
    const until = s.end === undefined ? '…' : when(s.end, s.endOff ?? s.off)
    const lines = [`- ${when(s.start, s.off)}–${until} #${s.tag}${s.end === undefined ? '' : `(${hms(l.active, true)})`}`]
    for (const n of notes) {
      inside.add(n.id)
      lines.push(`  - ${when(n.at, n.off)}${n.mark ? ` *${n.mark}*` : ''}${n.text || n.media ? ` ${body(n, '  ')}` : ''}`)
    }
    line(day, s.start, lines.join('\n'))
  }
  for (const n of ix.notes) if (!inside.has(n.id)) line(dayOf(n.at, n.off, ix.dayStart), n.at, `- ${when(n.at, n.off)} ${body(n, '')}`)
  const offs = new Map<string, number>()
  for (const s of ix.spans) offs.set(dayOf(s.end ?? s.start, s.endOff ?? s.off, ix.dayStart), s.endOff ?? s.off)
  for (const n of ix.notes) offs.set(dayOf(n.at, n.off, ix.dayStart), n.off)
  return new Map([...files].sort().map(([day, lines]) => [
    day, `---\ndate: ${day}\nzone: "${zone(offs.get(day) ?? 0)}"\n---\n\n${lines.sort().map((l) => l.slice(16)).join('\n')}\n`,
  ]))
}

export function readMarkdown(day: string, md: string, dayStart = 4): { notes: Omit<Note, 'id'>[]; spans: (Omit<Span, 'id'> & { notes: Omit<Note, 'id' | 'span'>[] })[] } {
  const z = /^zone: "?([+-])(\d\d):(\d\d)"?$/m.exec(md)
  const off = z ? (z[1] === '-' ? -1 : 1) * (Number(z[2]) * 60 + Number(z[3])) : 0
  const midnight = Date.parse(`${day}T00:00:00Z`) - off * MIN
  // 02:00 on this page is the small hours after it, because days start at `dayStart`.
  const moment = (hm: string, after?: number) => {
    const [h, m] = hm.split(':').map(Number)
    let ms = midnight + h * HOUR + m * MIN
    if (after === undefined) return h < dayStart ? ms + DAY : ms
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
    const span = /^- (\d\d:\d\d)–(\d\d:\d\d|…) #([^\s(]+)/.exec(raw)
    const child = /^ {2}- (\d\d:\d\d)(?: \*(start|lap|pause|resume|end)\*)?(?: (.*))?$/.exec(raw)
    const note = /^- (\d\d:\d\d) (.*)$/.exec(raw)
    if (span) {
      if (span[2] === '…') {
        open = { tag: span[3], start: moment(span[1]), off, notes: [] }
      } else {
        const end = moment(span[2])
        let start = moment(span[1])
        while (start > end) start -= DAY
        open = { tag: span[3], start, off, end, endOff: off, notes: [] }
      }
      spans.push(open)
      last = undefined
    } else if (child && open) {
      const n: Omit<Note, 'id'> = { at: moment(child[1], open.start), off, text: child[3] ?? '', ...(child[2] ? { mark: child[2] as Note['mark'] } : {}) }
      open.notes.push(n)
      last = n
    } else if (note) {
      open = undefined
      const n = { at: moment(note[1]), off, text: note[2] }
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

/** One row a day, one column a tracker: what spreadsheets and other tools want. Time is in hours. */
export function toCsv(ix: Index): string {
  const tags = [...ix.samples.keys()].filter((t) => ix.trackers.get(t)?.type !== 'text').sort()
  const rows = [['date', ...tags.map((t) => (ix.isTime(t) ? `${t}_hours` : t))]]
  for (const d of ix.days) {
    rows.push([d, ...tags.map((t) => {
      const v = ix.daily(t).get(d)
      return v === undefined ? '' : String(Math.round((ix.isTime(t) ? v / HOUR : v) * 1000) / 1000)
    })])
  }
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}
