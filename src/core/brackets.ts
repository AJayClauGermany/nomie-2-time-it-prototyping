import { valueFor } from './stops'
import { insideOf, readNumber, readValue, token, tokens, type Token, type Value } from './text'
import { hms, likelyLength, MIN } from './time'
import type { Tracker } from './types'
import { convert, dimensionOf, isMeasure, unitOf, waysOf } from './units'
import { counts, rulesOf, worth, yesNo } from './worth'

/**
 * Several values in one bracket, in any order: `#run(5km 28:00)`, `#lift(3x8 40kg)`, `#bp(120/80)`. The unit says which
 * is which, and numbers without one go by the order of the parts. What is saved is the long way of writing it,
 * `#bp(#systolic(120) #diastolic(80))`, so it means the same when the parts change one day, and to any other reader.
 */
export interface World {
  tracker: (tag: string) => Tracker | undefined
  /** How long a stopwatch usually takes, to tell 23 minutes from 23 hours. */
  usual?: (tag: string) => number | undefined
}
export interface Split {
  /** What belongs to the thing itself, such as how long the run was. */
  own?: string
  parts: { tag: string; text: string }[]
  /** What fits nowhere. Then nothing is taken apart. */
  left: string[]
}
interface Piece {
  text: string
  value: Value
}

/** What the numbers in its brackets can be about, in order. */
export const slotsOf = (t: Tracker): string[] => [...new Set(t.type === 'form' ? t.items : t.type === 'timer' ? [...(t.ask?.end ?? []), ...(t.ask?.start ?? [])] : t.parts)].filter((x) => x !== t.tag)

const N = String.raw`(?:\d[\d.,]*\d|\d|\.\d+)`
const TIME = String.raw`(?:d|days?|h|hrs?|hours?|m|mins?|minutes?|s|secs?|seconds?|ms)(?![\p{L}])`
const at = (pattern: string) => new RegExp(pattern, 'iuy')
const PIECES = {
  between: at(String.raw`\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m)?\s*[-–]\s*\d{1,2}(?::\d{2})?\s*[ap]\.?m\b\.?|\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}|\d{1,2}(?::\d{2})?\s*[ap]\.?m\s*[-–]\s*\d{1,2}(?::\d{2})?`),
  clock: at(String.raw`at\s+\d{1,2}(?::\d{2})?(?:\s*[ap]\.?m\b\.?)?|\d{1,2}(?::\d{2})?\s*[ap]\.?m\b\.?`),
  length: at(String.raw`[~≈]?\d+(?::[0-5]?\d){1,3}(?:\.\d+)?|[~≈]?\d+\s*h\s*[0-5]?\d(?![\d\p{L}.:])|[~≈]?(?:\d+(?:\.\d+)?\s*${TIME}\s*)+`),
  times: at(String.raw`\d+(?:\s*[x×]\s*${N})+(?![\d:])`),
  number: at(String.raw`[~≈]?\s*[$€£¥]?\s*[-−]?${N}(?:\s*[-–]\s*${N}|\s+to\s+[-−]?${N})?`),
  /** By how much it may be off. */
  give: at(String.raw`\s*(?:±|\+\/[-−])\s*${N}(?:[\p{L}%°µ$€£¥]+)?`),
}
const SEPARATOR = /[\s,;/+&]+/y
const WORD = /[^\s,;/]+/y

/** Cuts the bracket into values. A unit may stand apart from its number if it is known to be one. */
function piecesOf(raw: string, t: Tracker, slots: Tracker[]): Piece[] {
  const out: Piece[] = []
  const all = [t, ...slots]
  const isUnit = (word: string) => dimensionOf(word) !== undefined || /^[$€£¥%]$/.test(word) || all.some((x) => named(x, word))
  const words = all.flatMap((x) => [...(x.picks ?? []), ...(x.type === 'range' ? [x.minLabel, x.maxLabel, ...(x.stops ?? []).map((s) => s.label)] : [])]).filter((w): w is string => !!w).sort((a, b) => b.length - a.length)
  let i = 0
  const take = (re: RegExp) => {
    re.lastIndex = i
    const m = re.exec(raw)
    if (m) i = re.lastIndex
    return m?.[0]
  }
  /** Straight behind the number, or a known one after a space. */
  const unit = () => {
    const from = i
    const close = take(/[\p{L}%°µ$€£¥][\p{L}%°µ]*/uy)
    if (close) return close
    const far = take(/\s+(?:fl\.? ?oz|[\p{L}%°µ$€£¥]+)/iuy)
    if (far && isUnit(far.trim())) return far
    i = from
    return ''
  }
  const put = (text: string) => out.push({ text: text.trim(), value: readValue(text) })
  while (i < raw.length) {
    if (take(SEPARATOR)) continue
    const from = i
    const word = words.find((w) => raw.slice(i, i + w.length).toLowerCase() === w.toLowerCase() && !/^[\p{L}\p{N}]/u.test(raw.slice(i + w.length)))
    if (word) {
      i += word.length
      out.push({ text: word, value: { kind: 'word', word } })
      continue
    }
    const time = take(PIECES.between) ?? take(PIECES.clock) ?? take(PIECES.length)
    if (time) {
      put(time + (take(PIECES.give) ?? ''))
      continue
    }
    const times = take(PIECES.times)
    if (times) {
      const each = times.split(/\s*[x×]\s*/i)
      const u = unit()
      // "8 x 40kg" is eight of forty kilos, not 320 of them. "3x8x40" is that three times.
      const last = u || each.length > 2 ? each.pop()! + u : ''
      if (each.length > 2) out.push({ text: times, value: { kind: 'word', word: times } })
      else put(each.join('x'))
      if (last) put(last)
      continue
    }
    const number = take(PIECES.number)
    if (number) {
      let u = unit()
      if (take(PIECES.give)) u ||= unit()
      const other = !u && /^\/(\d+)(?![\d\p{L}./])/u.exec(raw.slice(i))
      // Half a pizza is one number, and so is four out of five. Otherwise a card has no halves, and 80/120 is two.
      const scale = slots.find((s) => s.type === 'range' || s.type === 'value')
      if (other && Number(number) <= Number(other[1]) && (t.type !== 'form' || (scale?.type === 'range' && scale.max === Number(other[1])))) {
        i += other[0].length
        put(raw.slice(from, i))
      } else if (!u && number.includes(',') && Number.isNaN(readNumber(number))) for (const n of number.split(',')) put(n)
      else put(raw.slice(from, i))
      continue
    }
    if (!take(WORD)) i++
    else out.push({ text: raw.slice(from, i), value: { kind: 'word', word: raw.slice(from, i) } })
  }
  return out
}

const named = (t: Tracker, unit: string) => {
  const u = unitOf(unit)
  return (!!t.unit && unitOf(t.unit) === u) || !!t.sizes?.some((s) => unitOf(s.name) === u) || waysOf(t.same).some((s) => unitOf(s.unit) === u) || [t.tag.slice(t.tag.lastIndexOf('.') + 1), t.label, ...(t.words ?? [])].some((w) => unitOf(w) === u)
}
/** How well a value goes with a tracker. 0: not at all. */
function fits({ text, value: v }: Piece, t: Tracker): number {
  if (v.kind === 'length' || v.kind === 'between') {
    const m = /^(\d+)\s*m$/i.exec(text)
    if (m && t.unit && dimensionOf(t.unit) === 'distance') return Number(m[1]) >= 100 ? 5 : 1
    return t.type === 'timer' ? 4 : t.type === 'value' && t.unit && dimensionOf(t.unit) === 'time' ? 4 : 0
  }
  if (v.kind === 'word') {
    if (t.type === 'choice') return t.picks?.some((p) => p.toLowerCase() === v.word.toLowerCase()) ? 5 : 0
    if (t.type === 'range') return valueFor(t, v.word) === undefined ? 0 : 4
    return t.type === 'yesno' && yesNo(v.word) !== undefined ? 3 : 0
  }
  if (v.kind !== 'number' || !v.unit) return 0
  if (named(t, v.unit)) return 5
  if (t.type === 'range') return v.unit === '%' ? 2 : 0
  if (t.type === 'tick') return isMeasure(v.unit) ? 0 : 1
  if (t.type !== 'value') return 0
  if (!t.unit) return isMeasure(v.unit) ? 2 : 0
  return dimensionOf(t.unit) !== undefined && dimensionOf(t.unit) === dimensionOf(v.unit) ? 4 : convert(1, v.unit, t.unit, rulesOf(t)) === null ? 0 : 1
}

/** How a value is written down for good: without what could mean something else one day. */
function settled({ text, value: v }: Piece, t: Tracker, usual?: number): string {
  // What was not exact does not become so.
  if ((v.kind === 'number' || v.kind === 'length') && v.about && (t.type === 'timer' || t.type === 'range')) return text
  if (t.type === 'timer' && v.kind === 'length') return hms(Math.round(likelyLength(text, usual) ?? v.ms), true)
  if (t.type === 'range') {
    const n = worth(v, text, t)
    if (n !== null) return String(Math.round(n * 1000) / 1000)
  }
  if (t.type === 'yesno' && v.kind === 'word') return String(yesNo(v.word))
  if (v.kind === 'number' && !v.unit && t.unit && isMeasure(t.unit)) return `${text}${t.unit}`
  return text
}

/** Finds a place for each value. Undefined if there is nothing to take apart. */
export function split(raw: string, t: Tracker, world: World, taken: string[] = []): Split | undefined {
  const slots = slotsOf(t).filter((x) => !taken.includes(x)).map((tag): Tracker => world.tracker(tag) ?? { id: tag, tag, label: tag, emoji: '•', colour: 'blue', type: 'value' })
  if (!slots.length) return
  const pieces = piecesOf(raw, t, slots)
  if (!pieces.length) return
  const mine = t.type !== 'form' && t.type !== 'text'
  if (pieces.length === 1 && mine) {
    const [p] = pieces
    const v = p.value
    // The usual way: one value, and it is the thing's own.
    if (v.kind === 'number' && !v.unit && !v.times && t.type !== 'timer') return
    if (v.kind === 'clock' || fits(p, t) || (v.kind === 'word' && !slots.some((s) => fits(p, s)))) return
  }
  const placed = new Map<Tracker, string>()
  const left = new Set(pieces)
  const put = (p: Piece, to: Tracker, text = settled(p, to, world.usual?.(to.tag))) => (placed.set(to, text), left.delete(p))
  const free = () => slots.filter((s) => !placed.has(s))
  const own = () => mine && !placed.has(t)
  const all = [...(mine ? [t] : []), ...slots]
  const ways = pieces.flatMap((p) => all.map((to) => ({ p, to, fit: fits(p, to) }))).filter((w) => w.fit).sort((a, b) => b.fit - a.fit)
  for (const { p, to } of ways) if (left.has(p) && !placed.has(to)) put(p, to)

  const plain = (s: Tracker) => ['value', 'range', 'tick'].includes(s.type)
  const unitless = (s: Tracker) => plain(s) && !(s.unit && isMeasure(s.unit))
  for (const p of [...left]) {
    const v = p.value
    if (v.kind !== 'number' || !v.times || v.unit) continue
    const to = free().find(unitless)
    if (!to) continue
    if (own() && t.type !== 'timer' && counts(t)) placed.set(t, String(v.times))
    put(p, to, p.text)
  }
  const bare = [...left].filter((p) => p.value.kind === 'number' && !p.value.unit)
  if (bare.length) {
    const open = free().filter(plain)
    const amount = own() && t.type !== 'timer' && plain(t)
    const places = bare.length === open.length + 1 && amount ? [t, ...open]
      : bare.length === open.length && (bare.length > 1 || !amount || unitless(open[0])) ? open
      : !amount ? open
      : t.type === 'tick' ? [...open.filter(unitless), t] : [t, ...open.filter(unitless)]
    if (bare.length <= places.length) bare.forEach((p, i) => put(p, places[i]))
  }
  // Words go where words are asked for, all together.
  const words = [...left].filter((p) => p.value.kind === 'word')
  const text = free().find((s) => s.type === 'text')
  if (words.length && text) {
    placed.set(text, words.map((p) => p.text).join(' '))
    for (const p of words) left.delete(p)
  }
  // When it was says nothing about how much, so it can stand beside anything.
  for (const p of left) if (p.value.kind === 'clock' && own() && t.type !== 'timer') put(p, t, p.text)
  const mineText = placed.get(t)
  return { ...(mineText === undefined ? {} : { own: mineText }), parts: slots.filter((s) => placed.has(s)).map((s) => ({ tag: s.tag, text: placed.get(s)! })), left: [...left].map((p) => p.text) }
}

export const splitOf = (t: Token, world: World): Split | undefined => {
  const def = t.type === 'tracker' && t.raw !== undefined ? world.tracker(t.name) : undefined
  return def && split(t.raw!, def, world, (t.parts ?? []).map((p) => p.name))
}

/** The same text, with every bracket written so that it can only be read one way. What cannot be placed stays as it is. */
export function spellOut(text: string, world: World): string {
  let out = text
  for (const t of tokens(text).toReversed()) {
    const def = t.type === 'tracker' ? world.tracker(t.name) : undefined
    const inside = insideOf(text, t)
    const deeper = inside && spellOut(inside, world)
    const s = splitOf(t, world)
    let own = t.raw
    let parts = deeper
    if (s?.parts.length && !s.left.length) {
      own = s.own
      parts = [...s.parts.map((p) => token(p.tag, p.text)), deeper].filter(Boolean).join(' ')
    } else if (def && t.raw !== undefined && (def.type === 'range' || def.type === 'timer') && (t.value.kind !== 'number' || t.value.unit === '%' || t.raw.includes('/'))) {
      const n = worth(t.value, t.raw, def)
      if (n !== null) own = settled({ text: t.raw, value: t.value }, def, world.usual?.(t.name))
    }
    if (own !== t.raw || parts !== inside) out = out.slice(0, t.from) + token(t.name, own, parts) + out.slice(t.to)
  }
  return out
}

/**
 * Takes the time of day out of a bracket: `#meds(2 at 8:15)` is two, at a quarter past eight. For what is only counted,
 * `8:15` alone says that too, since a coffee has no length.
 */
export function whenOf(raw: string, t: Pick<Tracker, 'type'>): { minute: number; rest: string } | undefined {
  if (t.type === 'timer') return
  if ((t.type === 'tick' || t.type === 'yesno') && /^\d{1,2}:\d{2}$/.test(raw)) return whenOf(`at ${raw}`, t)
  const m = /^(at\s+\d{1,2}(?::\d{2})?(?:\s*[ap]\.?m\b\.?)?|\d{1,2}(?::\d{2})?\s*[ap]\.?m\b\.?)(?:[\s,]+(.+))?$/i.exec(raw) ?? /^(.+?)[\s,]+(at\s+\d{1,2}(?::\d{2})?(?:\s*[ap]\.?m\b\.?)?|\d{1,2}(?::\d{2})?\s*[ap]\.?m\b\.?)$/i.exec(raw)
  for (const [clock, rest] of m ? [[m[1], m[2]], [m[2], m[1]]] : []) {
    const v = readValue(clock)
    if (v.kind === 'clock') return { minute: v.minute, rest: rest ?? '' }
  }
}
/** When something that was at a time of day last was, seen from `now`. A few minutes ahead is a clock that is off. */
export function lastAt(minute: number, now: number, midnight: (ms: number) => number): number {
  const today = midnight(now) + minute * MIN
  return today <= now + 5 * MIN ? today : midnight(midnight(now) - 12 * 60 * MIN) + minute * MIN
}
