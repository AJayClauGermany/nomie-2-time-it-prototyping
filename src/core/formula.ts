/** A formula, taken apart. Text is a name. */
export type Expr = number | string | { op: '+' | '-' | '*' | '/'; a: Expr; b: Expr }
export type Look = (name: string) => number | null

/** + - * / and brackets, nothing else. Null when it is not arithmetic. */
export function parse(text: string): Expr | null {
  const parts = text.match(/\d+(?:\.\d+)?|\.\d+|[\p{L}_][\p{L}\p{N}_]*(?:\.[\p{L}_][\p{L}\p{N}_]*)*|[-+*/()]|\S/gu)
  if (!parts) return null
  let i = 0
  const fail = () => {
    throw new SyntaxError('not arithmetic')
  }
  const one = (): Expr => {
    const p = parts[i++]
    if (p === undefined) return fail()
    if (p === '-') return { op: '-', a: 0, b: one() }
    if (p === '(') {
      const v = add()
      return parts[i++] === ')' ? v : fail()
    }
    if (/^[\d.]/.test(p)) {
      const n = Number(p)
      // A dot alone.
      if (Number.isNaN(n)) return fail()
      // 8h and 30m are lengths, in hours.
      if (parts[i] === 'h') i++
      else if (parts[i] === 'm') {
        i++
        return n / 60
      }
      return n
    }
    return /^[\p{L}_]/u.test(p) ? p : fail()
  }
  const times = (): Expr => {
    let v = one()
    while (parts[i] === '*' || parts[i] === '/') v = { op: parts[i++] as '*' | '/', a: v, b: one() }
    return v
  }
  const add = (): Expr => {
    let v = times()
    while (parts[i] === '+' || parts[i] === '-') v = { op: parts[i++] as '+' | '-', a: v, b: times() }
    return v
  }
  try {
    const v = add()
    return i === parts.length ? v : null
  } catch {
    return null
  }
}

/** Null if a name in it is not known, or if it divides by nothing. */
export function evaluate(e: Expr, look: Look): number | null {
  if (typeof e === 'number') return e
  if (typeof e === 'string') return look(e)
  const [a, b] = [evaluate(e.a, look), evaluate(e.b, look)]
  if (a === null || b === null) return null
  const v = e.op === '+' ? a + b : e.op === '-' ? a - b : e.op === '*' ? a * b : a / b
  return Number.isFinite(v) ? v : null
}

export function arithmetic(text: string, look: Look = () => null): number | null {
  const e = parse(text)
  return e === null ? null : evaluate(e, look)
}

/** The names in it, each as often as it is there. */
export const namesIn = (e: Expr): string[] => (typeof e === 'string' ? [e] : typeof e === 'number' ? [] : [...namesIn(e.a), ...namesIn(e.b)])

/** What `name` has to be for `e` to come to `want`. It must be in there once, and everything else be known. */
export function solve(e: Expr, want: number, name: string, look: Look): number | null {
  if (typeof e === 'number') return null
  if (typeof e === 'string') return want
  const left = namesIn(e.a).includes(name)
  const other = evaluate(left ? e.b : e.a, look)
  if (other === null) return null
  const next = e.op === '+' ? want - other : e.op === '*' ? want / other : e.op === '-' ? (left ? want + other : other - want) : left ? want * other : other / want
  return Number.isFinite(next) ? solve(left ? e.a : e.b, next, name, look) : null
}
