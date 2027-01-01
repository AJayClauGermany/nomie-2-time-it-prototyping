import { locale } from '../lang/lang'
import type { Index } from './index'
import { sourceOf } from './source'
import { addDays, daysBetween, HOUR } from './time'

/**
 * Days in a row, and awards for them. All of it follows from what was logged, and nothing is kept, so it is the same on
 * every device and after an import. Days in something that is kept apart, such as being ill, do not end a row.
 */
export interface Streak {
  now: number
  best: number
  /** When the longest one ended. */
  until?: string
  /** Today has it already. If not, there is still time. */
  today: boolean
  /** Kept going by days that do not count. */
  held: number
}
export function streakOf(days: Iterable<string>, today: string, away: ReadonlySet<string> = new Set()): Streak {
  const has = new Set(days)
  const list = [...has].filter((d) => d <= today).sort()
  let [run, best, until, last] = [0, 0, undefined as string | undefined, '']
  /** Whether nothing but days that do not count are between two. */
  const joined = (a: string, b: string) => {
    for (let d = addDays(a, 1); d < b; d = addDays(d, 1)) if (!away.has(d)) return false
    return true
  }
  for (const d of list) {
    run = last && joined(last, d) ? run + 1 : 1
    if (run > best) [best, until] = [run, d]
    last = d
  }
  const on = !!last && joined(last, today)
  let held = 0
  if (on) for (let [d, n] = [last, run]; n > 0; d = addDays(d, -1)) has.has(d) ? n-- : held++
  return { now: on ? run : 0, best, ...(until ? { until } : {}), today: has.has(today), held }
}

/** The days something was there. A 0 is a day without it, except for what is rated. */
export function daysWith(ix: Index, of: string): string[] {
  const s = sourceOf(ix, of)
  const adds = s.way === 'sum' || s.way === 'rise'
  return [...s.days].flatMap(([d, v]) => (!adds || v > 0 ? [d] : []))
}

export interface Award {
  id: string
  emoji: string
  name: string
  about: string
  /** The day it was earned. Without it, it is still to come. */
  day?: string
  /** How far along, in its own unit. */
  have: number
  need: number
}
const ROWS: [number, string][] = [[1, '🌱'], [2, '✌️'], [7, '🖐️'], [14, '🌿'], [30, '🌳'], [90, '🏔️'], [365, '🌍']]

/** What Nomie gave awards for, and some for time, which it did not know. */
export function awards(ix: Index): Award[] {
  const out: Award[] = []
  const { days, today, away } = ix
  const first = days[0]
  // The day each length was first reached.
  const at = new Map<number, string>()
  let [run, last, most] = [0, '', 0]
  for (const d of days) {
    if (d > today) break
    let on = !!last
    for (let x = last && addDays(last, 1); on && x < d; x = addDays(x, 1)) on = away.has(x)
    run = on ? run + 1 : 1
    last = d
    most = Math.max(most, run)
    if (!at.has(run)) at.set(run, d)
  }
  for (const [n, emoji] of ROWS) out.push({ id: `row-${n}`, emoji, name: n === 1 ? 'The first day' : `${n} days in a row`, about: 'With something noted on each of them', day: at.get(n), have: Math.min(n, most), need: n })
  const long = first ? daysBetween(first, today) : 0
  const years = Math.max(1, Math.floor(long / 365.25) + 1)
  for (let y = 1; y <= years; y++) {
    const need = Math.ceil(y * 365.25)
    out.push({ id: `years-${y}`, emoji: y % 10 ? '🎂' : '🏛️', name: y === 1 ? 'A year' : y === 10 ? 'A decade' : `${y} years`, about: 'Since your first note', day: first && long >= need ? addDays(first, need) : undefined, have: Math.min(need, long), need })
  }
  // Until the next one that is not reached.
  const steps = (id: string, emoji: string, list: readonly number[], name: (n: number) => string, about: string, each: Iterable<[day: string, n: number]>) => {
    let all = 0
    const days = new Map<number, string>()
    for (const [day, n] of each) {
      all += n
      for (const s of list) if (all >= s && !days.has(s)) days.set(s, day)
    }
    for (const s of list) {
      out.push({ id: `${id}-${s}`, emoji, name: name(s), about, day: days.get(s), have: Math.min(s, Math.floor(all)), need: s })
      if (all < s) break
    }
  }
  const made = [...ix.trackers.values()].filter((t) => !['sleep', 'rested'].includes(t.tag))
  const began = made.flatMap((t) => ix.of(t.tag)[0]?.day ?? []).sort()
  steps('trackers', '🎨', [1, 10, 25], (n) => (n === 1 ? 'The creator' : `${n} things`), 'Tracked by your own choice', began.map((d) => [d, 1]))
  steps('notes', '✍️', [100, 1000, 10_000], (n) => `${n.toLocaleString(locale())} notes`, 'Every one of them counts', ix.notes.map((n) => [ix.dayOf(n.at, n.off), 1]))
  steps('words', '📖', [1000, 10_000, 100_000], (n) => `${n.toLocaleString(locale())} words`, 'Written around what you track', ix.notes.map((n) => [ix.dayOf(n.at, n.off), n.text.replace(/[#@+][^\s(]+(\([^)]*\))?/g, '').split(/\s+/).filter((w) => /\p{L}/u.test(w)).length]))
  // By when they ended, or a long one that began earlier would count too soon.
  const spans = ix.spans.filter((s) => s.end !== undefined && s.tag !== 'sleep').sort((a, b) => a.end! - b.end!)
  steps('hours', '⏱️', [10, 100, 1000, 10_000], (n) => `${n.toLocaleString(locale())} hours`, 'Timed, not counting sleep', spans.map((s) => [ix.dayOf(s.end!, s.endOff ?? s.off), (s.end! - s.start) / HOUR]))
  const nights = [...ix.daily('sleep').keys()].sort()
  steps('nights', '🌙', [10, 100, 1000], (n) => `${n.toLocaleString(locale())} nights`, 'Recorded', nights.map((d) => [d, 1]))
  return out
}
