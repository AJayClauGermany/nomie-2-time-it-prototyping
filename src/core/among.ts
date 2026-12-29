import { daysOf, isOf, isWhere, runs, withOn } from './contexts'
import type { Index } from './index'
import type { Series } from './insights'
import { adjust, differs } from './stats'
import { addDays, MIN, minuteOf, mod, weekday } from './time'
import type { Span } from './types'

/** Places are compared among each other, and so are people. */
export type Kind = 'place' | 'person'
/** How likely chance may be, over everything that was tried. A wrong word about someone weighs more than one about a city. */
export const LIMIT: Record<Kind, number> = { place: 0.1, person: 0.05 }
/** Someone or somewhere, on the days something is known of. */
export interface One {
  name: string
  /** With whoever was there on exactly the same days. They cannot be told apart, so they are one. */
  names: string[]
  /** The value on each day, in order. */
  days: [day: string, value: number][]
  /** How many separate times. */
  times: number
}
export interface Among {
  kind: Kind
  series: Series
  list: One[]
  /** On days with none of them. */
  otherwise: number[]
  /** It is about nights. */
  night: boolean
}
export interface Stays {
  kind: Kind
  /** The days in order, and each time they were in a row. */
  at: { names: string[]; days: string[]; runs: { first: string; last: string }[] }[]
  all: Set<string>
  /** Days in something else that is like no other. */
  odd: Set<string>
}

/** Over four in the morning, so what it goes with is the day before. */
const overNight = (s: Span) => s.end !== undefined && s.end - s.start > mod(240 - minuteOf(s.start, s.off), 1440) * MIN
/** Whether something is about nights: sleep, and what is said about it on waking up. */
function nightly(ix: Index, s: Series): boolean {
  const list = ix.of(s.tag).slice(-40)
  const ids = new Set(list.flatMap((x) => x.note?.span ?? []))
  const spans = ids.size ? new Map(ix.spans.filter((x) => ids.has(x.id)).map((x) => [x.id, x])) : undefined
  const nights = list.filter((x) => {
    const span = x.span ?? (x.note?.span ? spans?.get(x.note.span) : undefined)
    return span && overNight(span)
  })
  return nights.length > list.length / 2
}

/**
 * The days with each, those seen most often first. In one context and its kinds, if there is a name. Otherwise places
 * are those of everything that is about being away, and people also those only mentioned: dinner with @maya is a day with her.
 */
export function staysOf(ix: Index, kind: Kind, name?: string): Stays {
  const inOne = (n: string) => (name ? isOf({ name: n }, name) : kind === 'person' || isWhere(n))
  const own = (n: string) => (name ? inOne(n) || isOf({ name }, n) : kind === 'place' && isWhere(n))
  const list = ix.episodes.filter((e) => inOne(e.name))
  const at = new Map<string, Set<string>>()
  const add = (n: string, d: string) => ix.nounIs(n) === kind && at.set(n, (at.get(n) ?? new Set()).add(d))
  for (const e of list) for (const d of e.with?.length ? daysOf([e], ix.today) : []) for (const n of withOn(e, d)) add(n, d)
  if (kind === 'person' && !name) for (const [n, said] of ix.people) for (const s of said) add(n, s.day)
  const same = Map.groupBy([...at].map(([n, days]) => ({ n, days: [...days].sort() })), (x) => x.days.join())
  return {
    kind,
    at: [...same.values()].map((l) => ({ names: l.map((x) => x.n), days: l[0].days, runs: runs(l[0].days) })).sort((a, b) => b.days.length - a.days.length),
    all: kind === 'person' && !name ? new Set([...at.values()].flatMap((d) => [...d])) : daysOf(list, ix.today),
    odd: ix.awayBut(own),
  }
}

/**
 * What one thing was like with each. A night counts for the day of waking up, but belongs to the day before: the one
 * before arriving was slept somewhere else, and the one after an evening with someone is the one that followed from it.
 */
export function among(ix: Index, s: Series, stays: Stays): Among {
  const { at, all, odd, kind } = stays
  const night = at.length > 0 && nightly(ix, s)
  // Someone who has left a place did not sleep there.
  const after = night ? new Set([...all].map((d) => addDays(d, 1)).filter((d) => kind === 'person' || all.has(d))) : all
  const list = at.flatMap(({ names, days, runs }) => {
    const own = days.flatMap((d): [string, number][] => {
      const on = night ? addDays(d, 1) : d
      const v = s.days.get(on)
      return v === undefined || odd.has(on) || !after.has(on) ? [] : [[on, v]]
    })
    // Days nothing was logged on do not make two visits out of one.
    const times = own.length ? runs.filter((r) => { const last = night ? addDays(r.last, 1) : r.last; return own.some(([d]) => d >= r.first && d <= last) }).length : 0
    return own.length ? [{ name: names[0], names, days: own, times }] : []
  })
  return { kind, series: s, list, night, otherwise: [...s.days].filter(([d]) => !odd.has(d) && !after.has(d)).map(([, v]) => v) }
}

/** A walk with someone, written as one, says who was there on the walk. That there was one on days with them is no news. */
function inOneGo(ix: Index, s: Series, one: One): boolean {
  if (s.time || (ix.wayOf(s.tag) !== 'sum' && ix.def(s.tag)?.type !== 'yesno')) return false
  const notes = new Set(one.names.flatMap((n) => ix.people.get(n) ?? []).map((x) => x.note))
  const days = new Set(one.days.map(([d]) => d))
  const list = ix.of(s.tag).filter((x) => days.has(x.day))
  return list.filter((x) => x.note && notes.has(x.note)).length > list.length / 2
}

export interface Differs {
  series: Series
  one: One
  others: One[]
  /** On days with others, but not with this one. */
  rest: number[]
  night: boolean
  p: number
  /** After correcting for how many were tried. */
  q: number
}
/**
 * Where, or with whom, something was different from the others. They are compared with each other and not with being at
 * home or alone, or whatever comes with any journey and any company would be said about each of them.
 *
 * `only` looks at a single one.
 */
export function differing(ix: Index, each: Among[], only?: string): Differs[] {
  const tried: Omit<Differs, 'q'>[] = []
  for (const { series: s, list: all, night } of each) {
    if (all.length < 2) continue
    // Of two who were never there together, one against the other is the same as the other against the one.
    const mirrored = all.length === 2 && !all[0].days.some(([d]) => all[1].days.some(([e]) => d === e))
    // Those hardly ever seen would only add to how many were tried.
    for (const one of only ? all.filter((o) => o.names.includes(only)) : mirrored ? all.slice(0, 1) : all.slice(0, 12)) {
      const own = new Map(one.days)
      const others = all.filter((o) => o !== one)
      const rest = new Map(others.flatMap((o) => o.days).filter(([d]) => !own.has(d)))
      if (own.size < 5 || rest.size < 5 || inOneGo(ix, s, one)) continue
      const both = [...own, ...rest].sort(([a], [b]) => (a < b ? -1 : 1))
      if (new Set(both.map(([, v]) => v)).size < 2) continue
      const p = differs(both.map(([d]) => own.has(d)), both.map(([, v]) => v), both.map(([d]) => (weekday(d) % 6 ? 0 : 1)), s.worth && both.map(([d]) => s.worth!.get(d) ?? 1))
      tried.push({ series: s, one, others, rest: [...rest.values()], night, p })
    }
  }
  const q = adjust(tried.map((t) => t.p))
  return tried.map((t, i) => ({ ...t, q: q[i] })).sort((a, b) => a.p - b.p)
}
