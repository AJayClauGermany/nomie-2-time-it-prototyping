import { low } from '../lang/lang'
import { loosely, reach, together, trust } from './about'
import type { Index } from './index'
import type { Nudge, Tracker } from './types'
import { addDays, clock, human, MIN, HOUR, medianMinute, minuteOf, mod, turnMinutes, weekday } from './time'
import { life } from './span'
import { leafOf, related } from './tree'
import { amount } from './units'
import { runs } from './contexts'
import { among, differing, LIMIT, staysOf, type Differs, type Kind, type One } from './among'
import { adjust, mean, median, quantile, relation, shift, sum } from './stats'

/**
 * Sentences about someone's own data. Rules they follow:
 * - say what was seen and on how many days, never what caused it
 * - stay silent rather than guess: pairs are corrected for how many were tried
 * - offer something small to try, not a target to miss
 * - trust days with estimates less. That only decides whether something is said, and how surely. The numbers in the
 *   sentence are those of all days alike: a meal out is guessed more often than one from a packet, and is a bigger one,
 *   so an average in which it counted less would be too low
 */
export interface Insight {
  id: string
  /** The sentence. */
  text: string
  /** How it was reached, in one line. */
  basis: string
  sure: 'early' | 'likely' | 'clear'
  tags: string[]
  chart?: 'nights' | 'length' | 'pair' | 'weekday' | 'laps' | 'hours' | 'around' | 'during' | 'among'
  /** What went on, for sentences about a context. */
  context?: string
  /** For pairs: B is taken this many days after A. */
  lag?: number
  offer?: Omit<Nudge, 'id' | 'since' | 'log'>
}

export interface Ahead {
  text: string
  have: number
  need: number
}

export type Series = {
  id: string
  tag: string
  name: string
  days: Map<string, number>
  /** What days with something not exact in them are worth, see `trust`. The others are worth 1. */
  worth?: ReadonlyMap<string, number>
  show: (n: number) => string
  time?: boolean
  /** For times of day: the clock time that 0 stands for. */
  mid?: number
}

const isTimerWithSpans = (ix: Index, tag: string) => ix.of(tag).some((s) => s.span)

export function show(ix: Index, tag: string, value: number): string {
  if (ix.isTime(tag)) return human(value)
  const t = ix.def(tag)
  // 102.5 was measured like that. 295.735 came out of a conversion, and nobody poured it that exactly.
  const n = Math.abs(value) >= 100 && Math.abs(value * 10 - Math.round(value * 10)) > 1e-6 ? Math.round(value) : Math.round(value * 10) / 10
  if (t?.type === 'yesno') return `${Math.round(value * 100)}%`
  return amount(n, ix.unit(tag))
}
/** The same for a day's total, and if it may be off, from where to where. */
export function showDay(ix: Index, tag: string, day: string): string | undefined {
  const [n, by] = [ix.daily(tag).get(day), ix.giveOf(tag).get(day)]
  if (n === undefined) return
  if (!by || ix.def(tag)?.type === 'yesno') return show(ix, tag, n)
  const [low, high] = reach(n, by)
  return loosely((x) => show(ix, tag, x), (low + high) / 2, (high - low) / 2)
}

type Days = [day: string, value: number][]
/** How sure a change between two groups of days is. If it only looks like one because of estimates, none is found. */
function changed(ix: Index, tag: string, before: Days, after: Days): ReturnType<typeof shift> | undefined {
  const worth = trust(ix.typical(tag), ix.giveOf(tag))
  const [b, a] = [before, after].map((l) => l.map(([, v]) => v))
  const s = shift(b, a, worth && [before, after].map((l) => l.map(([d]) => worth.get(d) ?? 1)) as [number[], number[]] | undefined)
  return (s.low <= 0 && s.high >= 0) || s.by * s.low <= 0 ? undefined : s
}
/** Says so, if some of the days counted less. */
const less = (days: Iterable<string>, ...worth: (ReadonlyMap<string, number> | undefined)[]) => {
  const all = new Set(days)
  const n = [...all].filter((d) => worth.some((w) => w?.has(d))).length
  return !n ? '' : n === all.size ? '. All of the days have estimates, so they count less' : n === 1 ? '. One of the days has estimates and counts less' : `. ${n} of the days have estimates and count less`
}

const label = (ix: Index, tag: string) => ix.trackers.get(tag)?.label ?? leafOf(tag).replaceAll('_', ' ')
const lower = (s: string) => (low(s) === s || /^[A-Z][A-Z]/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1))

export function insights(ix: Index, hour12 = false): Insight[] {
  const out: Insight[] = []
  const timers = [...ix.samples.keys()].filter((tag) => isTimerWithSpans(ix, tag))
  for (const tag of timers) out.push(...rhythm(ix, tag, hour12), ...recently(ix, tag), ...weekends(ix, tag), ...laps(ix, tag))
  for (const tag of ix.samples.keys()) if (ix.wayOf(tag) === 'last') out.push(...lately(ix, tag))
  out.push(...around(ix), ...during(ix, hour12), ...whereAndWhom(ix, hour12, 'place'), ...whereAndWhom(ix, hour12, 'person'), ...pairs(ix, hour12))
  const order = { clear: 0, likely: 1, early: 2 }
  return out.sort((a, b) => order[a.sure] - order[b.sure])
}

function rhythm(ix: Index, tag: string, hour12: boolean): Insight[] {
  const typical = (day: string) => !ix.away.has(day)
  const spans = ix.finished(tag).filter((s) => typical(ix.dayOf(s.end!, s.endOff ?? s.off))).slice(-28)
  // Days, not sessions: three times in one morning are not a habit.
  const first = [...ix.clockTimes(tag, 'start')].filter(([d]) => typical(d)).slice(-28)
  const starts = first.map(([, m]) => m)
  if (starts.length < 3) return []
  const mid = medianMinute(starts)
  const off = starts.map((m) => Math.abs(turnMinutes(mid, m)))
  const spread = median(off)
  if (spread > 150) return []
  const lengths = spans.map((s) => life(s, ix.bySpan.get(s.id) ?? [], s.end!).active)
  const worth = trust(new Map(first.map(([d, m]) => [d, turnMinutes(mid, m)])), ix.startsGive(tag))
  const n = sum(first.map(([d]) => worth?.get(d) ?? 1))
  const sure = n >= 14 ? 'clear' : n >= 7 ? 'likely' : 'early'
  const often = spans.length / new Set(spans.map((s) => ix.dayOf(s.end!, s.endOff ?? s.off))).size > 1.4
  const time = clock(Math.round(mid / 5) * 5, hour12)
  const long = human(Math.max(1, Math.round(median(lengths) / (5 * MIN)) * 5) * MIN)
  const give = spread >= 20 ? ` (give or take ${human(Math.round(spread / 5) * 5 * MIN)})` : ''
  return [{
    id: `rhythm:${tag}`, tags: [tag], sure, chart: tag === 'sleep' ? 'nights' : 'hours',
    text: often
      ? `${label(ix, tag)}: the first stretch of the day usually starts around ${time}${give}, and a stretch lasts about ${long}.`
      : `${label(ix, tag)} usually starts around ${time}${give} and lasts about ${long}.`,
    basis: `Middle value of the last ${starts.length} days with it${less(first.map(([d]) => d), worth)}`,
    ...(tag === 'sleep' && spread >= 25
      ? {
          offer: {
            text: `Start winding down at ${clock(mod(Math.round(mid / 5) * 5 - 30, 1440), hour12)}`,
            when: { kind: 'clock', minute: mod(Math.round(mid / 5) * 5 - 30, 1440) } as const,
            watch: { tag, measure: 'start' as const },
          },
        }
      : {}),
  }]
}

function recently(ix: Index, tag: string): Insight[] {
  const daily = ix.typical(tag)
  const today = ix.today
  const from = addDays(today, -7)
  const now = [...daily].filter(([d]) => d > from && d < today)
  const then = [...daily].filter(([d]) => d <= from && d > addDays(from, -35))
  if (now.length < 4 || then.length < 10) return []
  const s = changed(ix, tag, then, now)
  if (!s) return []
  const [recent, before] = [now, then].map((l) => l.map(([, v]) => v))
  if (Math.abs(s.by) < Math.max(10 * MIN, 0.08 * median(before))) return []
  return [{
    id: `recent:${tag}`, tags: [tag], sure: 'likely', chart: 'length',
    text: `You spent ${human(s.by)} a day ${s.by > 0 ? 'more' : 'less'} on ${lower(label(ix, tag))} this past week than in the weeks before.`,
    basis: `${human(median(recent))} over ${recent.length} days, against ${human(median(before))} over ${before.length}${less([...now, ...then].map(([d]) => d), ix.giveOf(tag))}`,
  }]
}

/** Where something stands that is not spent but has a level, such as body weight. */
function lately(ix: Index, tag: string): Insight[] {
  // Every flavour of something would say the same once more.
  if (tag.includes('.') && !ix.trackers.has(tag)) return []
  const all = [...ix.typical(tag)].sort(([a], [b]) => (a < b ? -1 : 1))
  const from = addDays(ix.today, -7)
  const recent = all.filter(([d]) => d > from)
  const before = all.filter(([d]) => d <= from && d > addDays(from, -35))
  if (recent.length < 3 || before.length < 6 || !changed(ix, tag, before, recent)) return []
  const [now, then] = [recent, before].map((l) => median(l.map(([, v]) => v)))
  // What nobody would notice is not worth a sentence.
  if (Math.abs(now - then) < Math.abs(then) * 0.005 || show(ix, tag, now) === show(ix, tag, then)) return []
  return [{
    id: `lately:${tag}`, tags: [tag], sure: 'likely', chart: 'length',
    text: `${label(ix, tag)} was around ${show(ix, tag, now)} this past week, ${show(ix, tag, Math.abs(now - then))} ${now > then ? 'more' : 'less'} than in the weeks before.`,
    basis: `Middle value of ${recent.length} days, against ${show(ix, tag, then)} over ${before.length}${less([...recent, ...before].map(([d]) => d), ix.giveOf(tag))}`,
  }]
}

function weekends(ix: Index, tag: string): Insight[] {
  const days = [...ix.typical(tag)].slice(-70)
  const free = days.filter(([d]) => [0, 6].includes(weekday(d)))
  const busy = days.filter(([d]) => ![0, 6].includes(weekday(d)))
  const [off, on] = [free, busy].map((l) => l.map(([, v]) => v))
  // "No meetings on Sundays" is true and tells nobody anything.
  if (off.length < 6 || on.length < 14 || !median(off) || !median(on)) return []
  const s = changed(ix, tag, busy, free)
  if (!s) return []
  const worth = trust(ix.typical(tag), ix.giveOf(tag))
  if (Math.abs(s.by) < Math.max(20 * MIN, 0.1 * median(on))) return []
  return [{
    id: `weekend:${tag}`, tags: [tag], sure: sum(free.map(([d]) => worth?.get(d) ?? 1)) >= 10 ? 'clear' : 'likely', chart: 'weekday',
    text: `You spend ${human(s.by)} ${s.by > 0 ? 'more' : 'less'} on ${lower(label(ix, tag))} at weekends.`,
    basis: `${human(median(off))} on ${off.length} weekend days, ${human(median(on))} on ${on.length} weekdays${less(days.map(([d]) => d), worth)}`,
  }]
}

function laps(ix: Index, tag: string): Insight[] {
  const runs = ix.finished(tag).slice(-20).map((s) => life(s, ix.bySpan.get(s.id) ?? [], s.end!).laps).filter((l) => l.length >= 3)
  if (runs.length < 5) return []
  // Compares laps of the same session, so a good day and a bad day count alike. The first lap is left out, since
  // getting ready usually ends up in it.
  const change = runs.map((l) => l.at(-1)!.active / Math.max(1000, l[1].active) - 1)
  const same = change.filter((c) => Math.sign(c) === Math.sign(median(change))).length
  if (Math.abs(median(change)) < 0.08 || same < runs.length * 0.75) return []
  return [{
    id: `laps:${tag}`, tags: [tag], sure: runs.length >= 10 ? 'likely' : 'early', chart: 'laps',
    text: `In ${lower(label(ix, tag))}, the last lap takes about ${Math.abs(Math.round(median(change) * 100))}% ${median(change) > 0 ? 'longer' : 'less time'} than the second.`,
    basis: `${same} of ${runs.length} sessions with three laps or more`,
  }]
}

/** What people write during something, compared with the rest of their day. */
function around(ix: Index): Insight[] {
  const found: { insight: Insight; p: number }[] = []
  const timers = [...ix.samples.keys()].filter((t) => isTimerWithSpans(ix, t) && t !== 'sleep')
  const ratings = [...ix.trackers.values()].filter((t) => t.type === 'range').map((t) => t.tag)
  for (const tag of timers) {
    const spans = ix.finished(tag)
    if (spans.length < 6) continue
    for (const rating of ratings) {
      // Once per session: the change from the first to the last answer in it.
      const moves = spans.flatMap((s) => {
        const v = (ix.bySpan.get(s.id) ?? []).flatMap((n) => ix.of(rating).filter((x) => x.note === n))
        return v.length >= 2 ? [{ by: v.at(-1)!.value - v[0].value, give: together([v.at(-1)!.by, v[0].by]) ?? 0 }] : []
      })
      if (moves.length < 6) continue
      // From "six or seven" to seven may have been no change at all.
      const moved = moves.filter((m) => m.by && Math.abs(m.by) > m.give)
      const up = moved.filter((m) => m.by > 0).length
      const share = Math.max(up, moved.length - up)
      const p = moved.length ? sign(share, moved.length) : 1
      const by = mean(moves.map((m) => m.by))
      found.push({
        p,
        insight: {
          id: `around:${tag}:${rating}`, tags: [tag, rating], sure: 'likely', chart: 'around',
          text: `${label(ix, rating)} tends to go ${by > 0 ? 'up' : 'down'} during ${lower(label(ix, tag))}, by ${show(ix, rating, Math.abs(by))} on average.`,
          basis: `Went ${by > 0 ? 'up' : 'down'} in ${share} of ${moves.length} sessions with an answer at both ends`,
        },
      })
    }
  }
  const q = adjust(found.map((f) => f.p))
  return found.filter((f, i) => q[i] < 0.1).map((f) => f.insight)
}

/** Chance of at least `k` of `n` going the same way, either way, if both were equally likely. */
function sign(k: number, n: number): number {
  let c = 1
  let total = 0
  for (let i = 0; i <= n; i++) {
    if (i >= k) total += c
    c = (c * (n - i)) / (i + 1)
  }
  return Math.min(1, (2 * total) / 2 ** n)
}

/** `every`: also days that are left out otherwise. */
export function series(ix: Index, hour12 = false, every = false): Series[] {
  const out: Series[] = []
  for (const tag of ix.samples.keys()) {
    const t = ix.trackers.get(tag)
    if (t && ['text', 'choice', 'form'].includes(t.type)) continue
    // Every flavour of something would be one more chance to find a connection where there is none.
    if (!t && tag.includes('.')) continue
    const days = every ? ix.known(tag) : ix.typical(tag)
    if (days.size >= 14 && new Set(days.values()).size > 1) out.push({ id: tag, tag, name: lower(label(ix, tag)), days, worth: trust(days, ix.giveOf(tag)), show: (n) => show(ix, tag, n) })
    if (isTimerWithSpans(ix, tag)) {
      const starts = every ? ix.clockTimes(tag, 'start') : new Map([...ix.clockTimes(tag, 'start')].filter(([d]) => !ix.away.has(d)))
      if (starts.size < 14) continue
      const mid = medianMinute([...starts.values()])
      const rel = new Map([...starts].map(([d, m]) => [d, turnMinutes(mid, m)]))
      out.push({ id: `${tag}@start`, tag, name: `the start of ${lower(label(ix, tag))}`, days: rel, worth: trust(rel, ix.startsGive(tag)), show: (n) => clock(mid + n, hour12), time: true, mid })
    }
  }
  return out
}

/** Values of A and B on days that have both. With a lag, B is taken from that many days later. */
export function paired(a: Map<string, number>, b: Map<string, number>, lag = 0): { day: string; x: number; y: number }[] {
  const out: { day: string; x: number; y: number }[] = []
  for (const [day, x] of a) {
    const y = b.get(lag ? addDays(day, lag) : day)
    if (y !== undefined) out.push({ day, x, y })
  }
  return out.sort((p, q) => (p.day < q.day ? -1 : 1))
}

export interface Pair {
  a: Series
  b: Series
  lag: number
  n: number
  r: number
  p: number
  /** After correcting for how many pairs were tried. */
  q: number
}

/**
 * Pairs that must go together because of how they are recorded. Without this most findings are of the kind "on days
 * with a workout there are more reps": certain, and worthless.
 */
function sameThing(ix: Index, a: string, b: string): boolean {
  const [ta, tb] = [ix.trackers.get(a), ix.trackers.get(b)]
  if (ta?.lane && ta.lane === tb?.lane) return true
  const uses = (t: Tracker | undefined, other: string) => [t?.formula, ...(t?.formulaWas ?? []).map((w) => w.formula)].some((f) => f?.includes(other))
  if (uses(ta, b) || uses(tb, a)) return true
  if (related(a, b) || ta?.gives?.some((g) => related(g.tag, b)) || tb?.gives?.some((g) => related(g.tag, a))) return true
  // Also what stood on an earlier packet, since those days are still counted with it.
  const printed = (t: Tracker | undefined, other: string) => [t?.same, ...(t?.sameWas ?? []).map((w) => w.same)].some((l) => l?.some((s) => s.tag && related(s.tag, other)))
  if (printed(ta, b) || printed(tb, a)) return true
  const inside = (x: string, y: string) => {
    if (ix.wayOf(x) !== 'sum') return false
    const list = ix.of(x)
    const spans = new Set(ix.of(y).map((s) => s.span?.id).filter(Boolean))
    return spans.size > 0 && list.filter((s) => s.note?.span && spans.has(s.note.span)).length > list.length / 2
  }
  if (inside(a, b) || inside(b, a)) return true
  // Answers given in one go colour each other, and tags written together are one event.
  const notes = new Set(ix.of(a).map((s) => s.note).filter(Boolean))
  const together = ix.of(b).filter((s) => s.note && notes.has(s.note)).length
  return together > 0.5 * Math.min(ix.of(a).length, ix.of(b).length)
}

export function findPairs(ix: Index, hour12 = false): Pair[] {
  const all = series(ix, hour12)
  const skip = new Map<string, boolean>()
  const tried: Omit<Pair, 'q'>[] = []
  for (const a of all) {
    for (const b of all) {
      if (a.tag === b.tag) continue
      const key = [a.tag, b.tag].sort().join('+')
      if (!skip.has(key)) skip.set(key, sameThing(ix, a.tag, b.tag))
      if (skip.get(key)) continue
      // The same day once per pair. The next day both ways, since yesterday can only affect today.
      // A night counts for the day it ends, so what happened the evening before is one day earlier.
      for (const lag of a.id < b.id ? [0, 1] : [1]) {
        const both = paired(a.days, b.days, lag).slice(-120)
        if (both.length < 14) continue
        const weekend = both.map((x) => (weekday(x.day) % 6 ? 0 : 1))
        const loose = (a.worth || b.worth) && both.map((x) => (a.worth?.get(x.day) ?? 1) * (b.worth?.get(lag ? addDays(x.day, lag) : x.day) ?? 1))
        const { r, p } = relation(both.map((x) => x.x), both.map((x) => x.y), weekend, loose)
        tried.push({ a, b, lag, n: both.length, r, p })
      }
    }
  }
  const q = adjust(tried.map((t) => t.p))
  return tried.map((t, i) => ({ ...t, q: q[i] }))
}

function pairs(ix: Index, hour12: boolean): Insight[] {
  const good = findPairs(ix, hour12).filter((x) => x.q < 0.1 && Math.abs(x.r) >= 0.25).sort((a, b) => a.p - b.p)
  const out: Insight[] = []
  const seen = new Set<string>()
  for (const x of good) {
    // One sentence per two trackers: the strongest.
    const key = [x.a.tag, x.b.tag].sort().join('+')
    if (seen.has(key)) continue
    seen.add(key)
    // What someone does comes first, how they felt second. Otherwise whatever happens earlier in the day.
    const feels = (tag: string) => ix.trackers.get(tag)?.type === 'range'
    const hour = (tag: string) => median(ix.of(tag).slice(-60).map((s) => mod(minuteOf(s.at, s.off) - ix.dayStart * 60, 1440)))
    const swap = x.lag === 0 && (feels(x.a.tag) === feels(x.b.tag) ? hour(x.b.tag) < hour(x.a.tag) : feels(x.a.tag))
    const [a, b] = swap ? [x.b, x.a] : [x.a, x.b]
    const both = paired(a.days, b.days, x.lag).slice(-120)
    const xs = both.map((p) => p.x)
    const someDays = xs.filter((v) => v > 0).length
    const yesNo = !a.time && someDays >= 5 && xs.length - someDays >= 5 && quantile(xs, 0.35) === 0
    const cut = yesNo ? 0 : median(xs)
    const hi = both.filter((p) => p.x > cut).map((p) => p.y)
    const lo = both.filter((p) => (yesNo ? p.x <= cut : p.x < cut)).map((p) => p.y)
    if (hi.length < 5 || lo.length < 5) continue
    const mid = (v: number[]) => (ix.isTime(b.tag) || b.time ? median(v) : mean(v))
    if (b.show(mid(hi)) === b.show(mid(lo))) continue
    // Only the days that count less would say the opposite.
    if ((a.worth || b.worth) && mid(hi) > mid(lo) !== x.r > 0) continue
    const day = x.lag ? 'The day after ' : 'On days '
    const [ta, tb] = [ix.trackers.get(a.tag), ix.trackers.get(b.tag)]
    const rated = ta?.type === 'range'
    const named = !ta || ta.type === 'yesno' || ta.type === 'tick' ? `“${a.name}”` : a.name
    const cond = yesNo
      ? x.lag ? named : `with ${named}`
      : a.time || rated
        ? `${x.lag ? '' : 'when '}${a.name} ${x.lag ? 'was' : 'is'} ${a.time ? 'after' : 'above'} ${a.show(cut)}`
        : `${x.lag ? '' : 'with '}more than ${a.show(cut)} of ${a.name}`
    const does = b.time ? 'is at' : ix.isTime(b.tag) ? 'typically comes to' : 'averages'
    const more = mid(hi) > mid(lo)
    const wanted = tb?.good && !b.time ? (more === (tb.good === 'up') ? 'more' : 'less') : undefined
    const canDo = ta && ['timer', 'tick', 'yesno', 'value'].includes(ta.type) && !a.time && ta.tag !== 'sleep'
    out.push({
      id: `pair:${a.id}:${b.id}:${x.lag}`, tags: [a.tag, b.tag], sure: x.q < 0.01 ? 'clear' : 'likely', chart: 'pair', lag: x.lag,
      text: `${day}${cond}, ${b.name} ${does} ${b.show(mid(hi))} rather than ${b.show(mid(lo))}.`,
      basis: `${hi.length} days against ${lo.length}. They go together, which does not say why${less(both.map((p) => p.day), a.worth, b.worth && new Map([...b.worth].map(([d, w]) => [addDays(d, -x.lag), w])))}`,
      ...(wanted && canDo
        ? {
            offer: {
              text: wanted === 'more' ? `Make room for ${named}` : `Go without ${named} today`, tag: wanted === 'more' ? a.tag : undefined,
              when: { kind: 'clock', minute: Math.round(mod(hour(a.tag) + ix.dayStart * 60 - 30, 1440) / 15) * 15 % 1440 } as const,
              watch: { tag: b.tag, measure: 'total' as const },
            },
          }
        : {}),
    })
    if (out.length >= 8) break
  }
  return out
}

export interface During {
  /** The context. */
  name: string
  series: Series
  with: number[]
  without: number[]
  /** How many separate times it went on, on these days. */
  times: number
}

/** What one thing was like on the days with a context, and on all others. Days left out are only compared with themselves. */
export function compare(ix: Index, name: string, s: Series): During {
  const days = ix.during(name)
  const inside = new Map([...s.days].filter(([d]) => days.has(d)))
  const without = [...s.days].filter(([d]) => !days.has(d) && !ix.away.has(d)).map(([, v]) => v)
  // Days nothing was logged on do not cut a holiday in two.
  const times = runs(days).filter((r) => [...inside.keys()].some((d) => d >= r.first && d <= r.last)).length
  return { name, series: s, with: [...inside.values()], without, times }
}
export const middle = (ix: Index, s: Series, v: number[]) => (s.time || ix.isTime(s.tag) ? median(v) : mean(v))

/** Written down together, one is said about the other: `+flight #plane`. That they go together is no news. */
function inOneGo(ix: Index, name: string, tag: string): boolean {
  const notes = new Set((ix.contexts.get(name) ?? []).map((s) => s.note))
  const list = ix.of(tag)
  return list.filter((s) => s.note && notes.has(s.note)).length > list.length / 2
}

export function findDuring(ix: Index, hour12 = false): (During & { p: number; q: number; r: number })[] {
  const all = series(ix, hour12, true)
  const tried: (During & { p: number; r: number })[] = []
  const seen = new Set<string>()
  // The general before the particular: if every trip was for work, that is only said once.
  for (const name of [...ix.contexts.keys()].sort((a, b) => a.length - b.length)) {
    const days = ix.during(name)
    const same = [...days].sort().join()
    if (days.size < 5 || seen.has(same)) continue
    seen.add(same)
    for (const s of all) {
      const c = compare(ix, name, s)
      if (c.with.length < 5 || c.without.length < 10 || inOneGo(ix, name, s.tag)) continue
      const list = [...s.days].filter(([d]) => days.has(d) || !ix.away.has(d))
      const { r, p } = relation(list.map(([d]) => (days.has(d) ? 1 : 0)), list.map(([, v]) => v), list.map(([d]) => (weekday(d) % 6 ? 0 : 1)), s.worth && list.map(([d]) => s.worth!.get(d) ?? 1))
      tried.push({ ...c, r, p })
    }
  }
  const q = adjust(tried.map((t) => t.p))
  return tried.map((t, i) => ({ ...t, q: q[i] }))
}

/** How days with a context differ from the others. */
function during(ix: Index, hour12: boolean): Insight[] {
  const out: Insight[] = []
  const seen = new Set<string>()
  for (const x of findDuring(ix, hour12).filter((x) => x.q < 0.1).sort((a, b) => a.p - b.p)) {
    const { series: s } = x
    if (seen.has(`${x.name}+${s.tag}`)) continue
    seen.add(`${x.name}+${s.tag}`)
    const [a, b] = [x.with, x.without].map((v) => s.show(middle(ix, s, v)))
    if (a === b) continue
    const does = s.time ? 'is at' : ix.isTime(s.tag) ? 'typically comes to' : 'averages'
    out.push({
      // Once is no pattern, however different those days were.
      id: `during:${x.name}:${s.id}`, tags: [s.tag], context: x.name, chart: 'during', sure: x.times < 2 ? 'early' : x.q < 0.01 && x.times > 2 ? 'clear' : 'likely',
      text: `On days with “${ix.contextName(x.name)}”, ${s.name} ${does} ${a} rather than ${b}.`,
      basis: `${x.with.length} days${x.times > 1 ? ` in ${x.times} stretches` : ' in a row, so far only once'}, against ${x.without.length} others. That does not say why${less([...s.days.keys()].filter((d) => !ix.away.has(d) || ix.during(x.name).has(d)), s.worth)}`,
    })
    if (out.length >= 6) break
  }
  return out
}

/** What went on whenever someone was there, but not with the others. It may as well have been that. */
const alwaysIn = (ix: Index, x: Differs) =>
  [...ix.contexts.keys()].filter((c) => !c.includes('.')).find((c) => {
    const days = ix.during(c)
    const share = (list: string[]) => list.filter((d) => days.has(d)).length / list.length
    return share(x.one.days.map(([d]) => d)) >= 0.8 && share(x.others.flatMap((o) => o.days.map(([d]) => d))) < 0.5
  })

/** How it is at one place compared with the others, and with one person compared with others. */
function whereAndWhom(ix: Index, hour12: boolean, kind: Kind): Insight[] {
  const out: Insight[] = []
  const stays = staysOf(ix, kind)
  if (stays.at.length < 2) return out
  const seen = new Set<string>()
  const names = (o: One) => o.names.map((n) => ix.nounName(n)).join(' and ')
  for (const x of differing(ix, series(ix, hour12, true).map((s) => among(ix, s, stays))).filter((x) => x.q < LIMIT[kind])) {
    const { series: s, one } = x
    if (seen.has(s.tag)) continue
    const [a, b] = [one.days.map((d) => d[1]), x.rest].map((v) => s.show(middle(ix, s, v)))
    if (a === b) continue
    seen.add(s.tag)
    const does = s.time ? 'is at' : ix.isTime(s.tag) ? 'typically comes to' : 'averages'
    const others = x.others.reduce((n, o) => n + o.times, 0)
    const [when, than] = kind === 'place'
      ? [`In ${names(one)}`, x.others.length === 1 ? `in ${names(x.others[0])}` : 'in other places']
      : [`${x.night ? 'After a day' : 'On days'} with ${names(one)}`, `with ${x.others.length === 1 ? names(x.others[0]) : 'others'}`]
    const often = kind === 'place'
      ? `${one.days.length} days there${one.times > 1 ? ` in ${one.times} visits` : ', so far only one visit'}`
      : `${one.days.length} days${one.times > 1 ? '' : ' in a row, so far only once'}`
    const within = kind === 'person' ? alwaysIn(ix, x) : undefined
    out.push({
      // One visit was also one week, with its weather and its company.
      id: `${kind}:${one.name}:${s.id}`, tags: [s.tag], chart: 'among', sure: one.times < 2 || others < 2 || within ? 'early' : x.q < 0.01 && one.times > 2 ? 'clear' : 'likely',
      text: `${when}, ${s.name} ${does} ${a} rather than ${b} ${than}.`,
      basis: `${often}${within ? `, nearly all with “${ix.contextName(within)}”` : ''}, against ${x.rest.length}. That does not say why${less([...one.days, ...x.others.flatMap((o) => o.days)].map(([d]) => d), s.worth)}`,
    })
    if (out.length >= 4) break
  }
  return out
}

/** What comes next, so that an empty page says when to look again instead of nothing. */
export function ahead(ix: Index): Ahead[] {
  const out: Ahead[] = []
  const tag = ix.finished('sleep').length ? 'sleep' : ([...ix.samples.keys()].find((t) => isTimerWithSpans(ix, t)) ?? 'sleep')
  const name = lower(label(ix, tag))
  const n = ix.finished(tag).length
  if (n < 3) out.push({ text: `When ${name} usually starts, and for how long`, have: n, need: 3 })
  const days = ix.daily(tag).size
  if (n >= 3 && days < 14) out.push({ text: 'What changed this week', have: days, need: 14 })
  const others = [...ix.samples.keys()].filter((t) => t !== tag)
  if (!others.length) out.push({ text: `What goes together with ${name}, once you log one more thing`, have: 0, need: 1 })
  else if (!series(ix).some((s) => s.tag !== tag) || days < 14) {
    const most = Math.max(0, ...others.map((t) => new Set(ix.of(t).map((s) => s.day)).size))
    out.push({ text: `What goes together with ${name}`, have: Math.min(most, days), need: 14 })
  }
  return out
}

/** Longest a span of this kind plausibly runs, to ask about forgotten ones. */
export function tooLong(ix: Index, tag: string): number {
  const lengths = ix.finished(tag).map((s) => s.end! - s.start)
  if (lengths.length < 3) return tag === 'sleep' ? 14 * HOUR : 12 * HOUR
  return Math.max(quantile(lengths, 0.9) * 1.6, median(lengths) + HOUR)
}
