import type { Tracker } from '../core/types'

/** A list is several choices at once. */
export type Answer = number | string | string[] | null

/** What every control gets. They all set the same value, so any of them can be swapped for another. */
export interface InputProps {
  tracker: Tracker
  /** Null until it is touched. Untouched questions are not saved, so a default never passes for an answer. */
  value: Answer
  usual?: number
  set: (value: Answer) => void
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
