import { t } from '../lang/lang'
import type { Index } from './index'
import { addMonths, monthEnd, monthOf, weekOf } from './periods'
import { holds } from './positivity'
import { over, sourceOf } from './source'
import { addDays, clock, human, medianMinute, MIN, turnMinutes } from './time'
import type { Compare, Goal } from './types'

/**
 * Whether goals were reached is never written down. It is worked out from what was logged, so it is right for the time
 * before the goal as well, and after something was corrected.
 */
export type State = 'yes' | 'no' | /** It is not over, and both are possible. */ 'open' | /** Nobody knows. */ 'none'
export interface Period {
  from: string
  to: string
  value?: number
  state: State
  /** In something that is kept apart, such as being ill. It neither counts nor ends a row. */
  apart?: true
}
export const isClock = (g: Pick<Goal, 'what'>) => g.what === 'start' || g.what === 'end'
export const isUpper = (is: Compare) => is === 'lt' || is === 'lte'

/** The day, week or month that `day` is in. */
export function periodOf(per: Goal['per'], day: string, start = 1): [string, string] {
  if (per === 'day') return [day, day]
  if (per === 'month') return [monthOf(day), monthEnd(day)]
  const from = weekOf(day, start)
  return [from, addDays(from, 6)]
}
const before = (per: Goal['per'], from: string) => (per === 'month' ? addMonths(from, -1) : addDays(from, per === 'week' ? -7 : -1))

/** The number a goal is about, for some days. Nothing if nothing is known. */
export function valueOf(ix: Index, g: Goal, from: string, to: string): number | undefined {
  if (g.what === 'total') return over(sourceOf(ix, g.of), from, to)
  if (isClock(g)) {
    const all: number[] = []
    for (const [d, m] of ix.clockTimes(g.of, g.what as 'start' | 'end')) if (d >= from && d <= to) all.push(m)
    return all.length ? medianMinute(all) : undefined
  }
  const s = sourceOf(ix, g.of)
  let known = false
  for (const d of ix.days) if (d >= from && d <= to) known = true
  if (!known) return
  // Of what goes on, every day is one. Of the rest, each that was logged.
  if (/^[+=]/.test(g.of)) return over(s, from, to) ?? 0
  const list = g.of[0] === '@' ? (ix.people.get(g.of.slice(1)) ?? []) : ix.of(g.of)
  // A no is not one of them.
  const yes = ix.def(g.of)?.type === 'yesno'
  return list.filter((x) => x.day >= from && x.day <= to && (!x.span || x.span.end !== undefined) && (!yes || x.value)).length
}

/** Around midnight, 23:50 is before 00:10. */
export const reached = (g: Goal, value: number) => (isClock(g) ? holds(g.is, turnMinutes(g.target, value), 0) : holds(g.is, g.what === 'total' ? Math.round(value * 1e6) / 1e6 : value, g.target))

/** What only ever grows cannot go back below a limit, and stays above what it was to reach. */
const grows = (ix: Index, g: Goal) => g.what === 'times' || (g.what === 'total' && ['sum', 'rise', 'max'].includes(sourceOf(ix, g.of).way))

export function periodAt(ix: Index, g: Goal, day: string, start = 1): Period {
  const [from, to] = periodOf(g.per, day, start)
  const value = valueOf(ix, g, from, to)
  const apart = g.of[0] !== '+' && ix.away.size > 0 && daysIn(from, to).every((d) => ix.away.has(d)) ? { apart: true as const } : {}
  const over = to < ix.today
  let state: State
  if (value === undefined) state = over ? 'none' : 'open'
  else {
    const ok = reached(g, value)
    if (over) state = ok ? 'yes' : 'no'
    // "At most three" is only true once the day is over, and "at least three" as soon as there are three.
    else if (isClock(g) && g.per === 'day') state = ok ? 'yes' : 'no'
    else if (!grows(ix, g)) state = ok ? 'yes' : 'open'
    else if (isUpper(g.is)) state = ok ? 'open' : 'no'
    else state = g.is === 'eq' ? (value > g.target ? 'no' : 'open') : ok ? 'yes' : 'open'
  }
  return { from, to, ...(value === undefined ? {} : { value }), state, ...apart }
}
function daysIn(from: string, to: string) {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}

/** The last ones, the oldest first. None from before there was anything. */
export function periods(ix: Index, g: Goal, n: number, start = 1): Period[] {
  const first = ix.days[0]
  const out: Period[] = []
  if (!first) return [periodAt(ix, g, ix.today, start)]
  let day = ix.today
  while (out.length < n) {
    const p = periodAt(ix, g, day, start)
    if (p.to < first) break
    out.unshift(p)
    day = before(g.per, p.from)
  }
  return out
}

/** How far along it is, from 0 to 1. A time of day is either reached or not. */
export const progress = (g: Goal, p: Period) => (p.value === undefined || isClock(g) ? 0 : g.target ? Math.max(0, Math.min(1, p.value / g.target)) : p.value ? 1 : 0)

/** A row: this one and every one before it. What is still open does not end it, nor what is kept apart. */
export function row(list: Period[]): { now: number; best: number } {
  let [now, best] = [0, 0]
  for (const p of list) {
    if (p.apart || p.state === 'open') continue
    now = p.state === 'yes' ? now + 1 : 0
    best = Math.max(best, now)
  }
  return { now, best }
}

export const PER: Record<Goal['per'], string> = { day: t('day'), week: t('week'), month: t('month') }
export const PERS: Record<Goal['per'], string> = { day: t('days'), week: t('weeks'), month: t('months') }
const COMPARED: Record<Compare, string> = { lt: 'less than', lte: 'at most', eq: t('exactly'), gte: 'at least', gt: 'more than' }
const WHEN: Record<Compare, string> = { lt: 'before', lte: 'by', eq: 'at', gte: 'from', gt: 'after' }
export const word = (g: Pick<Goal, 'is' | 'what'>, is = g.is) => (isClock(g) ? WHEN : COMPARED)[is]
export const amountOf = (ix: Index, g: Goal, n: number, hour12 = false) => (isClock(g) ? clock(Math.round(n), hour12) : g.what === 'times' ? (g.of[0] === '+' ? `${n} ${n === 1 ? 'day' : 'days'}` : `${n}×`) : sourceOf(ix, g.of).time && n < MIN ? human(0) : sourceOf(ix, g.of).show(n))
/** "at least 7 h a day", "starts before 23:00". */
export function say(ix: Index, g: Goal, hour12 = false): string {
  const how = `${word(g)} ${amountOf(ix, g, g.target, hour12)}`
  if (isClock(g)) return `${g.what === 'start' ? 'starts' : 'ends'} ${how}${g.per === 'day' ? '' : `, in the middle of a ${PER[g.per]}`}`
  return t('{0} a {1}', how, PER[g.per])
}
