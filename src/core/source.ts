import { oneOf, type Way } from './adding'
import type { Index, Sample } from './index'
import { show as showValue } from './insights'
import { FOCUS, focus, mood } from './positivity'
import { HOUR, minuteOf, MIN } from './time'
import type { Colour, Focus, Note, Span } from './types'

/**
 * Anything that can be looked back on: a tracker, someone (`@sam`), something that goes on (`+ill`), how good it was
 * (`=good`), or what was done for the mind (`=mind`). All of it is one number a day, so every chart can show any of it.
 */
export interface Source {
  of: string
  colour: Colour
  /** How several values become one. */
  way: Way
  time: boolean
  days: ReadonlyMap<string, number>
  show: (n: number) => string
}
export const isFocus = (of: string): of is `=${Focus}` => FOCUS.some((f) => `=${f.id}` === of)

const times = (n: number) => `${Math.round(n * 10) / 10}×`
const signed = (n: number) => `${n > 0 ? '+' : ''}${Math.round(n * 10) / 10}`
const made = new WeakMap<Index, Map<string, Source>>()
export function sourceOf(ix: Index, of: string): Source {
  let all = made.get(ix)
  if (!all) made.set(ix, (all = new Map()))
  let s = all.get(of)
  if (!s) all.set(of, (s = make(ix, of)))
  return s
}
function make(ix: Index, of: string): Source {
  const name = of.slice(1)
  if (of[0] === '@') {
    const list = ix.people.get(name) ?? []
    return { of, colour: 'magenta', way: 'sum', time: false, days: counted(ix, list.map((s) => s.day)), show: times }
  }
  if (of[0] === '+') return { of, colour: 'aqua', way: 'sum', time: false, days: counted(ix, [...ix.during(name)].sort()), show: (n) => `${Math.round(n)} ${Math.round(n) === 1 ? 'day' : 'days'}` }
  if (of === '=good') return { of, colour: 'green', way: 'mean', time: false, days: daily(ix, (d) => mood(ix, new Set([d])).mean), show: signed }
  if (isFocus(of)) return { of, colour: FOCUS.find((f) => f.id === name)!.colour, way: 'sum', time: false, days: daily(ix, (d) => focus(ix, new Set([d])).find((f) => f.id === name)!.n || undefined), show: times }
  const def = ix.def(of)
  // How often something was written or chosen says more than nothing.
  const words = def?.type === 'choice' || def?.type === 'text'
  return { of, colour: def?.colour ?? 'blue', way: words ? 'sum' : ix.wayOf(of), time: ix.isTime(of), days: ix.daily(of), show: words ? times : (n) => showValue(ix, of, n) }
}
/** A day on which something else was noted is one without it. */
function counted(ix: Index, days: string[]): Map<string, number> {
  const out = new Map<string, number>()
  if (!days.length) return out
  const first = days[0]
  for (const d of ix.days) if (d >= first) out.set(d, 0)
  for (const d of days) out.set(d, (out.get(d) ?? 0) + 1)
  return new Map([...out].sort(([a], [b]) => (a < b ? -1 : 1)))
}
function daily(ix: Index, value: (day: string) => number | undefined): Map<string, number> {
  return new Map(ix.days.flatMap((d) => {
    const v = value(d)
    return v === undefined ? [] : [[d, v] as const]
  }))
}

/** Several days as one: what adds up goes on adding up. Nothing if there were none. */
export function over(s: Source, from: string, to: string): number | undefined {
  const values: number[] = []
  for (const [d, v] of s.days) if (d >= from && d <= to) values.push(v)
  return values.length ? oneOf(s.way === 'rise' ? 'sum' : s.way, values) : undefined
}

/** One day by the hour. Time is spread over the hours it was in. */
export function byHour(ix: Index, of: string, day: string): (number | undefined)[] {
  const out = new Array<number | undefined>(24).fill(undefined)
  const s = sourceOf(ix, of)
  if (s.time) {
    const add = (from: number, to: number, off: number) => {
      for (let t = from; t < to; ) {
        const next = Math.min(to, (Math.floor((t + off * MIN) / HOUR) + 1) * HOUR - off * MIN)
        const h = Math.floor(minuteOf(t, off) / 60)
        out[h] = (out[h] ?? 0) + next - t
        t = next
      }
    }
    for (const x of spansOf(ix, of)) if (ix.dayOf(x.end ?? ix.now, x.endOff ?? x.off) === day) add(x.start, x.end ?? ix.now, x.off)
    return out
  }
  const list = samplesOf(ix, of).filter((x) => x.day === day && (s.way === 'sum' || !x.word))
  for (const [h, all] of Map.groupBy(list, (x) => Math.floor(minuteOf(x.at, x.off) / 60))) out[h] = oneOf(s.way === 'rise' ? 'last' : s.way, all.map((x) => x.value))
  return out
}
export const samplesOf = (ix: Index, of: string): Sample[] => (of[0] === '@' ? ix.people : of[0] === '+' ? ix.contexts : ix.samples).get(/^[@+]/.test(of) ? of.slice(1) : of) ?? []
export const spansOf = (ix: Index, of: string): Span[] => (/^[@+=]/.test(of) ? [] : ix.spans.filter((s) => s.tag === of || s.tag.startsWith(`${of}.`)))
/** Every note it is in, each once, in order. */
export const notesOf = (ix: Index, of: string): Note[] => [...new Set(samplesOf(ix, of).flatMap((s) => s.note ?? []))]

/** The middle of the last `n`, for each of them. What is missing is left out and not taken for 0. */
export const moving = (values: (number | undefined)[], n: number): (number | undefined)[] =>
  values.map((_, i) => {
    const near = values.slice(Math.max(0, i - n + 1), i + 1).filter((v) => v !== undefined)
    return near.length >= Math.min(n, 3) || near.length === n ? near.reduce((a, b) => a + b, 0) / near.length : undefined
  })
/** Everything so far. */
export function running(values: (number | undefined)[]): (number | undefined)[] {
  let all = 0
  const last = values.findLastIndex((v) => v !== undefined)
  return values.map((v, i) => (i > last ? undefined : (all += v ?? 0)))
}
/** The straight line that is nearest to all of them: where it is at 0, and how much it rises with each. */
export function trend(values: (number | undefined)[]): { at: number; by: number } | undefined {
  const p = values.flatMap((v, i) => (v === undefined ? [] : [[i, v] as const]))
  if (p.length < 3) return
  const [mx, my] = [p.reduce((a, [x]) => a + x, 0) / p.length, p.reduce((a, [, y]) => a + y, 0) / p.length]
  const by = p.reduce((a, [x, y]) => a + (x - mx) * (y - my), 0) / p.reduce((a, [x]) => a + (x - mx) ** 2, 0)
  return { at: my - by * mx, by }
}
