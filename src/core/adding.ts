import { addDays, daysBetween } from './time'
import type { Tracker } from './types'
import { unitOf } from './units'

/**
 * How several values become one for a day.
 *
 * - `sum`: they add up, like glasses of water. A day without any is a day with 0
 * - `mean`: they are averaged, like moods
 * - `last`: the last one counts, like body weight or what is in the bank
 * - `max`, `min`: the highest or the lowest, like a lift or a resting pulse
 * - `rise`: what is read off a meter. What counts is how far it went up since the time before
 *
 * Except for the first, a day without any has no value, instead of 0.
 */
export type Way = NonNullable<Tracker['math']>

const LAST = /^(?:(?:body_?)?weight|(?:body_?)?fat|waist|height|(?:.+_)?balance|savings|debt|net_worth)$/
const RISE = /^(?:odometer|page|(?:.+_)?meter(?:_reading)?)$/
const MEAN = /^(?:temp|temperature|fever|pulse|heart_?rate|(?:resting|blood)_.+|spo2)$/
const MEAN_UNITS = new Set(['°c', '°f', 'bpm', 'mmhg', '%'])

/** What someone chose, or what a thing of that name or unit usually is. */
export function wayOf(t: Pick<Tracker, 'tag' | 'type' | 'math' | 'unit'>): Way {
  if (t.math) return t.math
  if (t.type === 'range' || t.type === 'yesno') return 'mean'
  if (t.type !== 'value') return 'sum'
  // `meter.gas` is a meter.
  for (const part of t.tag.split('.').toReversed()) {
    if (LAST.test(part)) return 'last'
    if (RISE.test(part)) return 'rise'
    if (MEAN.test(part)) return 'mean'
  }
  return t.unit && MEAN_UNITS.has(unitOf(t.unit).toLowerCase()) ? 'mean' : 'sum'
}

/** From one reading to the next. One that is lower than before was set back to 0 in between, as step counters are at night. */
export const risen = (before: number, now: number) => (now >= before ? now - before : now)

/** One number a day from readings in order. What a meter did on days nobody looked at it is shared out evenly, and `spread` says which those are. */
export function rises(readings: { day: string; value: number }[]): { days: Map<string, number>; spread: Set<string> } {
  const days = new Map<string, number>()
  const spread = new Set<string>()
  for (const [i, r] of readings.entries()) {
    if (!i) continue
    const by = risen(readings[i - 1].value, r.value)
    const n = daysBetween(readings[i - 1].day, r.day)
    for (let k = 0, d = r.day; k < Math.max(1, n); k++, d = addDays(d, -1)) {
      days.set(d, (days.get(d) ?? 0) + by / Math.max(1, n))
      if (n > 1) spread.add(d)
    }
  }
  return { days, spread }
}

/** Several of one day, in the order they were written. */
export function oneOf(way: Exclude<Way, 'rise'>, values: number[]): number {
  if (way === 'last') return values.at(-1)!
  if (way === 'max') return Math.max(...values)
  if (way === 'min') return Math.min(...values)
  const all = values.reduce((a, b) => a + b, 0)
  return way === 'mean' ? all / values.length : all
}
