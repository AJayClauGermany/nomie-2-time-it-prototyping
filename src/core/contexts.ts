import { t } from '../lang/lang'
import { readValue, tokens, toTag, type Token } from './text'
import { addDays, clamp, DAY, dayOf, daysBetween, MIN, minuteOf, pad, weekday } from './time'
import { isUnder } from './tree'
import type { Note } from './types'
import { median } from './stats'

/**
 * What was going on, with a `+` in front: `+travel`, `+sick`, `+exams`. A tracker says what happened, a context what it
 * happened in. It lasts for days, and says something about everything that was logged on them, without a word in any of
 * those notes.
 *
 *   +sick                     that day
 *   +travel(5 days)           that many, beginning with the day it was written on
 *   +travel(until friday)     also a date, tomorrow, or a time of the day
 *   +travel(24 dec - 3 jan)   from when to when, whenever it was written
 *   +travel(start)            until further notice; also since monday
 *   +travel(end)              it is over
 *   +travel(5h), (9:00-17:00) hours of a day
 *   +travel(@paris 5 days)    where, or with whom; also +travel to @paris, and +travel(to paris) is saved as the first
 *
 * Like values, all of this stands in the notes, and the stretches are worked out from them.
 */
export type When =
  | { kind: 'day' }
  /** Whole days. Without a last one, until further notice. `days` is there if a number of days was written. */
  | { kind: 'days'; first: string; last?: string; days?: number }
  /** To the minute, from midnight of the day it was written on. Without `from`, from when it was written. */
  | { kind: 'hours'; from?: number; to: number }
  /** So long, from when it was written. */
  | { kind: 'length'; ms: number }
  | { kind: 'end' }
  /** `+sick(0)`: it was not. */
  | { kind: 'not' }
  /** Something else stands there, such as `+weather(rain)`. It is about that day. */
  | { kind: 'word'; word: string }

const START = /^(?:start(?:s|ed|ing)?|begins?|began|on|open|from now(?: on)?|until further notice|ongoing)$/i
const END = /^(?:end(?:s|ed)?|stop(?:s|ped)?|over|off|done|finished|back)$/i
const NOT = /^(?:no|not|none|never)$/i
const EACH: Record<string, number> = { d: 1, day: 1, days: 1, night: 1, nights: 1, w: 7, wk: 7, wks: 7, week: 7, weeks: 7, month: 30, months: 30 }
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const DAYNAME = /^(?:next |this |last )?(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rs?|rsday)?|fri(?:day)?|sat(?:urday)?)$/
const MONTH = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?`
const DATE = [new RegExp(String.raw`^(?<d>\d{1,2})(?:st|nd|rd|th|\.)?\s*(?:of\s+)?(?<m>${MONTH})(?:,?\s+(?<y>\d{4}))?$`), new RegExp(String.raw`^(?<m>${MONTH})\s*(?<d>\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(?<y>\d{4}))?$`)]
/** Further than this is a mistake, or not about days. */
const MOST = 1000

const real = (day: string) => {
  const ms = Date.parse(`${day}T12:00:00Z`)
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day ? day : undefined
}

/** A day in words. Without a year, the one that comes next, the last one, or the nearest. */
export function readDay(text: string, today: string, way: 'next' | 'last' | 'near' = 'near'): string | undefined {
  const s = text.trim().toLowerCase()
  if (/^\d{4}([-/])\d{2}\1\d{2}$/.test(s)) return real(s.replaceAll('/', '-'))
  if (s === 'today' || s === 'now' || s === 'tonight') return today
  if (s === 'tomorrow') return addDays(today, 1)
  if (s === 'yesterday') return addDays(today, -1)
  const ago = /^(\d+)\s*(\p{L}+)\s+ago$/u.exec(s)
  if (ago && EACH[ago[2]] && Number(ago[1]) * EACH[ago[2]] < MOST) return addDays(today, -Number(ago[1]) * EACH[ago[2]])
  const name = DAYNAME.exec(s)
  if (name) {
    const by = (WEEKDAYS.indexOf(name[1].slice(0, 3)) - weekday(today) + 7) % 7
    // "Until Friday", said on a Friday, is today. "Next Friday" is not.
    if (s.startsWith('last ')) return addDays(today, by - 7)
    if (way === 'last') return addDays(today, by && by - 7)
    return addDays(today, by || (s.startsWith('next ') ? 7 : 0))
  }
  for (const re of DATE) {
    const g = re.exec(s)?.groups
    if (!g) continue
    const at = (y: number) => real(`${y}-${pad(MONTHS.indexOf(g.m.slice(0, 3)) + 1)}-${pad(Number(g.d))}`)
    if (g.y) return at(Number(g.y))
    const y = Number(today.slice(0, 4))
    const all = [y - 1, y, y + 1].map(at).filter((d) => d !== undefined)
    if (way === 'next') return all.find((d) => d >= today)
    if (way === 'last') return all.findLast((d) => d <= today)
    return all.sort((a, b) => Math.abs(daysBetween(today, a)) - Math.abs(daysBetween(today, b)))[0]
  }
}

/** What stands in the brackets of a context, seen from the day it was written on. */
export function readWhen(raw: string | undefined, today: string): When {
  const s = (raw ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
  if (!s) return { kind: 'day' }
  if (START.test(s)) return { kind: 'days', first: today }
  if (END.test(s)) return { kind: 'end' }
  if (NOT.test(s)) return { kind: 'not' }
  const v = readValue(s)
  if (v.kind === 'number') {
    const each = v.unit === undefined ? 1 : EACH[v.unit]
    const days = Math.ceil(v.n * (each ?? 0))
    if (v.n <= 0) return { kind: 'not' }
    // "3 jan" has a unit that is none.
    if (each && days <= MOST) return { kind: 'days', first: today, last: addDays(today, days - 1), days }
  }
  if (v.kind === 'length') return v.ms > 0 && v.ms < MOST * DAY ? { kind: 'length', ms: v.ms } : { kind: 'word', word: raw!.trim() }
  if (v.kind === 'between') return { kind: 'hours', from: v.from, to: v.to > v.from ? v.to : v.to + 1440 }

  // Only a dash between two dates divides anything.
  const d = s.replace(/(\d{4})-(\d{2})-(\d{2})/g, '$1/$2/$3')
  const until = /^(?:until|till?|to|through|up to|-|–)\s*(.+)$/.exec(d)
  if (until) {
    const last = readDay(until[1], today, 'next')
    if (last && last >= today) return { kind: 'days', first: today, last }
    const at = readValue(/^\d{1,2}(:\d{2})?$/.test(until[1]) ? `at ${until[1]}` : until[1])
    if (at.kind === 'clock') return { kind: 'hours', to: at.minute }
  }
  const since = /^(?:since|from)\s+(.+?)(?:\s*(?:-|–|to|until|till?)\s*(.+))?$/.exec(d)
  const two = since?.[2] ? [since[1], since[2]] : /^(.+?)\s*(?:–|\bto\b|\buntil\b|\btill?\b|-)\s*(.+)$/.exec(d)?.slice(1)
  if (two) {
    // "24 - 28 dec": the month is said once.
    const month = /^\d{1,2}$/.test(two[0]) && /\p{L}+\.?/u.exec(two[1])?.[0]
    const first = readDay(month ? `${two[0]} ${month}` : two[0], today)
    const last = first && readDay(/^\d{1,2}$/.test(two[1]) && first ? `${first.slice(0, 8)}${two[1].padStart(2, '0')}` : two[1], first, 'next')
    if (first && last && last >= first && daysBetween(first, last) < MOST) return { kind: 'days', first, last }
  } else if (since) {
    const first = readDay(since[1], today, 'last') ?? readDay(`${since[1]} ago`, today)
    if (first && first <= today) return { kind: 'days', first }
  }
  if (/^(this |the )?weekend$/.test(s)) return { kind: 'days', first: weekday(today) === 0 ? today : readDay('saturday', today)!, last: readDay('sunday', today)! }
  if (/^this week$/.test(s)) return { kind: 'days', first: today, last: readDay('sunday', today)! }
  const day = readDay(s, today)
  if (day) return { kind: 'days', first: day, last: day }
  return { kind: 'word', word: raw!.trim() }
}

/** The same, so that it means the same on any other day. What was already clear stays as it was written. */
export function settleWhen(raw: string, today: string): string {
  const w = readWhen(raw, today)
  if (w.kind !== 'days' || w.days || START.test(raw.trim()) || /^\d{4}-\d{2}-\d{2} to \d{4}-\d{2}-\d{2}$/.test(raw.trim())) return raw
  return whenText(w.first, w.last, today)
}
export const whenText = (first: string, last: string | undefined, today: string) =>
  last === undefined ? (first === today ? 'start' : `since ${first}`) : first === last && first === today ? '' : first === today ? `until ${last}` : `${first} to ${last}`

/** `inside`: who and where, already written. */
export const contextToken = (name: string, raw = '', inside = '') => (raw || inside ? `+${name}(${[raw, inside].filter(Boolean).join(' ')})` : `+${name}`)

const LINK = String.raw`(?:at|in|to|with|and|&|near|from|by)`
/** What stands in the brackets about time, without the words that led to someone or somewhere: "in @paris until friday". */
export function timeIn(t: Token): string | undefined {
  if (!t.raw || !t.parts) return t.raw
  const today = '2024-01-01'
  const tidy = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '')
  if (readWhen(t.raw, today).kind !== 'word') return t.raw
  const some = tidy(t.raw.replace(new RegExp(String.raw`(?:^|\s)(?:with|in|and|&|near)(?=\s|,|$)`, 'gi'), ' '))
  const rest = tidy(some.replace(new RegExp(String.raw`(?:(?:^|[\s,]+)${LINK})+$|^(?:${LINK}[\s,]+)+`, 'gi'), ''))
  return [some, rest].find((s) => s && readWhen(s, today).kind !== 'word') ?? (rest || undefined)
}
/** Someone and somewhere in its brackets, as it was written: "to @paris with @mom". */
const about = (text: string, t: Token) =>
  (t.parts ?? []).map((p) => (new RegExp(String.raw`(?<=[\s(,])${LINK}\s+(?:the\s+)?$`, 'i').exec(text.slice(t.from, p.from))?.[0] ?? '') + text.slice(p.from, p.to)).join(' ')
/** Whom or what a context is about: what is in its brackets, and what follows it in the sentence, as in "+travel to @paris". */
export function nounsOf(text: string, list: Token[], i: number): string[] {
  const out = (list[i].parts ?? []).filter((p) => p.type === 'person').map((p) => p.name)
  const between = new RegExp(String.raw`^\s*(?:(?:${LINK}|the|,)\s+)*$`, 'i')
  for (let k = i + 1; list[k]?.type === 'person' && between.test(text.slice(list[k - 1].to, list[k].from)); k++) out.push(list[k].name)
  return [...new Set(out)]
}
type Found = { time: string; nouns: { name: string; /** As it was typed. */ label: string; /** The word that led there. */ link?: string }[] }
/**
 * Someone or somewhere without an @: "to niagara falls, 5 days", "until friday with mom". Only after a word that leads
 * there, or if the name is known, or anyway if `bare`, and only if the rest is about time. Otherwise it is a word like any other.
 */
export function findNouns(raw: string, today: string, known: (name: string) => string | undefined, bare = false): Found | undefined {
  const words = raw.trim().split(/[\s,]+/).filter(Boolean)
  if (words.length > 12) return
  const find = (list: string[]): Found | undefined => {
    const time = list.join(' ')
    if (readWhen(time, today).kind !== 'word') return { time, nouns: [] }
    for (let n = 1; n <= list.length; n++) {
      for (let i = 0; i + n <= list.length; i++) {
        const part = list.slice(i, i + n)
        const led = n > 1 && new RegExp(`^${LINK}$`, 'i').test(part[0])
        const name = (led ? part.slice(1) : part).join(' ').replace(/^the /i, '')
        const mine = known(name)
        // "In june" is a time, even if this is not a way to write one.
        if (!mine && (!led || !/^\p{L}/u.test(name) || readDay(`1 ${name}`, today) || readWhen(name, today).kind !== 'word')) continue
        const rest = find([...list.slice(0, i), ...list.slice(i + n)])
        const own = mine ?? toTag(name)
        if (rest && own) return { time: rest.time, nouns: [{ name: own, label: name, ...(led ? { link: part[0].toLowerCase() } : {}) }, ...rest.nouns] }
      }
    }
  }
  const found = find(words)
  if (found) return found.nouns.length ? found : undefined
  if (!bare) return
  for (let n = 1; n <= words.length; n++) {
    for (let i = 0; i + n <= words.length; i++) {
      const name = words.slice(i, i + n).join(' ')
      const time = [...words.slice(0, i), ...words.slice(i + n)].join(' ')
      const odd = words.slice(i, i + n).some((w) => new RegExp(`^${LINK}$`, 'i').test(w) || readDay(`1 ${w}`, today))
      if (!odd && /^\p{L}/u.test(name) && toTag(name) && readWhen(name, today).kind === 'word' && readWhen(time, today).kind !== 'word') return { time, nouns: [{ name: toTag(name), label: name }] }
    }
  }
}
/** Those that are always somewhere or with someone, so that `+travel(niagara falls)` needs no word that leads there. */
export const isWhere = (name: string) => /^(?:travel(?:ling)?|holiday|trip|vacation)(?:\.|$)/.test(name)
const isWith = (name: string) => /^(?:visitors?|friends|family)(?:\.|$)/.test(name)
/** Everyone and everywhere a text names in words, in the brackets of its contexts. */
export const newIn = (text: string, today: string, known: (name: string) => string | undefined) =>
  allIn(tokens(text)).flatMap((t) => (inWords(t, today, known)?.nouns ?? []).map((n) => ({ ...n, place: isWhere(t.name) ? !/^(?:with|and|&)$/.test(n.link ?? '') : /^(?:at|in|to|near|from)$/.test(n.link ?? '') })))
export const inWords = (t: Token, today: string, known: (name: string) => string | undefined) => (t.raw && !t.parts ? findNouns(t.raw, today, known, isWhere(t.name) || isWith(t.name)) : undefined)

/** Every context in a text, however deep, the last first, so that they can be replaced in place. */
function allIn(list: Token[]): Token[] {
  return list.flatMap((t) => [...allIn(t.parts ?? []), ...(t.type === 'context' ? [t] : [])]).sort((a, b) => b.from - a.from)
}
/** Rewrites what stands in the brackets of contexts about time. `undefined` takes one out, and what is in it with it. */
export function mapContexts(text: string, f: (t: Token) => string | undefined): string {
  let out = text
  let cut = false
  for (const t of allIn(tokens(text))) {
    // Something was logged in there, which is not about when.
    if (t.parts?.some((p) => p.type !== 'person')) continue
    const own = { ...t, raw: timeIn(t) }
    const raw = f(own)
    if (raw === (own.raw ?? '')) continue
    cut ||= raw === undefined
    out = out.slice(0, t.from) + (raw === undefined ? '' : contextToken(t.name, raw, about(text, t))) + out.slice(t.to)
  }
  return cut ? out.replace(/[ \t]{2,}/g, ' ').replace(/ +([.,!?])/g, '$1').trim() : out
}
export const settleContexts = (text: string, today: string, known: (name: string) => string | undefined = () => undefined) =>
  mapContexts(text, (t) => {
    if (!t.raw) return ''
    const found = inWords(t, today, known)
    return found ? [found.time && settleWhen(found.time, today), ...found.nouns.map((x) => `${x.link ? `${x.link} ` : ''}@${x.name}`)].filter(Boolean).join(' ') : settleWhen(t.raw, today)
  })
/** Puts someone or somewhere into the first mention of a context, or takes them out of all. */
export function changeNoun(text: string, name: string, noun: string, there: boolean): string {
  let out = text
  let done = false
  const list = tokens(text)
  for (const [i, t] of [...list.entries()].reverse()) {
    if (t.type !== 'context' || t.name !== name) continue
    if (there) {
      if (done || list.slice(0, i).some((x) => x.type === 'context' && x.name === name) || nounsOf(text, list, i).includes(noun)) continue
      done = true
      out = out.slice(0, t.from) + contextToken(name, timeIn(t), [about(text, t), `@${noun}`].filter(Boolean).join(' ')) + out.slice(t.to)
      continue
    }
    // In the sentence the word stays, only not as a name.
    for (const p of list.slice(i + 1, i + 1 + nounsOf(text, list, i).length).reverse()) if (p.type === 'person' && p.name === noun) out = out.slice(0, p.from) + noun.replaceAll('_', ' ') + out.slice(p.to)
    const kept = (t.parts ?? []).filter((p) => !(p.type === 'person' && p.name === noun))
    if (kept.length !== (t.parts?.length ?? 0)) out = out.slice(0, t.from) + contextToken(name, timeIn(t), about(text, { ...t, parts: kept })) + out.slice(t.to)
  }
  return out
}

/** One context in one note. */
export interface Mention {
  name: string
  raw?: string
  /** Where, or with whom. */
  with?: string[]
  note: Note
}
/** Someone or somewhere, and on which of its days. Without a last one, until the end. */
export interface With {
  name: string
  first: string
  last?: string
}
/** A stretch of time with a context. */
export interface Episode {
  name: string
  from: number
  /** Without one, it goes on until further notice. */
  to?: number
  first: string
  last?: string
  /** Only mentioned on a day. Nobody said that it goes on. */
  brief?: true
  /** Where, or with whom, in order. */
  with?: With[]
  /** Everything it was put together from, in order. */
  notes: Note[]
}
/** What a day is. */
export interface Calendar {
  of(ms: number, off?: number): string
  begins(day: string): number
  ends(day: string): number
}

/**
 * Puts stretches together from what was written over time. What was written last counts: on holiday for a week, and two
 * days later until Friday, is until Friday. An end closes what goes on at that moment, and every kind of it.
 *
 * Someone is at one place at a time, so a new one takes over from the last. People come and go each by themselves: Bob
 * staying for two days does not send Mom home.
 */
export function episodesOf(mentions: Mention[], calendar: Calendar, isPlace: (name: string) => boolean = () => false): Episode[] {
  const byName = new Map<string, Episode[]>()
  for (const m of mentions.toSorted((a, b) => a.note.at - b.note.at)) {
    const { note } = m
    const today = calendar.of(note.at, note.off)
    const w = readWhen(m.raw, today)
    if (w.kind === 'not') continue
    if (w.kind === 'end') {
      for (const [name, list] of byName) {
        if (name !== m.name && !isUnder(name, m.name)) continue
        for (const e of list) {
          if (e.brief || e.from > note.at || (e.to !== undefined && e.to <= note.at)) continue
          const left = m.with && e.with?.filter((x) => !m.with!.includes(x.name) && !isPlace(x.name) && (x.last === undefined || x.last > today))
          if (left?.length && !m.with!.some(isPlace)) {
            for (const x of e.with!) if (m.with!.includes(x.name) && (x.last === undefined || x.last > today)) x.last = today < x.first ? x.first : today
            e.notes.push(note)
            continue
          }
          e.to = note.at
          // Over in the morning: that day is not one of them any more.
          e.last = today > e.first && dayOf(note.at, note.off, 0) === today && minuteOf(note.at, note.off) < 720 ? addDays(today, -1) : today
          e.notes.push(note)
        }
      }
      continue
    }
    const list = byName.get(m.name) ?? byName.set(m.name, []).get(m.name)!
    const e: Episode = { name: m.name, from: note.at, first: today, notes: [note] }
    if (w.kind === 'days') {
      if (w.first !== today) Object.assign(e, { first: w.first, from: calendar.begins(w.first) })
      if (w.last !== undefined) Object.assign(e, { last: w.last, to: calendar.ends(w.last) })
    } else if (w.kind === 'length' || w.kind === 'hours') {
      const midnight = note.at - ((note.at + note.off * MIN) % DAY)
      if (w.kind === 'hours' && w.from !== undefined) e.from = midnight + w.from * MIN
      e.to = w.kind === 'length' ? note.at + w.ms : midnight + w.to * MIN
      if (e.to <= e.from) e.to += DAY
      e.first = calendar.of(e.from, note.off)
      e.last = calendar.of(e.to - 1, note.off)
    } else Object.assign(e, { last: today, to: calendar.ends(today), brief: true })

    if (m.with) e.with = m.with.map((name) => ({ name, first: e.first, ...(e.last !== undefined && !e.brief ? { last: e.last } : {}) }))

    const touches = (x: Episode) => (x.last === undefined || e.first <= addDays(x.last, x.brief || e.brief ? 0 : 1)) && (e.last === undefined || x.first <= e.last)
    const old = list.findLast((x) => touches(x) && (e.brief || !x.brief || x.first === e.first))
    if (!old) list.push(e)
    else {
      old.notes.push(note)
      const others = !!e.with && !!old.with && !e.with.some((x) => isPlace(x.name) || old.with!.some((y) => y.name === x.name))
      if (e.with) old.with = joined(old.with, e.with, isPlace)
      if (e.brief) continue
      if (e.first < old.first) Object.assign(old, { first: e.first, from: e.from })
      else old.from = Math.min(old.from, e.from)
      // What is only about earlier days changes nothing about how long it goes on.
      const later = e.last === undefined || e.last >= today || (old.last !== undefined && e.last > old.last)
      // Longer than was said at first: so are those who were to stay until the end.
      if (!e.with && later) for (const x of old.with ?? []) if (x.last === old.last) delete x.last
      const longer = old.last !== undefined && (e.last === undefined || e.last > old.last)
      if (old.brief || (later && (!others || longer))) Object.assign(old, { last: e.last, to: e.to })
      delete old.brief
    }
  }
  const out = [...byName.values()].flatMap((l) => together(l, isPlace)).sort((a, b) => a.from - b.from)
  for (const e of out) {
    if (e.with && e.last === undefined) e.with = once(e.with)
    if (!e.with || e.last === undefined) continue
    e.with = once(e.with).filter((x) => x.first <= e.last!).map((x) => (x.last !== undefined && x.last >= e.last! ? { name: x.name, first: x.first } : x))
    if (!e.with.length) delete e.with
  }
  return out
}
/** Nobody is there twice at the same time. */
function once(list: With[]): With[] {
  const out: With[] = []
  for (const x of list) {
    const same = out.find((y) => y.name === x.name && (y.last === undefined || x.first <= addDays(y.last, 1)))
    if (!same) out.push({ ...x })
    else if (x.last === undefined) delete same.last
    else if (same.last !== undefined && same.last < x.last) same.last = x.last
  }
  return out
}
/** Both, in order. The same one twice is there from the first time on, for as long as was said last. */
function joined(a: With[] = [], b: With[], isPlace: (name: string) => boolean): With[] {
  const out = a.map((x) => ({ ...x }))
  for (const y of b) {
    if (isPlace(y.name)) for (const x of out) if (isPlace(x.name) && x.name !== y.name && x.first < y.first && (x.last === undefined || x.last >= y.first)) x.last = addDays(y.first, -1)
    const same = out.find((x) => x.name === y.name && (x.last === undefined || y.first <= addDays(x.last, 1)))
    if (same) {
      const first = same.first < y.first ? same.first : y.first
      delete same.last
      Object.assign(same, y, { first })
    } else out.push({ ...y })
  }
  return out.sort((x, y) => (x.first < y.first ? -1 : x.first > y.first ? 1 : 0))
}
/** What was said later can reach over what stood on its own before, such as a mention on one of its days. */
function together(list: Episode[], isPlace: (name: string) => boolean): Episode[] {
  const out: Episode[] = []
  for (const e of list.sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : (a.brief ? 1 : 0) - (b.brief ? 1 : 0)))) {
    const at = out.at(-1)
    if (!at || (at.last !== undefined && e.first > at.last)) {
      out.push(e)
      continue
    }
    at.notes = [...new Set([...at.notes, ...e.notes])].sort((a, b) => a.at - b.at)
    if (e.with) at.with = joined(at.with, e.with, isPlace)
    if (!e.brief) at.from = Math.min(at.from, e.from)
    if (at.last === undefined || (e.last !== undefined && e.last <= at.last)) continue
    Object.assign(at, { last: e.last, to: e.to })
  }
  return out
}

/** Who was there and where it was on a day. */
export const withOn = (e: Episode, day: string): string[] => (e.with ?? []).filter((x) => x.first <= day && (x.last === undefined || day <= x.last)).map((x) => x.name)
export const covers = (e: Episode, day: string) => e.first <= day && (e.last === undefined || day <= e.last)
/** Goes on right now. Something that was only mentioned does not. */
export const isOn = (e: Episode, now: number) => !e.brief && e.from <= now && (e.to === undefined || now < e.to)
export const isOf = (e: { name: string }, name: string) => e.name === name || isUnder(e.name, name)

/** The days with it, up to `today`. */
export function daysOf(list: Episode[], today: string): Set<string> {
  const out = new Set<string>()
  for (const e of list) for (let d = e.first; d <= today && (e.last === undefined || d <= e.last); d = addDays(d, 1)) out.add(d)
  return out
}
/** Days in a row are one stretch, however many notes they came from. */
export function runs(days: Iterable<string>): { first: string; last: string; days: number }[] {
  const out: { first: string; last: string; days: number }[] = []
  for (const d of [...days].sort()) {
    const at = out.at(-1)
    if (at && addDays(at.last, 1) === d) Object.assign(at, { last: d, days: at.days + 1 })
    else out.push({ first: d, last: d, days: 1 })
  }
  return out
}
/** How long it usually lasts, and how often it comes back, once that can be told. */
export function rhythmOf(days: Set<string>, open?: string): { length?: number; every?: number; times: number } {
  const all = runs(days)
  const done = all.filter((r) => !open || r.last < open)
  const gaps = all.slice(1).map((r, i) => daysBetween(all[i].first, r.first))
  const even = gaps.length >= 2 && Math.max(...gaps) - Math.min(...gaps) <= Math.max(4, median(gaps) * 0.35)
  return { times: all.length, ...(done.length >= 2 ? { length: Math.round(median(done.map((r) => r.days))) } : {}), ...(even ? { every: Math.round(median(gaps)) } : {}) }
}

/** How long to go on without asking whether it still does. Each time it did, it is asked later. */
export function askAfter(e: Episode, usual: number | undefined, said?: string): string {
  if (said && said >= e.first) return addDays(said, clamp(daysBetween(e.first, said), 7, 90))
  return addDays(e.first, Math.max(7, Math.ceil((usual ?? 0) * 1.6)))
}

/** Common ones, to begin with. */
export const COMMON: { name: string; label: string; emoji: string }[] = [
  { name: 'travel', label: t('Travelling'), emoji: '✈️' },
  { name: 'holiday', label: t('Holiday'), emoji: '🌴' },
  { name: 'sick', label: t('Sick'), emoji: '🤒' },
  { name: 'busy', label: t('Busy time'), emoji: '🔥' },
  { name: 'visitors', label: t('Visitors'), emoji: '🛋️' },
  { name: 'period', label: t('Period'), emoji: '🩸' },
]

/**
 * Changes from when to when it went on, or takes it out of the notes, in the notes it comes from. The first says it all
 * from then on, and none of the others may contradict it, nor an end among `all` that ended nothing before. Gives the notes that change, with their new text.
 */
export function rewrite(e: Episode, days: { first: string; last?: string } | undefined, dayOfNote: (n: Note) => string, all: Mention[] = []): { note: Note; text: string }[] {
  let said = false
  const above = (name: string) => name === e.name || isUnder(e.name, name)
  const ends = days ? all.filter((m) => above(m.name) && covers({ ...e, ...days, last: days.last }, dayOfNote(m.note)) && readWhen(m.raw, dayOfNote(m.note)).kind === 'end').map((m) => m.note) : []
  return [...new Set([...e.notes, ...ends])].flatMap((note) => {
    const today = dayOfNote(note)
    const text = mapContexts(note.text, (t) => {
      if (t.name !== e.name) return isUnder(e.name, t.name) && readWhen(t.raw, today).kind === 'end' ? undefined : (t.raw ?? '')
      if (!days) return undefined
      if (!said) {
        said = true
        return whenText(days.first, days.last, today)
      }
      return covers({ ...e, ...days, last: days.last }, today) ? '' : undefined
    })
    return text === note.text ? [] : [{ note, text }]
  })
}
