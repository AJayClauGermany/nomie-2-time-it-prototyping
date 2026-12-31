/**
 * Units that belong to a number: `#water(12oz)`. A tracker has one unit, and whatever is written in another becomes
 * that one, so nobody has to know which way to multiply. What was written stays in the note as it was.
 */
type Dimension = 'mass' | 'volume' | 'distance' | 'energy' | 'heat' | 'time'

/** How much of the first unit of its dimension one of it is: grams, millilitres, metres, kilocalories, minutes. */
const TABLE: Record<Exclude<Dimension, 'heat'>, Record<string, number>> = {
  mass: { g: 1, µg: 1e-6, mg: 1e-3, kg: 1000, oz: 28.349523125, lb: 453.59237, st: 6350.29318 },
  // US measures. A cup and a glass are the round ones that labels and recipes use.
  volume: { ml: 1, cl: 10, dl: 100, l: 1000, tsp: 4.92892159375, tbsp: 14.78676478125, floz: 29.5735295625, cup: 240, glass: 250, pt: 473.176473, qt: 946.352946, gal: 3785.411784 },
  distance: { m: 1, mm: 1e-3, cm: 0.01, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 },
  energy: { kcal: 1, kj: 1 / 4.184 },
  time: { min: 1, s: 1 / 60, h: 60 },
}
const HEAT = new Set(['°c', '°f'])
const SAME: Record<string, string> = {
  gram: 'g', gramme: 'g', gr: 'g', milligram: 'mg', microgram: 'µg', mcg: 'µg', μg: 'µg', ug: 'µg', kilo: 'kg', kilogram: 'kg', ounce: 'oz', pound: 'lb', stone: 'st',
  milliliter: 'ml', millilitre: 'ml', centiliter: 'cl', centilitre: 'cl', deciliter: 'dl', decilitre: 'dl', liter: 'l', litre: 'l', teaspoon: 'tsp', tablespoon: 'tbsp', pint: 'pt', quart: 'qt', gallon: 'gal', glasse: 'glass',
  meter: 'm', metre: 'm', millimeter: 'mm', millimetre: 'mm', centimeter: 'cm', centimetre: 'cm', kilometer: 'km', kilometre: 'km', inch: 'in', inche: 'in', foot: 'ft', feet: 'ft', yard: 'yd', mile: 'mi',
  // On packets, a "calorie" is a kilocalorie.
  cal: 'kcal', calorie: 'kcal', kilojoule: 'kj', c: '°c', '°': '°c', celsius: '°c', f: '°f', fahrenheit: '°f',
  minute: 'min', hour: 'h', hr: 'h', second: 's', sec: 's',
}
const WHERE = new Map(Object.entries(TABLE).flatMap(([d, units]) => Object.entries(units).map(([u, n]) => [u, { d: d as Dimension, n }] as const)))

/** One spelling for each unit: "Ounces" and "oz", "slices" and "slice". Unknown ones only lose their plural. */
export function unitOf(text: string): string {
  const s = text.trim().toLowerCase().replace(/^fl(?:uid)?[._ ]*(?:oz|ounces?)$/, 'floz')
  if (WHERE.has(s) || HEAT.has(s)) return s
  const one = s.length > 2 && !s.endsWith('ss') ? s.replace(/s$/, '') : s
  return SAME[s] ?? SAME[one] ?? one
}
export const dimensionOf = (unit: string): Dimension | undefined => (HEAT.has(unitOf(unit)) ? 'heat' : WHERE.get(unitOf(unit))?.d)
/** Whether it says how much, as grams do, or how many, as slices and cups do. */
export const isMeasure = (unit: string) => !['cup', 'glass'].includes(unitOf(unit)) && dimensionOf(unit) !== undefined

/** Grams in a millilitre, for things people weigh and pour. Looked up by any part of a name. */
const WEIGHS: Record<string, number> = {
  water: 1, coffee: 1, tea: 1, espresso: 1, latte: 1.03, milk: 1.03, juice: 1.04, soda: 1.04, cola: 1.04, beer: 1.01, wine: 0.99, broth: 1, soup: 1.02, oil: 0.92, butter: 0.96, honey: 1.42, syrup: 1.33, cream: 1, yogurt: 1.03, yoghurt: 1.03, sugar: 0.85, salt: 1.2, flour: 0.53, rice: 0.85, oats: 0.38,
}
export function densityOf(tag: string): number | undefined {
  // The most specific part that is known: `drink.oat_milk` is milk.
  for (const part of tag.split('.').toReversed()) for (const word of part.split('_').toReversed()) if (Object.hasOwn(WEIGHS, word)) return WEIGHS[word]
}

/** What a person said a slice, a mug or a scoop is. */
export interface Size {
  name: string
  n: number
  unit: string
}
/** One way to say how much of something there is. `tag` is what it counts for, if that is not the thing itself: `fat`. */
export interface Same {
  n: number
  unit?: string
  tag?: string
}
export interface Rules {
  /** Grams in a millilitre. */
  density?: number
  sizes?: Size[]
  same?: Same[]
}

/** The ways to say how much of the thing itself there is. "10 g" are never 10 g of the fat in it, but "300 kcal" can only be one thing. */
export const waysOf = (same: Same[] = []) => same.filter((s): s is Same & { unit: string } => !!s.unit && s.n > 0 && (!s.tag || dimensionOf(s.unit) === 'energy'))
/** How many times what stands on the packet an amount is. Null if there is no way to tell. */
export function share(n: number, unit: string, { same, ...rules }: Rules): number | null {
  // What is printed on it comes before what things usually weigh.
  for (const how of [{ sizes: rules.sizes }, rules]) {
    for (const s of waysOf(same)) {
      const k = convert(n, unit, s.unit, how)
      if (k !== null) return k / s.n
    }
  }
  return null
}

/** The same amount in another unit. Null if there is no way from one to the other. */
export function convert(n: number, from: string, to: string, rules: Rules = {}): number | null {
  const [a, b] = [unitOf(from), unitOf(to)]
  if (a === b) return n
  const own = (u: string) => rules.sizes?.find((s) => unitOf(s.name) === u && s.n > 0 && unitOf(s.unit) !== u)
  const [sa, sb] = [own(a), own(b)]
  const rest = (name: string) => ({ ...rules, sizes: rules.sizes?.filter((s) => unitOf(s.name) !== name) })
  if (sa) return convert(n * sa.n, sa.unit, b, rest(a))
  if (sb) {
    const v = convert(n, a, sb.unit, rest(b))
    return v === null ? null : v / sb.n
  }
  if (HEAT.has(a) && HEAT.has(b)) return a === '°c' ? n * 1.8 + 32 : (n - 32) / 1.8
  // An ounce is a weight, but of something that is poured it means a fluid ounce.
  const x = WHERE.get(a === 'oz' && WHERE.get(b)?.d === 'volume' ? 'floz' : a)
  const y = WHERE.get(b === 'oz' && x?.d === 'volume' ? 'floz' : b)
  if (x && y && x.d === y.d) return (n * x.n) / y.n
  if (rules.same?.length) {
    const [k, one] = [share(n, a, rules), share(1, b, rules)]
    if (k !== null && one) return k / one
  }
  if (!x || !y) return null
  if (!rules.density) return null
  if (x.d === 'mass' && y.d === 'volume') return (n * x.n) / rules.density / y.n
  if (x.d === 'volume' && y.d === 'mass') return (n * x.n * rules.density) / y.n
  return null
}

/** Three digits are as exact as anybody measures. */
export const neat = (n: number) => (Math.abs(n) >= 100 ? Math.round(n) : Number(n.toPrecision(3)))
const NAMES: Record<string, string> = { floz: 'fl oz', '°c': '°C', '°f': '°F', kj: 'kJ' }
/** A number with its unit, as people write it. */
export function amount(n: number, unit?: string): string {
  const v = String(Math.round(n * 100) / 100)
  if (!unit) return v
  return /^[$€£¥]$/.test(unit) ? unit + v : unit === '%' || unit === '×' ? v + unit : `${v} ${NAMES[unit] ?? unit}`
}
/** The same for what is counted, whichever way its unit was written: "1 cookie", "2 servings". */
export function counted(n: number, unit: string): string {
  if (isMeasure(unit) || !/^\p{L}+$/u.test(unit)) return amount(n, unit)
  const one = unitOf(unit)
  return amount(n, n === 1 ? one : one + (/(?:s|x|z|ch|sh)$/.test(one) ? 'es' : 's'))
}
