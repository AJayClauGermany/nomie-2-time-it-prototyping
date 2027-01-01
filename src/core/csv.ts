import { sameHash } from './hash'
import { readNumber, token, toTag } from './text'
import { HOUR, MIN, offsetAt, readLength } from './time'
import type { Note, Span, Tracker } from './types'
import { unitOf } from './units'

/**
 * Any table, from a spreadsheet or another app. Every column gets a role. The first guess comes from its name and from
 * what is in it, and whoever brings it in can say otherwise.
 */
export type Role = 'skip' | 'when' | 'time' | 'until' | 'untilTime' | 'length' | 'what' | 'amount' | 'text' | 'tracker'
export interface Column {
  name: string
  role: Role
  /** For a tracker: which one, and the unit of its numbers. */
  tag: string
  unit?: string
  /** What is in it: some values, to show. */
  some: string[]
  kind: 'number' | 'yesno' | 'length' | 'few' | 'words' | 'date' | 'time' | 'empty'
}
export type Order = 'ymd' | 'dmy' | 'mdy'
export interface Table {
  columns: Column[]
  rows: string[][]
  order: Order
  /** The dates could be read either way, such as 3/4/2026. */
  unsure: boolean
}
export class CsvError extends Error {}

/** With quotes, line breaks in them, and whichever separator it uses. */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, '')
  const first = s.slice(0, 20_000).replace(/"(?:[^"]|"")*"/g, '""').split(/\r?\n|\r/).filter(Boolean).slice(0, 10)
  const sep = [',', ';', '\t', '|'].map((c) => ({ c, n: Math.min(...first.map((l) => l.split(c).length)), all: first.reduce((a, l) => a + l.split(c).length, 0) })).sort((a, b) => b.n - a.n || b.all - a.all)[0]?.c ?? ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (s[i + 1] === '"') cell += s[++i]
      else quoted = false
    } else if (c === '"' && !cell.trim()) [quoted, cell] = [true, '']
    else if (c === sep) row.push(cell), (cell = '')
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      ;[row, cell] = [[], '']
    } else cell += c
  }
  if (cell || row.length) rows.push([...row, cell])
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean))
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** German and Italian where they differ. */
const ELSEWHERE: Record<string, number> = { mär: 2, mai: 4, okt: 9, dez: 11, gen: 0, mag: 4, giu: 5, lug: 6, ago: 7, set: 8, ott: 9, dic: 11 }
export interface Moment {
  y: number
  m: number
  d: number
  /** Milliseconds after midnight, if it says so. */
  ms?: number
  /** Minutes east of UTC, if it says so. 0 is mostly a program that writes UTC, and not where someone was. */
  zone?: number
}
/** "8:30 PM", "20:30:15", "20.30" */
export function readTime(s: string): number | undefined {
  const t = /^(\d{1,2})(?:[:.](\d{2}))(?:[:.](\d{2})(?:[.,]\d+)?)?\s*([ap])?\.?m?\.?$/i.exec(s.trim()) ?? /^(\d{1,2})()()\s*([ap])\.?m\.?$/i.exec(s.trim())
  if (!t) return
  const h = t[4] ? (Number(t[1]) % 12) + (t[4].toLowerCase() === 'p' ? 12 : 0) : Number(t[1])
  return h > 23 || Number(t[2] || 0) > 59 || Number(t[3] || 0) > 59 ? undefined : h * HOUR + Number(t[2] || 0) * MIN + Number(t[3] || 0) * 1000
}
export function readMoment(s: string, order: Order): Moment | undefined {
  const x = s.trim()
  if (/^1\d{9}(\d{3})?$/.test(x)) {
    const at = new Date(Number(x) * (x.length === 10 ? 1000 : 1))
    return { y: at.getUTCFullYear(), m: at.getUTCMonth(), d: at.getUTCDate(), ms: at.getTime() % 86_400_000, zone: 0 }
  }
  const zone = /(?:Z|([+-])(\d\d):?(\d\d))$/.exec(x)
  const hasZone = zone && /\d:\d\d/.test(x)
  const body = hasZone ? x.slice(0, zone.index).trim() : x
  let day: [number, number, number] | undefined
  let rest = ''
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ,]+(.*))?$/.exec(body)
  const other = /^(\d{1,2})[-/.]\s?(\d{1,2})[-/.]\s?(\d{4}|\d{2})(?:[T ,]+(.*))?$/.exec(body)
  const named = /^(?:\p{L}+\.?,?\s+)?(?:(\d{1,2})(?:st|nd|rd|th)?\.?[\s-]+(\p{L}{3})\p{L}*\.?|(\p{L}{3})\p{L}*\.?\s+(\d{1,2})(?:st|nd|rd|th)?),?[\s-]+(\d{4})(?:[,\s]+(?:at\s+)?(.*))?$/u.exec(body)
  if (iso) [day, rest] = [[Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])], iso[4] ?? '']
  else if (other) {
    const [a, b] = [Number(other[1]), Number(other[2])]
    const y = Number(other[3]) + (other[3].length === 2 ? 2000 : 0)
    ;[day, rest] = [order === 'mdy' ? [y, a - 1, b] : [y, b - 1, a], other[4] ?? '']
  } else if (named) {
    const word = (named[2] ?? named[3]).toLowerCase()
    const m = MONTHS.indexOf(word) >= 0 ? MONTHS.indexOf(word) : ELSEWHERE[word]
    if (m !== undefined) [day, rest] = [[Number(named[5]), m, Number(named[1] ?? named[4])], named[6] ?? '']
  }
  if (!day) return
  const [y, m, d] = day
  const real = new Date(Date.UTC(y, m, d))
  if (m < 0 || m > 11 || real.getUTCDate() !== d || y < 1900 || y > 2100) return
  const ms = rest ? readTime(rest) : undefined
  if (rest && ms === undefined) return
  return { y, m, d, ...(ms === undefined ? {} : { ms }), ...(hasZone ? { zone: zone[1] ? (zone[1] === '-' ? -1 : 1) * (Number(zone[2]) * 60 + Number(zone[3])) : 0 } : {}) }
}

const NUMERIC = /^[$€£¥]?\s*[-−]?[\d.,]+\s*[\p{L}%°/$€£¥]{0,8}$/u
const YES = /^(yes|y|true|x|✓|✔|ja|si|sì|是)$/i
const NO = /^(no|n|false|nein|否)$/i
const numberIn = (s: string) => readNumber(/[-−]?[\d.,]+/.exec(s)?.[0].replace(/^(-?\d{1,3})((?:\.\d{3})+),(\d+)$/, (_, a: string, b: string, c: string) => `${a}${b.replaceAll('.', '')}.${c}`) ?? '')

/** "Weight (kg)", "sleep_hours" and "Distance [km]" say the unit as well. */
function nameAndUnit(head: string): { name: string; unit?: string } {
  const m = /^(.*?)\s*[([]\s*([\p{L}%°$€£¥][\p{L}%°/$€£¥ ]{0,8})\s*[)\]]$/u.exec(head)
  if (m?.[1]) return { name: m[1], unit: m[2] }
  const hours = /^(.+?)[_ ](hours|minutes)$/i.exec(head)
  return hours ? { name: hours[1], unit: hours[2].toLowerCase() === 'hours' ? 'h' : 'min' } : { name: head }
}

export function study(rows: string[][], find: (tag: string) => Pick<Tracker, 'tag'> | undefined = () => undefined): Table {
  if (rows.length < 2) throw new CsvError('There is nothing in this table below its first line.')
  const width = Math.max(...rows.map((r) => r.length))
  const [head, ...body] = rows
  const sample = body.length > 400 ? body.filter((_, i) => i % Math.ceil(body.length / 400) === 0) : body
  const of = (i: number) => sample.map((r) => r[i] ?? '').filter(Boolean)
  const most = (l: string[], f: (s: string) => boolean, share = 0.8) => l.length > 0 && l.filter(f).length >= l.length * share

  // 13/4 can only be a day first. If nothing says so, the browser knows what is usual where someone is.
  const slashed = Array.from({ length: width }, (_, i) => of(i)).flatMap((l) => l.flatMap((s) => /^(\d{1,2})[-/.]\s?(\d{1,2})[-/.]\s?\d{2,4}\b/.exec(s)?.slice(1, 3).map(Number) ?? []))
  const pairs = slashed.flatMap((a, i) => (i % 2 ? [] : [[a, slashed[i + 1]]]))
  const [dmy, mdy] = [pairs.some(([a]) => a > 12), pairs.some(([, b]) => b > 12)]
  const order: Order = !pairs.length ? 'ymd' : dmy ? 'dmy' : mdy ? 'mdy' : new Intl.DateTimeFormat().formatToParts().findIndex((p) => p.type === 'month') < new Intl.DateTimeFormat().formatToParts().findIndex((p) => p.type === 'day') ? 'mdy' : 'dmy'

  const columns = Array.from({ length: width }, (_, i): Column => {
    const l = of(i)
    const { name, unit } = nameAndUnit(head[i] ?? '')
    const different = new Set(l.map((s) => s.toLowerCase())).size
    const kind: Column['kind'] = !l.length ? 'empty' : most(l, (s) => !!readMoment(s, order), 0.6) ? 'date' : most(l, (s) => readTime(s) !== undefined && !/^\d+\.\d+$/.test(s)) ? 'time' : most(l, (s) => YES.test(s) || NO.test(s)) ? 'yesno'
      : most(l, (s) => NUMERIC.test(s) && Number.isFinite(numberIn(s))) ? 'number' : most(l, (s) => readLength(s) !== null) ? 'length' : different <= 20 && (different <= l.length / 2 || l.length < 6) && l.every((s) => s.length <= 28) ? 'few' : 'words'
    const tag = toTag(name) || `column_${i + 1}`
    return { name: head[i] || `Column ${i + 1}`, role: 'skip', tag: find(tag)?.tag ?? tag, ...(unit ? { unit } : {}), some: [...new Set(l)].slice(0, 3), kind }
  })
  const is = (c: Column, r: RegExp) => r.test(c.name)
  const first = (f: (c: Column) => boolean) => columns.find((c) => c.role === 'skip' && f(c))
  const give = (role: Role, f: (c: Column) => boolean) => {
    const c = first(f)
    if (c) c.role = role
    return c
  }
  const END = /\b(end|ended|stop|until|to|finish|finished|out|ende|fine)\b/i
  const words = (c: Column) => c.name.replaceAll(/[_-]/g, ' ')
  const ends = (c: Column) => END.test(words(c))
  const when = give('when', (c) => c.kind === 'date' && !ends(c) && !is(c, /creat|modif|updat/i)) ?? give('when', (c) => c.kind === 'date')
  if (when) {
    const until = give('until', (c) => c.kind === 'date' && ends(c))
    give('time', (c) => c.kind === 'time' && !ends(c) && !is(c, /durat|length|dauer|elapsed/i))
    const untilTime = give('untilTime', (c) => c.kind === 'time' && ends(c))
    if (!until && !untilTime) give('length', (c) => ['length', 'time', 'number'].includes(c.kind) && is(c, /^(durat|length|dauer|elapsed|time spent)/i))
    else for (const c of columns) if (c.role === 'skip' && is(c, /^(durat|length|dauer|elapsed|time spent)/i)) c.kind = 'empty'
  }
  const what = give('what', (c) => ['few', 'words'].includes(c.kind) && is(c, /^(what|activity|project|category|habit|tracker|tag|type|name|task|event|exercise|aktivit|projekt|kategorie)/i) && of(columns.indexOf(c)).every((s) => s.length <= 40))
  if (what) give('amount', (c) => c.kind === 'number' && is(c, /^(amount|value|count|quantity|menge|wert|anzahl|number)/i))
  for (const c of columns) {
    if (c.role !== 'skip' || c.kind === 'empty' || c.kind === 'date' || is(c, /^(id|uuid|.*_id|index|row)$|_(low|high)$|^(user|email|client|timezone|utc.?offset|zone|day of week|weekday)$/i)) continue
    if (c.kind === 'words' || is(c, /^(notes?|comments?|text|description|journal|entry|notiz|beschreibung)/i)) c.role = 'text'
    else if (!what || c.kind === 'number') c.role = 'tracker'
  }
  return { columns, rows: body, order, unsure: pairs.length > 0 && !dmy && !mdy }
}

export interface Brought {
  notes: (Omit<Note, 'id'> & { id: string })[]
  spans: (Omit<Span, 'id'> & { id: string })[]
  /** What is not there yet, as it would be set up. */
  trackers: Omit<Tracker, 'id'>[]
  /** Rows without a date, or with nothing in them. */
  undated: number
  empty: number
}

/** `all`: what every row is about, if no column says so. The same file again gives the same ids, so nothing comes twice. */
export function bringTable(t: Table, find: (tag: string) => Omit<Tracker, 'id'> | undefined, all = ''): Brought {
  const at = (role: Role) => t.columns.findIndex((c) => c.role === role)
  const [when, time, until, untilTime, length, what, amount] = (['when', 'time', 'until', 'untilTime', 'length', 'what', 'amount'] as const).map(at)
  const texts = t.columns.flatMap((c, i) => (c.role === 'text' ? [i] : []))
  const values = t.columns.flatMap((c, i) => (c.role === 'tracker' && toTag(c.tag) ? [{ c, i, tag: c.tag.split('.').map(toTag).filter(Boolean).join('.') }] : []))
  const out: Brought = { notes: [], spans: [], trackers: [], undated: 0, empty: 0 }
  const seen = new Map<string, number>()
  const id = (at: number, of: string) => {
    const key = `${at.toString(36)}-${sameHash(of)}`
    const n = seen.get(key) ?? 0
    seen.set(key, n + 1)
    return `csv-${key}${n ? `-${n}` : ''}`
  }
  const moment = (m: Moment, ms: number) => {
    if (m.zone !== undefined && m.ms !== undefined) {
      const at = Date.UTC(m.y, m.m, m.d) + ms - m.zone * MIN
      return { at, off: m.zone || offsetAt(at) }
    }
    const at = new Date(m.y, m.m, m.d, 0, 0, 0, ms).getTime()
    return { at, off: offsetAt(at) }
  }
  const made = new Map<string, { type: Tracker['type']; label: string; unit?: string; max: number; picks: Set<string> }>()
  const meet = (tag: string, label: string, type: Tracker['type'], unit?: string) => made.get(tag) ?? made.set(tag, { type, label, ...(unit ? { unit } : {}), max: 0, picks: new Set() }).get(tag)!
  const isHours = (u?: string) => !!u && /^(h|hr|hrs|hours?|min|mins|minutes?|s|sec|seconds?)$/i.test(u)

  for (const r of t.rows) {
    const m = when < 0 ? undefined : readMoment(r[when] ?? '', t.order)
    if (!m) {
      out.undated++
      continue
    }
    const clock = (time >= 0 ? readTime(r[time] ?? '') : undefined) ?? m.ms
    // Noon belongs to the same day for everyone, whenever theirs begins.
    const begin = moment(m, clock ?? 12 * HOUR)
    let end: { at: number; off: number } | undefined
    const e = until >= 0 ? readMoment(r[until] ?? '', t.order) : undefined
    const last = untilTime >= 0 ? readTime(r[untilTime] ?? '') : undefined
    if (e && (e.ms !== undefined || last !== undefined)) end = moment(e, last ?? e.ms!)
    else if (last !== undefined && clock !== undefined) {
      end = moment(m, last)
      if (end.at < begin.at) end = moment({ ...m, d: m.d + 1 }, last)
    } else if (length >= 0 && r[length]) {
      const c = t.columns[length]
      const ms = c.kind === 'number' ? numberIn(r[length]) * (/^h/i.test(c.unit ?? '') ? HOUR : /^s/i.test(c.unit ?? '') ? 1000 : MIN) : readLength(r[length])
      if (ms && ms > 0) end = { at: begin.at + ms, off: begin.off }
    }
    const label = (what >= 0 && r[what]) || all
    const name = toTag(label)
    const parts: string[] = []
    for (const { c, i, tag } of values) {
      const v = r[i]
      if (!v) continue
      if (c.kind === 'number' || (c.unit && Number.isFinite(numberIn(v)))) {
        const n = numberIn(v)
        if (!Number.isFinite(n)) continue
        const own = /[\p{L}%°/$€£¥]+$/u.exec(v)?.[0]
        const unit = c.unit || own
        if (isHours(unit)) meet(tag, nameAndUnit(c.name).name, 'timer')
        else {
          const x = meet(tag, nameAndUnit(c.name).name, 'value', unit)
          x.max = Math.max(x.max, n)
        }
        parts.push(token(tag, `${n}${unit ?? ''}`))
      } else if (c.kind === 'yesno') {
        meet(tag, c.name, 'yesno')
        parts.push(token(tag, YES.test(v) ? 'yes' : 'no'))
      } else if (c.kind === 'length' || c.kind === 'time') {
        meet(tag, c.name, c.kind === 'length' ? 'timer' : 'text')
        parts.push(token(tag, v))
      } else {
        meet(tag, c.name, c.kind === 'few' ? 'choice' : 'text').picks.add(v.replace(/[()]/g, '').slice(0, 60))
        parts.push(token(tag, v.slice(0, 500)))
      }
    }
    const said = texts.map((i) => r[i]).filter(Boolean).join('\n')
    if (name && end && end.at > begin.at) {
      meet(name, label, 'timer')
      const key = id(begin.at, r.join('\u0001'))
      out.spans.push({ id: key, tag: name, start: begin.at, off: begin.off, end: end.at, endOff: end.off })
      const text = [parts.join(' '), said].filter(Boolean).join('\n')
      if (text) out.notes.push({ id: key, at: end.at, off: end.off, text, span: key, mark: 'end' })
      continue
    }
    if (name) {
      const n = amount >= 0 && r[amount] ? numberIn(r[amount]) : NaN
      const x = meet(name, label, Number.isFinite(n) ? 'value' : 'tick', Number.isFinite(n) ? t.columns[amount].unit : undefined)
      if (Number.isFinite(n)) [x.type, x.max] = [x.type === 'tick' ? 'value' : x.type, Math.max(x.max, n)]
      parts.unshift(token(name, Number.isFinite(n) ? `${n}${t.columns[amount].unit ?? ''}` : undefined))
    }
    const text = [parts.join(' '), said].filter(Boolean).join('\n')
    if (!text) out.empty++
    else out.notes.push({ id: id(begin.at, r.join('\u0001')), ...begin, text })
  }
  const COLOURS = ['blue', 'orange', 'aqua', 'yellow', 'magenta', 'green', 'violet', 'red'] as const
  const EMOJI: Partial<Record<Tracker['type'], string>> = { timer: '⏱️', value: '🔢', yesno: '✅', choice: '🔘', text: '✍️' }
  for (const [tag, x] of made) {
    const known = find(tag)
    if (known && (known.type === x.type || (known.type === 'range' && x.type === 'value'))) {
      out.trackers.push({ ...known, ...(x.unit && known.unit && unitOf(x.unit) !== unitOf(known.unit) ? { unit: x.unit } : {}), tag })
      continue
    }
    const top = 10 ** Math.ceil(Math.log10(Math.max(1, x.max)))
    const max = [0.2, 0.5, 1].map((k) => k * top).find((n) => n >= x.max) ?? top
    out.trackers.push({
      tag, label: x.label.replaceAll('_', ' '), emoji: EMOJI[x.type] ?? '👆', colour: COLOURS[out.trackers.length % COLOURS.length], type: x.type, ...(x.unit ? { unit: x.unit } : {}),
      ...(x.type === 'value' ? { min: 0, max, step: max <= 10 ? 0.1 : 1 } : x.type === 'choice' ? { picks: [...x.picks].slice(0, 20) } : x.type === 'timer' ? { ask: {} } : {}),
    })
  }
  return out
}
