import { evaluate, namesIn, solve, type Expr } from './formula'
import type { Give } from './types'

/** `name` is always what `is` comes to: `caffeine = grounds * 10`. */
/** The formulas that counted at a moment. */
export const givesAt = (gives: Give[] = [], at = Infinity) => gives.filter((g) => (g.from ?? -Infinity) <= at && (g.until === undefined || at < g.until))
/** Puts another formula in the place of one, or none. With `old`, what was logged with it is worked out again too. */
export function regive(gives: Give[], g: Give, formula: string | undefined, now: number, old: boolean): Give[] | undefined {
  const next = gives.flatMap((x): Give[] => (x !== g ? [x] : [...(old ? [] : [{ ...g, until: now }]), ...(formula ? [old ? { ...g, formula } : { tag: g.tag, formula, from: now }] : [])]))
  return next.length ? next : undefined
}
/** Lets go of one that was kept: the one that came after it, if any, counts for that time as well. */
export function ungive(gives: Give[], g: Give): Give[] | undefined {
  const next = gives.filter((x) => x !== g).map((x) => {
    if (x.tag !== g.tag || x.from !== g.until) return x
    const { from: _f, ...rest } = x
    return g.from === undefined ? rest : { ...rest, from: g.from }
  })
  return next.length ? next : undefined
}

export interface Rule {
  name: string
  is: Expr
}

/**
 * Works out whatever can be, from whatever is known. A rule works in every direction: with `caffeine = grounds * 10`,
 * the grounds follow from the caffeine too, and `speed = distance / time` gives the third from any two.
 *
 * - what is known stays as it is, also where a rule says otherwise. Someone read it off something
 * - where several rules lead to the same, the first one counts
 * - `guesses` are only used for what does not follow from anything, one after the other
 * - backwards, nothing comes out below zero: there are no −3 g of protein, only numbers that do not fit together
 */
export function derive(rules: readonly Rule[], known: ReadonlyMap<string, number>, guesses: readonly (readonly [string, number])[] = []): Map<string, number> {
  const out = new Map(known)
  const look = (name: string) => out.get(name) ?? null
  const settle = () => {
    for (let more = true; more; ) {
      more = false
      for (const { name, is } of rules) {
        let to = name
        let v: number | null = null
        if (!out.has(name)) v = evaluate(is, look)
        else {
          const open = namesIn(is).filter((x) => !out.has(x))
          if (open.length !== 1) continue
          to = open[0]
          v = solve(is, out.get(name)!, to, look)
          if (v !== null && v < 0) v = null
        }
        if (v === null) continue
        out.set(to, v)
        more = true
      }
    }
  }
  settle()
  for (const [name, n] of guesses) {
    if (out.has(name)) continue
    out.set(name, n)
    settle()
  }
  return out
}
