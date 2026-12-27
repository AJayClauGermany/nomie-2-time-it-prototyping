import { daysOf, isOf, isWhere, runs, withOn } from './contexts'
import type { Index } from './index'
import type { Series } from './insights'
import { adjust, differs } from './stats'
import { addDays, MIN, minuteOf, mod, weekday } from './time'
import type { Span } from './types'

/** One thing, at one place. */
export interface AtPlace {
  name: string
  /** Its value on each day there, in order. */
  days: [day: string, value: number][]
  /** How many separate times. */
  times: number
}
export interface ByPlace {
  series: Series
  places: AtPlace[]
  /** On days without any of it. */
  otherwise: number[]
}

/** Over four in the morning, so where it was depends on the evening before. */
const overNight = (s: Span) => s.end !== undefined && s.end - s.start > mod(240 - minuteOf(s.start, s.off), 1440) * MIN
/** Whether something is about nights: sleep, and what is said about it on waking up. */
function nightly(ix: Index, s: Series): boolean {
  const list = ix.of(s.tag).slice(-40)
  const spans = new Map(ix.spans.map((x) => [x.id, x]))
  const nights = list.filter((x) => {
    const span = x.span ?? (x.note?.span ? spans.get(x.note.span) : undefined)
    return span && overNight(span)
  })
  return nights.length > list.length / 2
}

/** The days at each place, in one context and its kinds, or in everything that is about being away. */
export function staysOf(ix: Index, name?: string): { at: Map<string, Set<string>>; all: Set<string>; /** Days in something else that is like no other. */ odd: Set<string> } {
  const own = (n: string) => (name ? isOf({ name: n }, name) || isOf({ name }, n) : isWhere(n))
  const list = ix.episodes.filter((e) => (name ? isOf(e, name) : isWhere(e.name)))
  const at = new Map<string, Set<string>>()
  for (const e of list) {
    for (const d of e.with?.length ? daysOf([e], ix.today) : []) {
      for (const p of withOn(e, d)) if (ix.isPlace(p)) at.set(p, (at.get(p) ?? new Set()).add(d))
    }
  }
  return { at, all: daysOf(list, ix.today), odd: ix.awayBut(own) }
}

/**
 * What one thing was like at each place. The night before arriving was slept somewhere else, though it counts for the
 * day of arriving, so a night belongs to where someone was the day before.
 */
export function byPlace(ix: Index, s: Series, stays = staysOf(ix)): ByPlace {
  const { at, all, odd } = stays
  const night = at.size > 0 && nightly(ix, s)
  const there = (days: Set<string>, d: string) => (night ? all.has(d) && days.has(addDays(d, -1)) : days.has(d))
  const values = [...s.days].filter(([d]) => !odd.has(d)).sort(([a], [b]) => (a < b ? -1 : 1))
  const places = [...at].flatMap(([name, days]) => {
    const own = values.filter(([d]) => there(days, d))
    // Days nothing was logged on do not make two visits out of one.
    const times = runs(days).filter((r) => own.some(([d]) => d >= r.first && d <= addDays(r.last, night ? 1 : 0))).length
    return own.length ? [{ name, days: own, times }] : []
  })
  return { series: s, places, otherwise: values.filter(([d]) => !there(all, d)).map(([, v]) => v) }
}

export interface PlaceFound {
  series: Series
  place: AtPlace
  /** Days at the other places, and which those are. */
  others: AtPlace[]
  rest: number[]
  p: number
  /** After correcting for how many were tried. */
  q: number
}
/**
 * Where something was different from the other places. Places are compared with each other and not with being at home,
 * or whatever comes with any journey would be said about each of them.
 */
export function findPlaces(ix: Index, list: Series[], name?: string): PlaceFound[] {
  const stays = staysOf(ix, name)
  if (stays.at.size < 2) return []
  const tried: Omit<PlaceFound, 'q'>[] = []
  for (const s of list) {
    const { places } = byPlace(ix, s, stays)
    if (places.length < 2) continue
    // Of two, one against the other is the same as the other against the one.
    for (const place of places.length === 2 ? places.slice(0, 1) : places) {
      const own = new Map(place.days)
      const others = places.filter((p) => p !== place)
      const rest = new Map(others.flatMap((p) => p.days).filter(([d]) => !own.has(d)))
      if (own.size < 5 || rest.size < 5) continue
      const all = [...own, ...rest].sort(([a], [b]) => (a < b ? -1 : 1))
      if (new Set(all.map(([, v]) => v)).size < 2) continue
      const p = differs(all.map(([d]) => own.has(d)), all.map(([, v]) => v), all.map(([d]) => (weekday(d) % 6 ? 0 : 1)))
      tried.push({ series: s, place, others, rest: [...rest.values()], p })
    }
  }
  const q = adjust(tried.map((t) => t.p))
  return tried.map((t, i) => ({ ...t, q: q[i] })).sort((a, b) => a.p - b.p)
}
