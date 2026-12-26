import type { Value } from './text'
import { MIN } from './time'
import type { Tracker } from './types'
import { convert, densityOf, dimensionOf, isMeasure, type Rules } from './units'

export const rulesOf = (t: Pick<Tracker, 'tag' | 'density' | 'sizes'>): Rules => ({ density: t.density ?? densityOf(t.tag), sizes: t.sizes })

/**
 * What a written value comes to in the unit of its tracker. Null when there is no way there, such as from kilograms to
 * minutes: a sum with such a number in it would be wrong, so it is left out, and the note says so.
 */
export function worth(v: Value, raw: string | undefined, t: Tracker | undefined, at = Infinity): number | null {
  const unit = t?.unit
  if (v.kind === 'length') {
    if (!unit || t?.type === 'timer') return v.ms
    // "500m" is read as minutes, except by something that is measured in kilometres.
    const metres = /^(\d+(?:[.,]\d+)?)\s*m$/i.exec(raw ?? '')
    if (metres && dimensionOf(unit) === 'distance') return convert(Number(metres[1].replace(',', '.')), 'm', unit)
    return convert(v.ms / MIN, 'min', unit) ?? v.ms
  }
  if (v.kind !== 'number') return 1
  // Before the unit was changed, numbers without one meant the old one.
  const from = v.unit ?? t?.was?.find((w) => at < w.until)?.unit
  if (!from) return v.n
  // "One coffee of 250 ml" is one coffee, not 250.
  if (!unit) return t?.type === 'tick' && isMeasure(from) ? 1 : v.n
  const n = convert(v.n, from, unit, t && rulesOf(t))
  // Ten “reps” of something counted in “times” are ten. Two “scoops” of something in grams could be anything.
  return n ?? (isMeasure(from) || isMeasure(unit) ? null : v.n)
}
