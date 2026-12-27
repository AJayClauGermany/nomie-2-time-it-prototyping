/**
 * Numbers, lengths and times of day as people say them: "seven and a half hours", "quarter to seven", "from two to
 * three fifteen". Works on words, not on characters, so it does not matter how many "um" were in between.
 */
export interface Word {
  /** In small letters, without fillers. */
  w: string
  from: number
  to: number
  /** What stood before it: a comma, the end of a sentence, or nothing. */
  gap: '' | ',' | '.'
  /** Written with a capital letter, as names are. */
  big: boolean
}

const FILLERS = [
  'you know', 'i mean', 'to be honest', 'or so', 'kind of', 'sort of', 'or something', 'i guess', 'i think', "i'd say", 'let me see',
  'um', 'umm', 'uh', 'uhh', 'er', 'erm', 'hmm', 'mm', 'basically', 'honestly', 'literally', 'okay so', 'ok so', 'oh', 'ugh', 'well so', 'maybe', 'roughly', 'probably', 'about', 'approximately', 'like', 'totally', 'actually',
].map((f) => f.split(' ')).sort((a, b) => b.length - a.length)

export function wordsOf(text: string): Word[] {
  const all: Word[] = []
  let last = 0
  for (const m of text.matchAll(/\d{1,2}[:.]\d{2}(?=\s*[ap]\.?m\b|(?![\d:]))|\d+(?:[.,]\d+)?|\b[ap]\.\s?m\b\.?|[\p{L}\p{M}]+(?:['’\-][\p{L}\p{M}]+)*|[%$€£/]/gu)) {
    const between = text.slice(last, m.index)
    const raw = m[0]
    all.push({ w: raw.toLowerCase().replaceAll('’', "'").replace(/^([ap])\.\s?m\.?$/i, '$1m'), from: m.index, to: m.index + raw.length, gap: /[.!?;\n…]/.test(between) ? '.' : /[,:–—()]| - /.test(between) ? ',' : '', big: /^\p{Lu}/u.test(raw) })
    last = m.index + raw.length
  }
  // Hyphens belong to numbers and to names. "forty-five" is two words, "warm-up" is one.
  const words = all.flatMap((x): Word[] => {
    const parts = x.w.split('-')
    if (parts.length !== 2 || !(parts[0] in TENS)) return [x]
    const cut = x.from + parts[0].length
    return [{ ...x, w: parts[0], to: cut }, { ...x, w: parts[1], from: cut + 1, gap: '' }]
  })
  const out: Word[] = []
  let gap: Word['gap'] = ''
  for (let i = 0; i < words.length; ) {
    const f = FILLERS.find((f) => f.every((w, k) => words[i + k]?.w === w && (k === 0 || !words[i + k].gap)))
    // "What do you like" and "about work" mean something. Before an amount or a feeling, they do not.
    const keep = f && ((f[0] === 'like' && ['i', 'you', 'would', "i'd", "don't", 'really', 'looks', 'feels', 'feel', 'felt'].includes(words[i - 1]?.w)) || (f[0] === 'about' && numberAt(words, i + 1) === null && !['half', 'quarter'].includes(words[i + 1]?.w)))
    const g = words[i].gap
    const order = ['', ',', '.']
    gap = order[Math.max(order.indexOf(gap), order.indexOf(g))] as Word['gap']
    if (f && !keep) {
      i += f.length
      continue
    }
    out.push({ ...words[i], gap })
    gap = ''
    i++
  }
  return out
}

const ONES: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 }
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
const ORDER: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8 }

export interface Num {
  n: number
  /** The word behind it. */
  to: number
  /** "a coffee" rather than "one coffee". */
  loose?: boolean
}
/** A number that begins with this word. */
export function numberAt(words: Word[], i: number): Num | null {
  const w = (k: number) => (k === i || !words[k]?.gap ? words[k]?.w : undefined)
  const first = w(i)
  if (first === undefined) return null
  let n: number
  let k = i + 1
  if (/^\d+(?:[.,]\d+)?$/.test(first)) n = Number(first.replace(',', '.'))
  else if (first in ONES) n = ONES[first]
  else if (first in TENS) {
    n = TENS[first]
    const next = w(k)
    if (next !== undefined && next in ONES && ONES[next] > 0 && ONES[next] < 10) (n += ONES[next], k++)
  } else if (first === 'a' && w(k) === 'couple') return { n: 2, to: w(k + 1) === 'of' ? k + 2 : k + 1 }
  else if (first === 'couple') return { n: 2, to: w(k) === 'of' ? k + 1 : k }
  else if (first === 'a' && w(k) === 'few') return { n: 3, to: k + 1 }
  else if (first === 'a' && w(k) === 'hundred') (n = 100, k++)
  else if (first === 'a' || first === 'an') return { n: 1, to: k, loose: true }
  else return null
  if (w(k) === 'hundred') {
    n *= 100
    k++
    const at = w(k) === 'and' ? k + 1 : k
    const rest = words[at] && !words[at].gap && !['a', 'an'].includes(words[at].w) ? numberAt(words, at) : null
    if (rest && rest.n < 100) (n += rest.n, (k = rest.to))
  }
  if (w(k) === 'point' && w(k + 1)! in ONES) (n += ONES[w(k + 1)!] / 10, (k += 2))
  if (w(k) === 'and' && w(k + 1) === 'a' && w(k + 2) === 'half') (n += 0.5, (k += 3))
  return { n, to: k }
}
export const orderOf = (w: string): number | undefined => (Object.hasOwn(ORDER, w) ? ORDER[w] : undefined)

const HOURS = /^(?:h|hr|hrs|hour|hours)$/
const MINUTES = /^(?:m|min|mins|minute|minutes)$/
/** A length in minutes. */
export function lengthAt(words: Word[], i: number): { min: number; to: number } | null {
  const w = (k: number) => (k === i || !words[k]?.gap ? words[k]?.w : undefined)
  const is = (k: number, ...list: string[]) => list.every((x, j) => w(k + j) === x)
  if (is(i, 'half', 'an', 'hour') || is(i, 'half', 'a', 'hour')) return { min: 30, to: i + 3 }
  if (is(i, 'half', 'hour')) return { min: 30, to: i + 2 }
  if (is(i, 'three', 'quarters', 'of', 'an', 'hour')) return { min: 45, to: i + 5 }
  const q = is(i, 'a', 'quarter') ? i + 1 : i
  if (is(q, 'quarter', 'of', 'an', 'hour')) return { min: 15, to: q + 4 }
  const n = numberAt(words, i)
  if (!n) return null
  let k = n.to
  if (HOURS.test(w(k) ?? '')) {
    let min = n.n * 60
    k++
    if (is(k, 'and', 'a', 'half')) return { min: min + 30, to: k + 3 }
    if (is(k, 'and', 'a', 'quarter')) return { min: min + 15, to: k + 3 }
    const at = w(k) === 'and' ? k + 1 : k
    const m = words[at] && !words[at].gap ? numberAt(words, at) : null
    if (m && MINUTES.test(w(m.to) ?? '')) (min += m.n, (k = m.to + 1))
    return { min, to: k }
  }
  return MINUTES.test(w(k) ?? '') ? { min: n.n, to: k + 1 } : null
}

export interface Clock {
  /** Minutes since midnight. Without am or pm it may also be twelve hours later. */
  min: number
  sure: boolean
  to: number
}
/** A time of day. `loose` allows a bare number, which needs an "at" or "until" before it. */
export function clockAt(words: Word[], i: number, loose: boolean): Clock | null {
  const w = (k: number) => (k === i || !words[k]?.gap ? words[k]?.w : undefined)
  const half = (k: number, min: number, clear: boolean): Clock => {
    let to = k
    const m = w(k)
    let sure = clear
    if (m === "o'clock") to++
    const x = w(to)
    const pm = x === 'pm' || (x === 'in' && w(to + 1) === 'the' && ['afternoon', 'evening'].includes(w(to + 2) ?? '')) || (x === 'at' && w(to + 1) === 'night' && min >= 6 * 60)
    const am = x === 'am' || (x === 'in' && w(to + 1) === 'the' && w(to + 2) === 'morning') || (x === 'at' && w(to + 1) === 'night' && min < 6 * 60)
    if (pm || am) {
      to += x === 'in' ? 3 : x === 'at' ? 2 : 1
      sure = true
      min = (min % 720) + (pm ? 720 : 0)
    }
    return { min: min % 1440, sure: sure || min >= 780, to }
  }
  const first = w(i)
  if (first === undefined) return null
  if (first === 'midnight') return { min: 0, sure: true, to: i + 1 }
  if (first === 'noon' || first === 'midday') return { min: 720, sure: true, to: i + 1 }
  const digits = /^(\d{1,2})[:.](\d{2})$/.exec(first)
  if (digits && Number(digits[1]) < 24 && Number(digits[2]) < 60 && (first.includes(':') || loose || /^[ap]m$/.test(w(i + 1) ?? ''))) return half(i + 1, Number(digits[1]) * 60 + Number(digits[2]), first.startsWith('0'))
  const hourAt = (k: number) => {
    const x = words[k]?.gap ? undefined : words[k]?.w
    const n = x === undefined ? undefined : /^\d{1,2}$/.test(x) ? Number(x) : ONES[x]
    return n !== undefined && n >= 1 && n <= 12 ? n : undefined
  }
  const past = first === 'half' && w(i + 1) === 'past' ? 30 : first === 'quarter' && w(i + 1) === 'past' ? 15 : first === 'quarter' && ['to', 'til', 'before'].includes(w(i + 1) ?? '') ? -15 : undefined
  if (past !== undefined) {
    const h = hourAt(i + 2)
    return h === undefined ? null : half(i + 3, (h * 60 + past + 720) % 720 || 720, false)
  }
  const said = first in ONES ? ONES[first] : /^\d{1,2}$/.test(first) ? Number(first) : undefined
  if (said === undefined || said > 23 || (said === 0)) return null
  const next = w(i + 1)
  const minute = next === undefined ? undefined : next === 'oh' ? undefined : numberAt(words, i + 1)
  const isMinute = minute && !minute.loose && minute.n >= 10 && minute.n < 60 && Number.isInteger(minute.n) && said <= 12
  const c = isMinute ? half(minute.to, said * 60 + minute.n, false) : half(i + 1, said * 60, said > 12)
  // "Ten thirty" is a time by itself, "ten" is not. What is counted is not a time either.
  if (isMinute || c.sure || w(i + 1) === "o'clock") return c.min >= 0 && !counted(words, c.to) ? c : null
  return loose && !counted(words, c.to) ? c : null
}
const COUNTED = /^(?:h|hrs?|hours?|m|mins?|minutes?|ml|g|kg|grams?|kilos?|cups?|glass|glasses|slices?|reps?|sets?|times?|people|percent|%|coffees?|more|out|of|days?|weeks?|years?)$/
const counted = (words: Word[], i: number) => !words[i]?.gap && COUNTED.test(words[i]?.w ?? '')
