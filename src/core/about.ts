import type { Way } from './adding'

/**
 * Values that are not exact. Each is a middle and how far off it may be either way, `by`. The middle is what everything
 * else counts with, so nothing has to know about this. What is done with `by` is decided here and nowhere else:
 *
 * - it is no distribution. "Between 200 and 300" says nothing about which of them is likelier, and nobody is asked
 * - several of them are hardly ever all off in the same direction. So for a sum, they are put together like the sides
 *   of a right angle, as errors are, and not added: three meals of ± 100 are ± 173, not ± 300
 */
export const together = (list: (number | undefined)[]): number | undefined => Math.sqrt(list.reduce<number>((all, x) => all + (x ?? 0) ** 2, 0)) || undefined

/** How far off one number for a day may be. For what is read off a meter it is not worked out: that is read, not guessed. */
export function giveOfDay(way: Exclude<Way, 'rise'>, list: { value: number; by?: number }[]): number | undefined {
  if (!list.some((s) => s.by)) return
  if (way === 'last') return list.at(-1)!.by
  if (way === 'sum') return together(list.map((s) => s.by))
  if (way === 'mean') return together(list.map((s) => s.by))! / list.length
  const pick = way === 'max' ? Math.max : Math.min
  const [at, low, high] = [0, -1, 1].map((k) => pick(...list.map((s) => s.value + k * (s.by ?? 0))))
  return Math.max(high - at, at - low) || undefined
}

/** How far off something worked out from others may be: each is moved by itself, to see what that does. */
export function through(work: (value: (name: string) => number | null) => number | null, value: (name: string) => number | null, by: (name: string) => number | undefined): number | undefined {
  const loose = new Set<string>()
  const n = work((name) => (by(name) && loose.add(name), value(name)))
  if (n === null) return
  return together([...loose].map((name) => {
    const moved = [-1, 1].map((k) => work((x) => {
      const v = value(x)
      return v !== null && x === name ? v + k * by(name)! : v
    }))
    return Math.max(...moved.map((m) => (m === null ? 0 : Math.abs(m - n))))
  }))
}

/**
 * How much a day is worth as evidence, next to an exact one that counts as 1. What matters is not how far off it may be,
 * but how that compares with what is usual from day to day: half an hour either way says little about a night if all of
 * them are alike, and hardly matters if they differ by hours. `by` is taken as a standard deviation. That is more than a
 * range would be if it were always right, but people's ranges are too narrow. Only days worth less are in it.
 */
export function trust(days: ReadonlyMap<string, number>, by: ReadonlyMap<string, number>): Map<string, number> | undefined {
  const loose = [...by].filter(([d]) => days.has(d))
  if (!loose.length) return
  const all = [...days.values()]
  const mean = all.reduce((a, b) => a + b, 0) / all.length
  const usual = all.reduce((a, b) => a + (b - mean) ** 2, 0) / all.length
  return new Map(usual ? loose.map(([d, x]) => [d, usual / (usual + x * x)]) : [])
}

/** "about 300 g", "200 to 300 g" or, if it is exact, "300 g". */
export function loosely(say: (n: number) => string, n: number, by: true | number | undefined): string {
  if (!by) return say(n)
  if (by === true) return `about ${say(n)}`
  const [low, high] = [say(n - by), say(n + by)]
  if (low === high) return `about ${low}`
  // The unit once is enough, but "1 h 10 min" is more than a number and a unit.
  const [a, b] = [low, high].map((s) => /^([-−]?[\d.]+) (\D+)$/.exec(s))
  return `${a && b && a[2] === b[2] ? a[1] : low} to ${high}`
}
/** Where a total may be. More than two digits of how far off it is would say more than is known. */
export function reach(n: number, by: number): [number, number] {
  const step = 10 ** (Math.floor(Math.log10(by)) - 1)
  return [n - by, n + by].map((x) => Number((Math.round(x / step) * step).toPrecision(12))) as [number, number]
}
/** Written so that it is read as the same again. `unit` stands behind it without a space. */
export function written(n: number, by: true | number, unit = ''): string {
  const neat = (x: number) => String(Math.round(x * 1000) / 1000)
  if (by === true) return `~${neat(n)}${unit}`
  const [low, high] = [n - by, n + by]
  return `${neat(low)}${low < 0 ? ' to ' : '-'}${neat(high)}${unit}`
}
