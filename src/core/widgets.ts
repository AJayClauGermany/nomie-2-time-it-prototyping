import type { Index } from './index'
import { RANGES, rangeOf } from './periods'
import { over, sourceOf } from './source'
import { addDays, dayRange, daysBetween } from './time'
import type { Range, WidgetType } from './types'

/** Everything that can stand on a dashboard, and what it has to be told. */
export const WIDGETS: { type: WidgetType; name: string; about: string; of?: true; range?: true; line?: true }[] = [
  { type: 'value', name: 'Number', about: 'In all, or on average', of: true, range: true, line: true },
  { type: 'bar', name: 'Bars', about: 'One for each day', of: true, range: true, line: true },
  { type: 'line', name: 'Line', about: 'How it goes up and down', of: true, range: true, line: true },
  { type: 'minmax', name: 'Lowest and highest', about: 'And the average', of: true, range: true },
  { type: 'last', name: 'Last time', about: 'How long ago it was', of: true },
  { type: 'note', name: 'Latest note', about: 'With something in it, or any', of: true },
  { type: 'goals', name: 'Goals', about: 'How they stand' },
  { type: 'day', name: 'The day', about: 'What it was spent on', range: true },
  { type: 'map', name: 'Map', about: 'Where things were', of: true, range: true },
  { type: 'todos', name: 'To do', about: 'What is not ticked yet' },
  { type: 'focus', name: 'Mind, body, spirit', about: 'How often each was looked after', range: true },
  { type: 'positivity', name: 'How good it was', about: 'By your own scores', range: true },
  { type: 'text', name: 'Text', about: 'Something to read each time' },
  { type: 'plugin', name: 'Plugin', about: 'One that you have added' },
]
export const widgetOf = (type: WidgetType) => WIDGETS.find((w) => w.type === type) ?? WIDGETS[0]
export const rangeName = (r: Range) => RANGES.find(([id]) => id === r)?.[1] ?? ''

/** What it came to in the times before, each as long as this one. The middle of up to four of them. */
export function usually(ix: Index, of: string, range: Range, start = 1): number | undefined {
  const s = sourceOf(ix, of)
  const [from, to] = rangeOf(range, ix.today, start)
  // The same part of a week or month, or Monday would always look like too little.
  const whole = range === 'this-week' || range === 'last-week' ? 7 : range === 'this-month' || range === 'last-month' ? 28 : range === 'this-year' ? 364 : daysBetween(from, to) + 1
  const first = ix.days[0]
  const all: number[] = []
  for (let i = 1; i <= (whole === 1 ? 14 : 4); i++) {
    const [a, b] = [addDays(from, -whole * i), addDays(to, -whole * i)]
    if (!first || a < first) break
    const v = over(s, a, b)
    if (v !== undefined) all.push(v)
  }
  return all.length ? all.reduce((a, b) => a + b, 0) / all.length : undefined
}

/** What the days were spent on, the most first. */
export function spentOn(ix: Index, from: string, to: string): { tag: string; ms: number }[] {
  const out = new Map<string, number>()
  for (const d of dayRange(from, to)) for (const s of ix.on(d).spans) {
    const x = ix.of(s.tag).find((y) => y.span === s)
    out.set(s.tag, (out.get(s.tag) ?? 0) + (x?.value ?? 0))
  }
  return [...out].map(([tag, ms]) => ({ tag, ms })).sort((a, b) => b.ms - a.ms)
}
