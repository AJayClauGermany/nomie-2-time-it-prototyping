import { valueFor } from './stops'
import type { Value } from './text'
import { wayOf } from './adding'
import { DAY, HOUR, MIN } from './time'
import type { Tracker } from './types'
import { convert, densityOf, dimensionOf, isMeasure, unitOf, type Rules } from './units'

export const rulesOf = (t: Pick<Tracker, 'tag' | 'density' | 'sizes' | 'same'>): Rules => ({ density: t.density ?? densityOf(t.tag), sizes: t.sizes, same: t.same })
/** The same tracker with what stood on its packet at a moment. */
export function asOf<T extends Pick<Tracker, 'same' | 'sameWas'>>(t: T, at: number): T {
  const was = t.sameWas?.find((w) => at < w.until)
  return was ? { ...t, same: was.same } : t
}
/** What a number alone is a number of: its unit, or what its packet counts first, such as servings. */
export const unitFor = (t: Pick<Tracker, 'unit' | 'same'>): string | undefined => t.unit ?? t.same?.find((s) => !s.tag && s.unit && !isMeasure(s.unit))?.unit

const YES = /^(y|yes|yep|yeah|true|did|done|✓|✔|✅)$/i
const NO = /^(n|no|nope|false|not|didn['’]?t|skip|skipped|missed|✗|✘|❌)$/i
const NONE = /^(no|none|nothing|zero)$/i
export const yesNo = (word: string): 1 | 0 | undefined => (YES.test(word) ? 1 : NO.test(word) ? 0 : undefined)

const LONG: Record<string, number> = { ms: 1, d: DAY, day: DAY, week: 7 * DAY, s: 1000, min: MIN, h: HOUR }
/** What a value comes to as a length of time. A number alone is minutes, as in the control that asks for it. */
export function lengthOf(v: Value): number | null {
  if (v.kind === 'length') return v.ms
  if (v.kind === 'between') return ((v.to - v.from + 1440) % 1440 || 1440) * MIN
  if (v.kind !== 'number') return null
  const each = v.unit ? LONG[unitOf(v.unit)] : MIN
  return each === undefined ? null : v.n * each
}

/** Whether one of it is something, as one coffee is. One millilitre, one euro or one out of five is not what anybody means. */
export const counts = (t: Pick<Tracker, 'tag' | 'type' | 'unit' | 'math'>) => t.type !== 'range' && !(t.type === 'value' && (wayOf(t) !== 'sum' || (!!t.unit && (isMeasure(t.unit) || /^[$€£¥%]$/.test(t.unit)))))

/**
 * What a written value comes to in the unit of its tracker. Null when nobody can tell: from kilograms to minutes there
 * is no way, and `#water` says that there was some, but not how much. A sum with a guess in it would be wrong, so it is
 * left out, and the note says so.
 */
export function worth(v: Value, raw: string | undefined, t: Tracker | undefined, at = Infinity): number | null {
  // As Nomie counts: whatever is not a number is one.
  if (!t) return v.kind === 'number' ? v.n : v.kind === 'length' ? v.ms : 1
  const { unit, type } = t
  if (type === 'timer') return lengthOf(v)
  const happened = type === 'value' || type === 'range' || type === undefined ? null : 1
  if (v.kind === 'none') return counts(t) ? 1 : null
  if (v.kind === 'word') return type === 'yesno' ? (yesNo(v.word) ?? null) : type === 'range' ? (valueFor(t, v.word) ?? null) : NONE.test(v.word) && (type === 'tick' || type === 'value') ? 0 : happened
  if (v.kind === 'clock') return happened
  if (v.kind === 'between' || v.kind === 'length') {
    if (type === 'range') return null
    const ms = lengthOf(v)!
    if (!unit) return type === 'value' && v.kind === 'length' ? ms : happened
    // "500m" is read as minutes, except by something that is measured in kilometres.
    const metres = v.kind === 'length' && /^(?:[^\p{L}:]|to)*m$/iu.test(raw ?? '')
    if (metres && dimensionOf(unit) === 'distance') return convert(ms / MIN, 'm', unit)
    return convert(ms / MIN, 'min', unit) ?? happened
  }
  // A card was filled in once, whatever stands in it.
  if (type === 'form') return 1
  if (type === 'range') {
    const min = t.min ?? 1
    const max = t.max ?? 10
    // "4/5" and "80%" say how far up the scale it is. The scale may be another one by now.
    const of = /^\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+)\s*$/.exec(raw ?? '')
    if (of && Number(of[2])) return Number(of[2]) === max ? Number(of[1]) : (Number(of[1]) / Number(of[2])) * max
    if (v.unit === '%' && unit !== '%') return min + (v.n / 100) * (max - min)
  }
  // Before the unit was changed, numbers without one meant the old one.
  const from = v.unit ?? t.was?.find((w) => at < w.until)?.unit
  if (!from) return v.n
  const each = unit ? undefined : unitFor(t)
  const many = each ? convert(v.n, from, each, rulesOf(t)) : null
  if (many !== null) return many
  // "One coffee of 250 ml" is one coffee, not 250.
  if (!unit) return type === 'tick' && isMeasure(from) ? 1 : v.n
  const n = convert(v.n, from, unit, rulesOf(t)) ?? (dimensionOf(unit) === 'time' && LONG[unitOf(from)] ? convert(lengthOf(v)! / MIN, 'min', unit) : null)
  // Ten “reps” of something counted in “times” are ten. Two “scoops” of something in grams could be anything.
  return n ?? (isMeasure(from) || isMeasure(unit) ? null : v.n)
}

/** How far off "about 300" may be, as a share of it, when nobody said. Only used to add up. It is shown as "about". */
export const ROUGHLY = 0.2
/** By how much either way what is written may be off, in the unit of its tracker. Undefined for what is exact. */
export function giveOf(v: Value, raw: string | undefined, t: Tracker | undefined, at = Infinity): number | undefined {
  if ((v.kind !== 'number' && v.kind !== 'length') || !v.about) return
  const size = v.kind === 'number' ? v.n : v.ms
  const by = v.by ?? Math.abs(size) * ROUGHLY
  const [n, top] = [worth(v, raw, t, at), worth(v.kind === 'number' ? { ...v, n: size + by } : { ...v, ms: size + by }, raw, t, at)]
  return n === null || top === null ? undefined : Number(Math.abs(top - n).toPrecision(12)) || undefined
}
