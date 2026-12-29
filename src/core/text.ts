import { parseLength, readLength } from './time'

/**
 * The note syntax. It is Nomie's, so Nomie's notes can be read as they are, with the stricter rules worked out
 * in Tymeit: a token has to start a word, and a value that cannot be read is reported instead of becoming 0 or 1.
 *
 *   #coffee            counted once
 *   #water(2)          a value; #walk(1.6mile) and #lunch($12) carry a unit
 *   #run(35:00)        a length of time, in milliseconds: `h:mm`, `h:mm:ss.s`, 35m, 1h 5m, 2d 3h. From 24 on, the
 *                      first of two parts is minutes. (In Nomie, 35:00 is 35 hours. See `readValue`.)
 *   #run(7:10-7:45)    from when to when, also as 10pm-6am
 *   #meds(8am)         when it was, also as `at 8:15`
 *   #pages(~30)        roughly. (3-5), (4±1) and (-2 to 3) are somewhere in between, see `about.ts`
 *   #pushups(3x8)      24 of them
 *   #run(5km 28:00)    several at once, which become parts when it is saved, see `brackets.ts`
 *   #mood(good)        a word, for choices
 *   #chips.lays        a kind of chips, see `tree.ts`
 *   #tea(200ml #honey(1tsp))   what it was made of, as deep as it goes
 *   @sam, @office      someone, somewhere or something
 *   +holiday           what is going on, also for days: +holiday(3), (until friday), (start), see `contexts.ts`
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
  /** `about`: only roughly, or by so much either way if it says `by`. `times`: it was written as so many times something. */
  | { kind: 'number'; n: number; unit?: string; about?: true; by?: number; times?: number }
  | { kind: 'length'; ms: number; about?: true; by?: number; times?: number }
  | { kind: 'between'; from: number; to: number }
  /** A time of day, in minutes. */
  | { kind: 'clock'; minute: number }
  | { kind: 'word'; word: string }

const NAME = String.raw`[\p{L}\p{N}\p{M}\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}_‍️-]`
const FIRST = String.raw`[\p{L}\p{Extended_Pictographic}_]`
const TOKEN = new RegExp(String.raw`(?<![\p{L}\p{N}_&/#@+])([#@+])(?=${FIRST})(${NAME}+(?:\.(?=${FIRST})${NAME}+)*)`, 'gu')
const NUMBER = /^([$€£¥])?\s*([-−]?(?:\d+(?:\.\d*)?|\.\d+))\s*(fl\.? ?oz|fluid ounces?|[\p{L}%°µ][\p{L}%°µ/\d]*)?$/iu
const BETWEEN = /^(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})$/

const N = String.raw`(?:\d[\d.,]*\d|\d|\.\d+)`
const UNIT = String.raw`(?:fl\.? ?oz|fluid ounces?|[\p{L}%°µ$€£¥][\p{L}%°µ/\d]*)`
const RANGE = new RegExp(String.raw`^([$€£¥])?\s*(${N})\s*(${UNIT})?\s*(?:-|–|to)\s*[$€£¥]?(${N})\s*(${UNIT})?$`, 'iu')
/** Below zero, a dash cannot say it. */
const FROM_TO = new RegExp(String.raw`^([$€£¥])?\s*([-−]?${N})\s*(${UNIT})?\s+to\s+[$€£¥]?([-−]?${N})\s*(${UNIT})?$`, 'iu')
const GIVE = /^(.+?)\s*(?:±|\+\/[-−])\s*(.+)$/
const ONE = new RegExp(String.raw`^([$€£¥])?\s*([-−]?${N})\s*(${UNIT})?$`, 'iu')
const SPAN = /^(\d{1,2})(?::(\d{2}))?\s*([ap])?\.?m?\.?\s*[-–]\s*(\d{1,2})(?::(\d{2}))?\s*([ap])?\.?m?\.?$/i

/** "1,500" is a thousand and a half, "1,5" is one and a half. */
export function readNumber(text: string): number {
  const s = text.replace('−', '-')
  if (/^-?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(s)) return Number(s.replaceAll(',', ''))
  return /^-?(\d+([.,]\d*)?|[.,]\d+)$/.test(s) ? Number(s.replace(',', '.')) : NaN
}
const minuteAt = (h: string, m: string | undefined, half: string) => ((Number(h) % 12) + (half.toLowerCase() === 'p' ? 12 : 0)) * 60 + Number(m ?? 0)

/** Without the noise that calculating with fractions leaves behind. */
const clean = (n: number) => Number(n.toPrecision(12))

/** What people write that Nomie does not know. Undefined if it is none of that. */
function shorthand(s: string): Value | undefined {
  // Dates would be taken for a subtraction.
  if (/^\d{4}-\d\d?-\d\d?$|^\d\d?([./])\d\d?\1\d{2,4}$/.test(s)) return { kind: 'word', word: s }
  const span = /[ap]\.?m/i.test(s) && SPAN.exec(s)
  if (span && [span[1], span[4]].every((h) => Number(h) >= 1 && Number(h) <= 12) && Number(span[2] ?? 0) < 60 && Number(span[5] ?? 0) < 60) {
    // "11-1pm" says only once which half of the day it is. The other is whichever makes it shorter.
    const [from, to] = [[span[1], span[2], span[3]], [span[4], span[5], span[6]]].map(([h, m, half]) => (half ? [half] : ['a', 'p']).map((x) => minuteAt(h, m, x)))
    const long = ([a, b]: number[]) => (b - a + 1440) % 1440 || 1440
    const [a, b] = from.flatMap((a) => to.map((b) => [a, b])).sort((x, y) => long(x) - long(y))[0]
    return { kind: 'between', from: a, to: b }
  }
  const clock = /^(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?$/i.exec(s)
  if (clock && Number(clock[1]) >= 1 && Number(clock[1]) <= 12 && Number(clock[2] ?? 0) < 60) return { kind: 'clock', minute: minuteAt(clock[1], clock[2], clock[3]) }
  const at = /^at\s+(\d{1,2})(?::(\d{2}))?$/i.exec(s)
  if (at && Number(at[1]) < 24 && Number(at[2] ?? 0) < 60) return { kind: 'clock', minute: Number(at[1]) * 60 + Number(at[2] ?? 0) }

  // `3 days` and `450ms` may count something, and stay numbers with a unit.
  const give = GIVE.exec(s)
  if (give) {
    const [u, w] = [give[1], give[2]].map((x) => (/[\p{L}%°$€£¥:]/u.test(x) ? (ONE.exec(x)?.[3] ?? '') : undefined))
    // "300 ± 50 g" and "300 g ± 50" say the unit once for both.
    const v = readValue(give[1] + (u === undefined ? (w ?? '') : ''))
    const by = readValue(give[2] + (w === undefined ? (u ?? '') : ''))
    if (v.kind === 'number' && by.kind === 'number' && by.n > 0 && (!by.unit || by.unit === v.unit)) return { ...v, about: true, by: by.n }
    if (v.kind === 'length' && by.kind === 'length' && by.ms > 0) return { ...v, about: true, by: by.ms }
  }
  if (/\d/.test(s) && /[:hms]/i.test(s) && !/^[\d.]+\s*(d|days?|ms)$/i.test(s)) {
    const ms = readLength(s)
    if (ms !== null) return { kind: 'length', ms }
  }
  const about = /^(?:~|≈|(?:about|around|roughly)\s)\s*(.+)$/i.exec(s)?.[1] ?? /^(.*\d.*?)\s*\?$/.exec(s)?.[1]
  if (about) {
    const v = readValue(about)
    if (v.kind === 'number' || v.kind === 'length') return { ...v, about: true }
  }
  const range = RANGE.exec(s) ?? FROM_TO.exec(s)
  if (range) {
    const [a, b] = [readNumber(range[2]), readNumber(range[4])]
    const [u, w] = [range[3], range[5]]
    // "3x2-4" is three times something, and not from 3 to 4.
    if (a < b && !/^[x×]\d/i.test(u ?? '') && (!u || !w || u.toLowerCase() === w.toLowerCase())) {
      const at = (n: number) => readValue(`${range[1] ?? ''}${clean(n)}${w ?? u ?? ''}`)
      const [v, top] = [at((a + b) / 2), at(b)]
      if (v.kind === 'number' && top.kind === 'number') return { ...v, about: true, by: clean(top.n - v.n) }
      if (v.kind === 'length' && top.kind === 'length') return { ...v, about: true, by: top.ms - v.ms }
    }
  }
  const times = /^(\d+)\s*[x×]\s*(\d.*)$/i.exec(s)
  if (times) {
    const [k, v] = [Number(times[1]), readValue(times[2])]
    const by = 'by' in v && v.by !== undefined ? { by: k * v.by } : {}
    if (v.kind === 'number') return { ...v, n: k * v.n, ...by, times: k }
    if (v.kind === 'length') return { ...v, ms: k * v.ms, ...by, times: k }
  }
  const one = ONE.exec(s)
  if (one && (one[2].includes(',') || /[$€£¥]/.test(one[3] ?? ''))) {
    const n = readNumber(one[2])
    const unit = one[3]?.toLowerCase() ?? one[1]
    if (Number.isFinite(n)) return { kind: 'number', n, ...(unit ? { unit } : {}) }
  }
}

/** `nomie` reads it the way Nomie would, for what was written there. */
export function readValue(raw: string | undefined, nomie = false): Value {
  const s = (raw ?? '').trim()
  if (!s) return { kind: 'none' }
  const short = nomie ? undefined : shorthand(s)
  if (short) return short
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
