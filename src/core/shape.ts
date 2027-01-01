/**
 * Takes apart what came from outside and builds it again from what is known here. Nothing else can get through, and
 * nothing in it can trip up what shows it.
 */
export type Check<T> = (x: unknown) => T | undefined
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

export const words = (max: number): Check<string> => (x) => (typeof x === 'string' ? x.slice(0, max) : undefined)
export const like = (r: RegExp): Check<string> => (x) => (typeof x === 'string' && r.test(x) ? x : undefined)
export const count: Check<number> = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined)
export const flag: Check<boolean> = (x) => (typeof x === 'boolean' ? x : undefined)
export const one = <const T>(...all: T[]): Check<T> => (x) => all.find((a) => a === x)
export const either = <A, B>(a: Check<A>, b: Check<B>): Check<A | B> => (x) => a(x) ?? b(x)
/** Whatever in it makes no sense is left out. */
export const list = <T>(of: Check<T>, max = 200): Check<T[]> => (x) => (Array.isArray(x) ? x.slice(0, max).flatMap((i) => { const v = of(i); return v === undefined ? [] : [v] }) : undefined)
/** Nothing at all without what it needs. */
export const shape = <T>(of: { [K in keyof T]-?: Check<NonNullable<T[K]>> }, needs: (keyof T)[] = []): Check<T> => (x) => {
  if (!isRecord(x)) return
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(of)) {
    const v = Object.hasOwn(x, k) ? (of[k as keyof T] as Check<unknown>)(x[k]) : undefined
    if (v !== undefined) out[k] = v
  }
  return needs.every((k) => k in out) ? (out as T) : undefined
}
export const named = <T>(of: Check<T>): Check<Record<string, T>> => (x) => (isRecord(x) ? Object.fromEntries(Object.entries(x).slice(0, 50).flatMap(([k, v]) => { const y = of(v); return y === undefined || k === '__proto__' ? [] : [[k.slice(0, 60), y]] })) : undefined)
