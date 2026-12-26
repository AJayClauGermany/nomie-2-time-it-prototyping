import { parseLength } from './time'

/**
 * The note syntax. It is Nomie's, so Nomie's notes can be read as they are, with the stricter rules worked out
 * in Tymeit: a token has to start a word, and a value that cannot be read is reported instead of becoming 0 or 1.
 *
 *   #coffee            counted once
 *   #water(2)          a value; #walk(1.6mile) and #lunch($12) carry a unit
 *   #run(35:00)        a length of time, in milliseconds. `mm:ss` below an hour is not guessed: 35:00 is 35 hours in
 *                      Nomie, so Time It reads `h:mm` and `h:mm:ss`, and also 35m or 1h 5m
 *   #run(7:10-7:45)    from when to when
 *   #mood(good)        a word, for choices
 *   #chips.lays        a kind of chips, see `tree.ts`
 *   #tea(200ml #honey(1tsp))   what it was made of, as deep as it goes
 *   @sam, @office      someone, somewhere or something
 *   +holiday           a context, optionally with days: +holiday(3)
 */
export type Token = {
  type: 'tracker' | 'person' | 'context'
  name: string
  /** Where it sits in the text. */
  from: number
  to: number
  value: Value
  /** What stands in the brackets, without the parts. */
  raw?: string
  /** Trackers, people and contexts in its brackets. Their places are in the same text. */
  parts?: Token[]
}
export type Value =
  | { kind: 'none' }
  | { kind: 'number'; n: number; unit?: string }
  | { kind: 'length'; ms: number }
  | { kind: 'between'; from: number; to: number }
  | { kind: 'word'; word: string }

const NAME = String.raw`[\p{L}\p{N}\p{M}\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}_‍️-]`
const FIRST = String.raw`[\p{L}\p{Extended_Pictographic}_]`
const TOKEN = new RegExp(String.raw`(?<![\p{L}\p{N}_&/#@+])([#@+])(?=${FIRST})(${NAME}+(?:\.(?=${FIRST})${NAME}+)*)`, 'gu')
const NUMBER = /^([$€£¥])?\s*([-−]?(?:\d+(?:\.\d*)?|\.\d+))\s*(fl\.? ?oz|fluid ounces?|[\p{L}%°µ][\p{L}%°µ/\d]*)?$/iu
const BETWEEN = /^(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})$/

export function readValue(raw: string | undefined): Value {
  const s = (raw ?? '').trim()
  if (!s) return { kind: 'none' }
  const between = BETWEEN.exec(s)
  if (between) {
    const [a, b, c, d] = between.slice(1).map(Number)
    if (a < 24 && b < 60 && c < 24 && d < 60) return { kind: 'between', from: a * 60 + b, to: c * 60 + d }
  }
  const number = NUMBER.exec(s)
  if (number) {
    const unit = number[3]?.toLowerCase() ?? number[1]
    const isLength = unit && /^(h|hr|hrs|hours?|m|min|mins|minutes?|s|sec|secs|seconds?)$/.test(unit)
    if (!isLength) return { kind: 'number', n: Number(number[2].replace('−', '-')), ...(unit ? { unit } : {}) }
  }
  if (/[:hms]/.test(s)) {
    const ms = parseLength(s)
    if (ms !== null) return { kind: 'length', ms }
  }
  const sum = arithmetic(s)
  if (sum !== null) return { kind: 'number', n: sum }
  return { kind: 'word', word: s }
}

/** Where the bracket that opens at `from` closes. A value never goes on in the next line. */
function closing(text: string, from: number, until: number): number {
  let deep = 0
  for (let i = from; i < until; i++) {
    const c = text[i]
    if (c === '\n') return -1
    if (c === '(') deep++
    else if (c === ')' && --deep === 0) return i
  }
  return -1
}

export function tokens(text: string, from = 0, until = text.length): Token[] {
  const out: Token[] = []
  const find = new RegExp(TOKEN)
  find.lastIndex = from
  for (let m = find.exec(text); m && m.index < until; m = find.exec(text)) {
    const name = m[2].toLowerCase().replace(/^-+|-+$/g, '')
    if (!name) continue
    let to = m.index + m[0].length
    const end = text[to] === '(' ? closing(text, to, until) : -1
    let raw: string | undefined
    let parts: Token[] = []
    // `#run-` keeps its dash outside the token, and so does "@bob's".
    if (end < 0) to -= m[2].length - m[2].replace(/-+$/, '').length
    else {
      raw = text.slice(to + 1, end)
      if (/[#@+]/.test(raw)) {
        parts = tokens(text, to + 1, end)
        let own = ''
        let at = to + 1
        for (const p of parts) {
          own += text.slice(at, p.from)
          at = p.to
        }
        if (parts.length) raw = (own + text.slice(at, end)).replace(/\s*,(?=\s*(?:,|$))/g, '').replace(/^[\s,]+/, '').replace(/\s{2,}/g, ' ')
      }
      find.lastIndex = to = end + 1
    }
    raw = raw?.trim()
    out.push({
      type: m[1] === '#' ? 'tracker' : m[1] === '@' ? 'person' : 'context',
      name, from: m.index, to, value: readValue(raw), ...(raw ? { raw } : {}), ...(parts.length ? { parts } : {}),
    })
  }
  return out
}

/** All of them, with those inside others. */
export const flat = (list: Token[]): Token[] => list.flatMap((t) => (t.parts ? [t, ...flat(t.parts)] : [t]))

/** The text without its trackers, tidied up. People and context stay, since they are part of the sentence. */
export function prose(text: string): string {
  let out = ''
  let at = 0
  for (const t of tokens(text)) {
    if (t.type !== 'tracker') continue
    out += text.slice(at, t.from)
    at = t.to
  }
  return (out + text.slice(at)).replace(/[ \t]{2,}/g, ' ').replace(/ +([.,!?])/g, '$1').trim()
}

export const toTag = (label: string) =>
  label.trim().toLowerCase().replace(/[^\p{L}\p{N}\p{Extended_Pictographic}]+/gu, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, '_$1')

/** Writes a value back as text. `inside` is what it was made of, already written. */
export function token(tag: string, value?: number | string | null, inside = ''): string {
  const own = value === undefined || value === null ? '' : String(value).replace(/[()\n]/g, ' ').trim()
  const all = [own, inside.trim()].filter(Boolean).join(' ')
  return all ? `#${tag}(${all})` : `#${tag}`
}
/** What is in the brackets of a token, as it was written. */
export const insideOf = (text: string, t: Token) => (t.parts ?? []).map((p) => text.slice(p.from, p.to)).join(' ')

/** + - * / and brackets, nothing else. Null when it is not arithmetic. */
export function arithmetic(text: string, names: (name: string) => number | null = () => null): number | null {
  const parts = text.match(/\d+(?:\.\d+)?|\.\d+|[\p{L}_][\p{L}\p{N}_]*(?:\.[\p{L}_][\p{L}\p{N}_]*)*|[-+*/()]|\S/gu)
  if (!parts) return null
  let i = 0
  const fail = () => {
    throw new SyntaxError('not arithmetic')
  }
  const one = (): number => {
    const p = parts[i++]
    if (p === undefined) return fail()
    if (p === '-') return -one()
    if (p === '(') {
      const v = add()
      return parts[i++] === ')' ? v : fail()
    }
    if (/^[\d.]/.test(p)) {
      const n = Number(p)
      // 8h and 30m are lengths, in hours.
      if (parts[i] === 'h') i++
      else if (parts[i] === 'm') {
        i++
        return n / 60
      }
      return n
    }
    if (/^[\p{L}_]/u.test(p)) return names(p) ?? fail()
    return fail()
  }
  const times = (): number => {
    let v = one()
    while (parts[i] === '*' || parts[i] === '/') v = parts[i++] === '*' ? v * one() : v / one()
    return v
  }
  const add = (): number => {
    let v = times()
    while (parts[i] === '+' || parts[i] === '-') v = parts[i++] === '+' ? v + times() : v - times()
    return v
  }
  try {
    const v = add()
    return i === parts.length && Number.isFinite(v) ? v : null
  } catch {
    return null
  }
}
