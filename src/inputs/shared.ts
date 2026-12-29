import type { Tracker } from '../core/types'

/** Somewhere around `n`: roughly, or by so much either way. */
export interface Loose {
  n: number
  by: true | number
}
/** A list is several choices at once. */
export type Answer = number | string | string[] | Loose | null
/** What a single control can show and set. What is not exact is up to `Amount.svelte`. */
export type Exact = Exclude<Answer, Loose>
export const isLoose = (v: Answer | undefined): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v)

/** What every control gets. They all set the same value, so any of them can be swapped for another. */
export interface InputProps {
  tracker: Tracker
  /** Null until it is touched. Untouched questions are not saved, so a default never passes for an answer. */
  value: Exact
  usual?: number
  set: (value: Exact) => void
}

export function bounds(t: Tracker) {
  const min = t.min ?? (t.type === 'range' ? 1 : 0)
  const max = t.max ?? (t.type === 'range' ? 10 : 100)
  const step = t.step || 1
  return { min, max: Math.max(max, min + step), step }
}
export const steps = (t: Tracker) => {
  const { min, max, step } = bounds(t)
  return Array.from({ length: Math.floor((max - min) / step + 1e-9) + 1 }, (_, i) => round(min + i * step))
}
export const round = (n: number) => Math.round(n * 1000) / 1000
export const snap = (n: number, t: Tracker) => {
  const { min, max, step } = bounds(t)
  return round(Math.min(max, Math.max(min, min + Math.round((n - min) / step) * step)))
}
