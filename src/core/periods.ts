import { addDays, dayRange, mod, pad, weekday } from './time'
import type { Range } from './types'

/** Weeks, months and years, as calendars have them. `start`: the first day of a week, where 0 is Sunday. */
export const weekOf = (day: string, start = 1) => addDays(day, -mod(weekday(day) - start, 7))
export const monthOf = (day: string) => `${day.slice(0, 7)}-01`
export const weekdays = (start = 1) => Array.from({ length: 7 }, (_, i) => (i + start) % 7)
/** The same day so many months on, or the last one of a shorter month. */
export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const all = y * 12 + m - 1 + n
  const [year, month] = [Math.floor(all / 12), mod(all, 12) + 1]
  return `${String(year).padStart(4, '0')}-${pad(month)}-${pad(Math.min(d, new Date(Date.UTC(year, month, 0)).getUTCDate()))}`
}
export const monthEnd = (day: string) => addDays(addMonths(monthOf(day), 1), -1)

export const RANGES: [Range, string][] = [
  ['today', 'Today'], ['yesterday', 'Yesterday'], ['this-week', 'This week'], ['last-week', 'Last week'], ['last-7', 'Last 7 days'], ['last-30', 'Last 30 days'], ['last-90', 'Last 90 days'],
  ['this-month', 'This month'], ['last-month', 'Last month'], ['this-year', 'This year'], ['last-365', 'Last 365 days'],
]
/** The first and the last day. Nothing after today, which has no days yet. */
export function rangeOf(range: Range, today: string, start = 1): [string, string] {
  if (range === 'today') return [today, today]
  if (range === 'yesterday') return [addDays(today, -1), addDays(today, -1)]
  if (range === 'this-week') return [weekOf(today, start), today]
  if (range === 'last-week') return [addDays(weekOf(today, start), -7), addDays(weekOf(today, start), -1)]
  if (range === 'this-month') return [monthOf(today), today]
  if (range === 'last-month') return [addMonths(monthOf(today), -1), addDays(monthOf(today), -1)]
  if (range === 'this-year') return [`${today.slice(0, 4)}-01-01`, today]
  return [addDays(today, 1 - Number(range.slice(5))), today]
}

/** How much is seen at once, and what one bar of it is. */
export const LOOKS = [
  { id: 'day', name: 'Day', by: 'hour' }, { id: 'week', name: 'Week', by: 'day' }, { id: 'month', name: 'Month', by: 'day' },
  { id: 'quarter', name: '3 months', by: 'week' }, { id: 'half', name: '6 months', by: 'week' }, { id: 'year', name: 'Year', by: 'month' },
] as const
export type Look = (typeof LOOKS)[number]['id']
export interface Bucket {
  from: string
  to: string
}
const MONTHS: Partial<Record<Look, number>> = { month: 1, quarter: 3, half: 6, year: 12 }
/** What is seen: `back` 0 has today in it, 1 is the one before. */
export function windowOf(look: Look, today: string, back = 0, start = 1): { from: string; to: string; buckets: Bucket[] } {
  if (look === 'day') {
    const day = addDays(today, -back)
    return { from: day, to: day, buckets: [{ from: day, to: day }] }
  }
  if (look === 'week') {
    const from = addDays(weekOf(today, start), -7 * back)
    return { from, to: addDays(from, 6), buckets: dayRange(from, addDays(from, 6)).map((d) => ({ from: d, to: d })) }
  }
  const n = MONTHS[look]!
  // Several months end with this one. A year is one of the calendar.
  const from = look === 'year' ? addMonths(`${today.slice(0, 4)}-01-01`, -12 * back) : addMonths(monthOf(today), -n * back - (n - 1))
  const to = addDays(addMonths(from, n), -1)
  if (look === 'month') return { from, to, buckets: dayRange(from, to).map((d) => ({ from: d, to: d })) }
  if (look === 'year') return { from, to, buckets: Array.from({ length: 12 }, (_, i) => ({ from: addMonths(from, i), to: monthEnd(addMonths(from, i)) })) }
  const buckets: Bucket[] = []
  for (let d = weekOf(from, start); d <= to; d = addDays(d, 7)) buckets.push({ from: d, to: addDays(d, 6) })
  return { from: buckets[0].from, to: buckets.at(-1)!.to, buckets }
}

/** The weeks of a month, whole ones, for a calendar. */
export function monthGrid(month: string, start = 1): string[][] {
  const out: string[][] = []
  for (let d = weekOf(monthOf(month), start); d <= monthEnd(month); d = addDays(d, 7)) out.push(dayRange(d, addDays(d, 6)))
  return out
}
