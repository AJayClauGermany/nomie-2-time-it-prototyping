import { locale } from '../lang/lang'
import { addDays, clock, dayOf, HOUR, human, medianMinute, minuteOf, MIN, turnMinutes, weekday } from '../core/time'
import { weekdays } from '../core/periods'
import type { Index } from '../core/index'
import { median } from '../core/stats'

const fmt = new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
export const dayName = (day: string) => fmt.format(new Date(`${day}T12:00:00Z`))
export const dayTick = (day: string) => String(Number(day.slice(8)))
export const weekdayName = (n: number) => new Intl.DateTimeFormat(locale(), { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 8, 1 + n)))

/** A path for a bar whose far end is rounded and whose foot stands flat on the axis. */
export function barPath(cx: number, w: number, from: number, to: number): string {
  const r = Math.min(4, w / 2, Math.abs(to - from))
  const s = Math.sign(from - to) || 1
  const [l, e] = [cx - w / 2, cx + w / 2]
  return `M${l} ${from}V${to + s * r}Q${l} ${to} ${l + r} ${to}H${e - r}Q${e} ${to} ${e} ${to + s * r}V${from}Z`
}

/** Every stretch of a timer on the last days, as minutes around the time it usually starts. */
export function nights(ix: Index, tag: string, days: number) {
  const list = ix.recentDays(days)
  const starts = ix.finished(tag).map((s) => minuteOf(s.start, s.off))
  const mid = starts.length ? medianMinute(starts) : 0
  const spans = ix.finished(tag).flatMap((s) => {
    const i = list.indexOf(ix.dayOf(s.end!, s.endOff ?? s.off))
    if (i < 0) return []
    const from = turnMinutes(mid, minuteOf(s.start, s.off))
    return [{ i, from, to: from + (s.end! - s.start) / MIN, span: s }]
  })
  return { list, mid, spans }
}

/** How often a timer ran at each hour of each weekday, as a share of those weekdays. */
export function hours(ix: Index, tag: string, weeks = 8): number[][] {
  const grid = Array.from({ length: 7 }, () => new Array<number>(24).fill(0))
  const seen = new Set<string>()
  const from = addDays(dayOf(ix.now, undefined, 0), -weeks * 7)
  let first = ''
  for (const s of ix.finished(tag)) {
    for (let t = Math.floor(s.start / HOUR) * HOUR; t < s.end!; t += HOUR) {
      const day = dayOf(t, s.off, 0)
      if (day < from) continue
      first ||= day
      const h = Math.floor(minuteOf(t, s.off) / 60)
      const key = `${day}${h}`
      if (seen.has(key)) continue
      seen.add(key)
      grid[weekday(day)][h]++
    }
  }
  const span = first ? Math.max(1, Math.ceil((Date.parse(dayOf(ix.now, undefined, 0)) - Date.parse(first)) / (7 * 24 * HOUR))) : 1
  return grid.map((r) => r.map((n) => Math.min(1, n / span)))
}

export const byWeekday = (ix: Index, tag: string, start = 1) =>
  weekdays(start).map((d) => {
    const v = [...ix.typical(tag)].slice(-84).filter(([x]) => weekday(x) === d).map(([, y]) => y)
    return { d, n: v.length, v: v.length ? median(v) : 0 }
  })

export const time = (ms: number) => human(ms)
export const at = (mid: number, by: number, hour12: boolean) => clock(mid + by, hour12)
