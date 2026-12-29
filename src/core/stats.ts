/** Small-sample statistics for one person's data: ranks and medians, so that one odd day changes little. */
export const sum = (x: number[]) => x.reduce((a, b) => a + b, 0)
export const mean = (x: number[]) => (x.length ? sum(x) / x.length : NaN)

export function quantile(x: number[], q: number): number {
  if (!x.length) return NaN
  const s = x.toSorted((a, b) => a - b)
  const i = (s.length - 1) * q
  const lo = Math.floor(i)
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo)
}
export const median = (x: number[]) => quantile(x, 0.5)

export function ranks(x: number[]): number[] {
  const order = x.map((_, i) => i).sort((a, b) => x[a] - x[b])
  const out = new Array<number>(x.length)
  for (let i = 0; i < order.length; ) {
    let j = i
    while (j + 1 < order.length && x[order[j + 1]] === x[order[i]]) j++
    for (let k = i; k <= j; k++) out[order[k]] = (i + j) / 2 + 1
    i = j + 1
  }
  return out
}

/** `n` pairs, starting at different places. No copies, since this runs thousands of times. */
function correlation(x: number[], y: number[], fromX: number, fromY: number, n: number): number {
  let mx = 0
  let my = 0
  for (let i = 0; i < n; i++) {
    mx += x[fromX + i]
    my += y[fromY + i]
  }
  mx /= n
  my /= n
  let xy = 0
  let xx = 0
  let yy = 0
  for (let i = 0; i < n; i++) {
    const dx = x[fromX + i] - mx
    const dy = y[fromY + i] - my
    xy += dx * dy
    xx += dx * dx
    yy += dy * dy
  }
  return xx && yy ? xy / Math.sqrt(xx * yy) : 0
}
export const pearson = (x: number[], y: number[]) => correlation(x, y, 0, 0, x.length)
/** The same, with some pairs counting less. */
function weighed(x: number[], y: number[], w: number[]): number {
  const all = sum(w)
  const [mx, my] = [x, y].map((v) => v.reduce((a, q, i) => a + q * w[i], 0) / all)
  let [xy, xx, yy] = [0, 0, 0]
  for (let i = 0; i < x.length; i++) {
    const [dx, dy] = [x[i] - mx, y[i] - my]
    xy += w[i] * dx * dy
    xx += w[i] * dx * dx
    yy += w[i] * dy * dy
  }
  return xx && yy ? xy / Math.sqrt(xx * yy) : 0
}

/** How much a series resembles itself `lag` steps later. */
export const echo = (x: number[], lag = 1) => (x.length > lag + 3 ? correlation(x, x, 0, lag, x.length - lag) : 0)

/** Chance of a value at least this far from 0 on a normal curve, both sides (Abramowitz & Stegun 7.1.26). */
export function twoSided(z: number): number {
  const x = Math.abs(z) / Math.SQRT2
  const t = 1 / (1 + 0.3275911 * x)
  return Math.min(1, t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x))
}

/**
 * Rank correlation and how surprising it is. Good and bad stretches last for days, so neighbouring days are not
 * separate evidence. The number of days is reduced to what they are worth before judging (Bartlett's formula).
 * Without that, two unrelated but slowly changing things look connected far too often.
 *
 * With `group` (small whole numbers), only differences inside each group count. Weekends change almost everything, so without it most
 * things would seem connected through them.
 *
 * With `trust` (up to 1 for each), some days count less. They are worth less in the comparison, and all of them together
 * are only as many days as their trust adds up to. So estimates alone can still show something, but it takes more of them.
 */
export function relation(x: number[], y: number[], group?: number[], trust?: number[]): { r: number; p: number; n: number; worth: number } {
  const n = x.length
  const within = (v: number[]) => {
    const r = ranks(v)
    if (!group) return r
    const total: number[] = []
    const count: number[] = []
    group.forEach((g, i) => {
      const w = trust ? trust[i] : 1
      total[g] = (total[g] ?? 0) + r[i] * w
      count[g] = (count[g] ?? 0) + w
    })
    return r.map((q, i) => q - total[group[i]] / count[group[i]])
  }
  const rx = within(x)
  const ry = within(y)
  const r = trust ? weighed(rx, ry, trust) : pearson(rx, ry)
  let shared = 0
  for (let k = 1; k <= Math.min(7, Math.floor(n / 4)); k++) shared += (1 - k / n) * echo(rx, k) * echo(ry, k)
  const worth = Math.max(3.5, Math.min(n, n / Math.max(0.2, 1 + 2 * shared)) * (trust ? sum(trust) / n : 1))
  const z = Math.atanh(Math.max(-0.999999, Math.min(0.999999, r))) * Math.sqrt((worth - 3) / 1.06)
  return { r, p: twoSided(z), n, worth }
}

/**
 * How surprising it is that some days were different, when those days come in stretches. `relation` takes the difference
 * itself for days being alike, so between a few stretches it never finds any. Here, only what is left within each side
 * counts as that, and never less than `ALIKE`: a week or two is too short to show how alike its days are.
 *
 * In simulations with two stretches of a week on each side, nothing there was called something at p < 0.005 in up to 0.4%
 * of cases, and in 3% if days were very much alike. One and a half standard deviations were found in 4 out of 10.
 *
 * `trust` is the same as for `relation`.
 */
const ALIKE = 0.45
export function differs(there: boolean[], y: number[], group: number[], trust?: number[]): number {
  const n = y.length
  const less = (v: number[], by: (i: number) => number) => {
    const sums = new Map<number, [total: number, count: number]>()
    v.forEach((q, i) => {
      const s = sums.get(by(i)) ?? [0, 0]
      const w = trust ? trust[i] : 1
      sums.set(by(i), [s[0] + q * w, s[1] + w])
    })
    return v.map((q, i) => q - sums.get(by(i))![0] / sums.get(by(i))![1])
  }
  const x = less(there.map(Number), (i) => group[i])
  const r = less(ranks(y), (i) => group[i])
  const alike = (v: number[], lag: number) => {
    const all = v.reduce((a, q) => a + q * q, 0)
    return all ? v.reduce((a, q, i) => a + (i + lag < n ? q * v[i + lag] : 0), 0) / all : 0
  }
  // Taking out averages makes neighbours look less alike than they are, which the second part makes up for.
  const next = Math.max(ALIKE, Math.min(0.9, alike(less(r, (i) => Number(there[i])), 1) + 3 / n))
  let shared = 0
  for (let k = 1; k <= Math.min(7, Math.floor(n / 3)); k++) shared += (1 - k / n) * alike(x, k) * next ** k
  const worth = Math.max(3.5, Math.min(n, n / Math.max(0.2, 1 + 2 * shared)) * (trust ? sum(trust) / n : 1))
  return twoSided(Math.atanh(Math.max(-0.999999, Math.min(0.999999, trust ? weighed(x, r, trust) : pearson(x, r)))) * Math.sqrt((worth - 3) / 1.06))
}

/**
 * Looking at many pairs finds some by chance. Benjamini–Hochberg: the largest set in which at most a share `q` is
 * expected to be chance. Returns the adjusted value for each.
 */
export function adjust(ps: number[]): number[] {
  const order = ps.map((p, i) => [p, i] as const).sort((a, b) => b[0] - a[0])
  const out = new Array<number>(ps.length)
  let min = 1
  order.forEach(([p, i], k) => {
    min = Math.min(min, (p * ps.length) / (ps.length - k))
    out[i] = min
  })
  return out
}

/** Repeatable randomness, for demo data and resampling. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Difference between two medians, with the range it plausibly lies in (90 %, by resampling). With `trust` for each side,
 * days that count less are drawn less often, and only as many are drawn as all of them are worth, so the range is wider.
 */
export function shift(before: number[], after: number[], trust?: [before: number[], after: number[]], seed = 1): { by: number; low: number; high: number } {
  const by = median(after) - median(before)
  if (before.length < 4 || after.length < 4) return { by, low: -Infinity, high: Infinity }
  const random = seeded(seed)
  const pick = (x: number[]) => x.map(() => x[Math.floor(random() * x.length)])
  const some = (x: number[], w: number[]) => {
    let all = 0
    const upTo = w.map((q) => (all += q))
    return () => Array.from({ length: Math.max(3, Math.round(all)) }, () => {
      const at = random() * all
      return x[Math.max(0, upTo.findIndex((u) => u > at))]
    })
  }
  const [b, a] = trust ? [some(before, trust[0]), some(after, trust[1])] : [() => pick(before), () => pick(after)]
  const all = Array.from({ length: 400 }, () => median(a()) - median(b()))
  return { by, low: quantile(all, 0.05), high: quantile(all, 0.95) }
}
