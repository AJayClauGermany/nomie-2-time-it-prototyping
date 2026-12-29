import { trust } from './about'
import type { Index } from './index'
import type { Nudge } from './types'
import { addDays, minuteOf, MIN, mod, medianMinute, turnMinutes } from './time'
import { median, shift } from './stats'

/**
 * Nudges are offers. One shows up at its moment, can be taken or waved away, and never counts days in a row or
 * days missed. What it reports is whether the thing it was meant to move has moved.
 */
export function isDue(nudge: Nudge, ix: Index): boolean {
  if (nudge.off || ix.quietAt(ix.now, nudge.tag)) return false
  const now = ix.now
  const today = ix.today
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
  const start = ix.dayOf(nudge.since)
  const log = Object.values(nudge.log)
  const base = { taken: log.filter((l) => l === 'did').length, offered: log.length }
  const none = { by: 0, low: 0, high: 0, before: 0, after: 0, says: 'too soon' as const, ...base }
  if (!nudge.watch) return none
  const { tag, measure } = nudge.watch
  let days: [string, number][]
  let give: ReadonlyMap<string, number> = new Map()
  if (measure === 'total') {
    const each = ix.isTime(tag) ? MIN : 1
    days = [...ix.typical(tag)].map(([d, v]) => [d, v / each])
    give = new Map([...ix.giveOf(tag)].map(([d, by]) => [d, by / each]))
  }
  else {
    const all = ix.clockTimes(tag, measure)
    const mid = medianMinute([...all.values()])
    days = [...all].filter(([d]) => !ix.away.has(d)).map(([d, m]) => [d, turnMinutes(mid, m)])
    if (measure === 'start') give = ix.startsGive(tag)
  }
  const worth = trust(new Map(days), give)
  const of = (l: [string, number][]) => l.map(([d]) => worth?.get(d) ?? 1)
  const today = ix.today
  const [then, since] = [days.filter(([d]) => d <= start && d > addDays(start, -28)), days.filter(([d]) => d > start && d <= today)]
  const [before, after] = [then, since].map((l) => l.map(([, v]) => v))
  const counts = { ...base, before: before.length, after: after.length }
  if (before.length < 7 || after.length < 7) return { ...none, by: after.length && before.length ? median(after) - median(before) : 0, ...counts }
  const s = shift(before, after, worth && [of(then), of(since)])
  return { ...s, ...counts, says: s.low > 0 || s.high < 0 ? 'moved' : 'no change yet' }
}
