import type { Index } from './index'
import type { Nudge } from './types'
import { addDays, dayOf, minuteOf, MIN, mod, medianMinute, turnMinutes } from './time'
import { median, shift } from './stats'

/**
 * Nudges are offers. One shows up at its moment, can be taken or waved away, and never counts days in a row or
 * days missed. What it reports is whether the thing it was meant to move has moved.
 */
export function isDue(nudge: Nudge, ix: Index): boolean {
  if (nudge.off) return false
  const now = ix.now
  const today = dayOf(now, undefined, ix.dayStart)
  if (nudge.log[today]) return false
  const w = nudge.when
  if (w.kind === 'clock') {
    const since = mod(minuteOf(now) - w.minute, 1440)
    return since < 90
  }
  const spans = ix.spans.filter((s) => s.tag === w.tag)
  if (w.kind === 'after') return spans.some((s) => s.end !== undefined && now - s.end >= 0 && now - s.end < (w.minutes ?? 60) * MIN)
  // Before something that usually starts at a certain time.
  const starts = [...ix.clockTimes(w.tag, 'start').values()].slice(-14)
  if (starts.length < 3 || spans.some((s) => s.end === undefined)) return false
  const until = turnMinutes(minuteOf(now), medianMinute(starts))
  return until > 0 && until <= (w.minutes ?? 45)
}

export interface Effect {
  /** In minutes. */
  by: number
  low: number
  high: number
  before: number
  after: number
  taken: number
  offered: number
  /** What can honestly be said so far. */
  says: 'too soon' | 'moved' | 'no change yet'
}

export function effect(nudge: Nudge, ix: Index): Effect {
  const start = dayOf(nudge.since, undefined, ix.dayStart)
  const log = Object.values(nudge.log)
  const base = { taken: log.filter((l) => l === 'did').length, offered: log.length }
  const none = { by: 0, low: 0, high: 0, before: 0, after: 0, says: 'too soon' as const, ...base }
  if (!nudge.watch) return none
  const { tag, measure } = nudge.watch
  let days: [string, number][]
  if (measure === 'total') days = [...ix.daily(tag)].map(([d, v]) => [d, ix.isTime(tag) ? v / MIN : v])
  else {
    const all = ix.clockTimes(tag, measure)
    const mid = medianMinute([...all.values()])
    days = [...all].map(([d, m]) => [d, turnMinutes(mid, m)])
  }
  const today = dayOf(ix.now, undefined, ix.dayStart)
  const before = days.filter(([d]) => d <= start && d > addDays(start, -28)).map(([, v]) => v)
  const after = days.filter(([d]) => d > start && d <= today).map(([, v]) => v)
  const counts = { ...base, before: before.length, after: after.length }
  if (before.length < 7 || after.length < 7) return { ...none, by: after.length && before.length ? median(after) - median(before) : 0, ...counts }
  const s = shift(before, after)
  return { ...s, ...counts, says: s.low > 0 || s.high < 0 ? 'moved' : 'no change yet' }
}
