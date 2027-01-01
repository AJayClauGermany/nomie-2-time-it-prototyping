import { convert, unitOf } from './units'
import type { Tracker } from './types'

/**
 * Metric or imperial. What is set up anew follows it. What is there already keeps its unit until someone asks, and then
 * only how it is shown changes: notes stay as they were written.
 */
export type System = 'metric' | 'imperial'
/** What people use in everyday life. Food stays in grams, as on every packet. */
const PAIRS: { metric: string; imperial: string }[] = [
  { metric: 'kg', imperial: 'lb' },
  { metric: 'km', imperial: 'mi' },
  { metric: 'm', imperial: 'ft' },
  { metric: 'cm', imperial: 'in' },
  { metric: 'ml', imperial: 'floz' },
  { metric: 'l', imperial: 'gal' },
  { metric: '°c', imperial: '°f' },
]
const NAMES: Record<string, string> = { floz: 'fl oz', '°c': '°C', '°f': '°F' }
const OTHER: Record<string, string> = { st: 'kg', yd: 'm', pt: 'ml', qt: 'l' }

/** The unit that someone who uses the other system would take. Nothing if theirs has the same. */
export function other(unit: string | undefined, to: System): string | undefined {
  if (!unit) return
  const u = unitOf(unit)
  if (to === 'metric' && OTHER[u]) return OTHER[u]
  const p = PAIRS.find((x) => x[to === 'metric' ? 'imperial' : 'metric'] === u)
  const name = p?.[to]
  return name && (NAMES[name] ?? name)
}
/** The nearest of 1, 2 and 5, and those times ten. */
export function roundStep(n: number): number {
  const ten = 10 ** Math.floor(Math.log10(n))
  const best = [1, 2, 5, 10].reduce((a, b) => (Math.abs(Math.log((b * ten) / n)) < Math.abs(Math.log((a * ten) / n)) ? b : a))
  return Number((best * ten).toPrecision(3))
}

/** A tracker that was written for people who measure in kilograms, for those who do not. */
export function inSystem<T extends Omit<Tracker, 'id'>>(t: T, to: System): T {
  const unit = other(t.unit, to)
  if (!unit || !t.unit) return t
  const as = (n: number) => convert(n, t.unit!, unit)!
  // What a meter shows has no halves.
  const step = t.step === undefined ? undefined : t.math === 'rise' ? t.step : roundStep(as(t.step) - as(0))
  const end = (n: number) => Number((Math.round(Number(as(n).toPrecision(2)) / (step ?? 1)) * (step ?? 1)).toPrecision(6))
  return { ...t, unit, ...(t.min === undefined ? {} : { min: end(t.min) }), ...(t.max === undefined ? {} : { max: end(t.max) }), ...(step === undefined ? {} : { step }) }
}
