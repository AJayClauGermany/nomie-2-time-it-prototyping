import type { Stop, Tracker } from './types'

/** Words along a scale. They say what a number means, and never change it. */
export interface Placed {
  label: string
  /** 0 to 1, from the low end. */
  share: number
  /** The value it stands for, which may lie between two steps. */
  value: number
}

const ends = (t: Pick<Tracker, 'type' | 'min' | 'max'>) => {
  const min = t.min ?? (t.type === 'range' ? 1 : 0)
  return { min, max: Math.max(t.max ?? (t.type === 'range' ? 10 : 100), min + 1e-9) }
}

/** The words between the two ends, in order. A share of the scale moves along when its ends change, a value stays. */
export function placed(t: Pick<Tracker, 'type' | 'min' | 'max' | 'stops'>): Placed[] {
  const { min, max } = ends(t)
  return (t.stops ?? [])
    .map((s) => ({ label: s.label, value: s.pct ? min + (s.at / 100) * (max - min) : s.at }))
    .map((s) => ({ ...s, share: (s.value - min) / (max - min) }))
    .filter((s) => s.label && s.share >= 0 && s.share <= 1)
    .sort((a, b) => a.share - b.share)
}

/** The word for a value: the one that is nearest, if it is no more than half a step away. */
export function wordFor(t: Pick<Tracker, 'type' | 'min' | 'max' | 'step' | 'stops' | 'minLabel' | 'maxLabel'>, n: number): string | undefined {
  if (t.type !== 'range') return
  const { min, max } = ends(t)
  const all = [...placed(t), ...(t.minLabel ? [{ label: t.minLabel, value: min }] : []), ...(t.maxLabel ? [{ label: t.maxLabel, value: max }] : [])]
  const near = all.sort((a, b) => Math.abs(a.value - n) - Math.abs(b.value - n))[0]
  return near && Math.abs(near.value - n) <= (t.step || 1) / 2 + 1e-9 ? near.label : undefined
}

/** The other way round: what "great" is on a scale that ends there. */
export function valueFor(t: Pick<Tracker, 'type' | 'min' | 'max' | 'stops' | 'minLabel' | 'maxLabel'>, word: string): number | undefined {
  const { min, max } = ends(t)
  const all = [...placed(t), ...(t.minLabel ? [{ label: t.minLabel, value: min }] : []), ...(t.maxLabel ? [{ label: t.maxLabel, value: max }] : [])]
  return all.find((x) => x.label.toLowerCase() === word.trim().toLowerCase())?.value
}

/** "50%" is a share of the scale, "3" a value on it. */
export function readStop(at: string, label: string): Stop | undefined {
  const m = /^\s*(-?\d+(?:[.,]\d+)?)\s*(%?)\s*$/.exec(at)
  if (!m || !label.trim()) return
  const n = Number(m[1].replace(',', '.'))
  if (m[2] && (n < 0 || n > 100)) return
  return { at: n, ...(m[2] ? { pct: true } : {}), label: label.trim() }
}
