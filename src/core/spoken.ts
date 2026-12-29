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
  /** Said not to be exact by what stood before it, as in "about seven". */
  about?: true
  /** The same by what came after it: "seven or so", "sevenish". */
  ish?: true
  /** Tied to the number before it by a dash: 6-7. */
  dash?: true
}

const FILLERS = [
  'you know', 'i mean', 'to be honest', 'or so', 'kind of', 'sort of', 'or something', 'i guess', 'i think', "i'd say", 'let me see',
  'um', 'umm', 'uh', 'uhh', 'er', 'erm', 'hmm', 'mm', 'basically', 'honestly', 'literally', 'okay so', 'ok so', 'oh', 'ugh', 'well so', 'maybe', 'roughly', 'probably', 'about', 'approximately', 'like', 'totally', 'actually',
  'approx', 'ish', 'or thereabouts', 'more or less', 'give or take', 'plus or minus',
].map((f) => f.split(' ')).sort((a, b) => b.length - a.length)
/** Fillers that say something about the number next to them, although nobody would write them down. */
const BEFORE = new Set(['about', 'roughly', 'approximately', 'approx', 'like', 'maybe', 'probably', 'i think', 'i guess', "i'd say", 'more or less'])
const AFTER = new Set(['or so', 'or something', 'or thereabouts', 'more or less', 'give or take', 'plus or minus', 'ish'])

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
  const words = all.flatMap((x, i): Word[] => {
    // "6-7" and "6 – 7", but not "2026-06-15".
    if (i && /^\d/.test(x.w) && /^\d/.test(all[i - 1].w) && /^\s*[-–—]\s*$/.test(text.slice(all[i - 1].to, x.from))) return [{ ...x, gap: '', dash: true }]
    const near = /^(\p{L}+?)-?ish$/u.exec(x.w)?.[1]
    if (near && (near in ONES || near in TENS || HOURS.test(near) || MINUTES.test(near))) return [{ ...x, w: near, ish: true }]
    const parts = x.w.split('-')
    if (parts.length !== 2 || !(parts[0] in TENS)) return [x]
    const cut = x.from + parts[0].length
    return [{ ...x, w: parts[0], to: cut }, { ...x, w: parts[1], from: cut + 1, gap: '' }]
  })
  const out: Word[] = []
  let gap: Word['gap'] = ''
  let about = false
  for (let i = 0; i < words.length; ) {
    const f = FILLERS.find((f) => f.every((w, k) => words[i + k]?.w === w && (k === 0 || !words[i + k].gap)))
    // "What do you like" and "about work" mean something. Before an amount or a feeling, they do not.
    const keep = f && ((f[0] === 'like' && ['i', 'you', 'would', "i'd", "don't", 'really', 'looks', 'feels', 'feel', 'felt'].includes(words[i - 1]?.w)) || (f[0] === 'about' && numberAt(words, i + 1) === null && !['half', 'quarter'].includes(words[i + 1]?.w)) || (GIVE.has(f.join(' ')) && (numberAt(words, i + 3) || lengthAt(words, i + 3))))
    const g = words[i].gap
    const order = ['', ',', '.']
    gap = order[Math.max(order.indexOf(gap), order.indexOf(g))] as Word['gap']
    if (f && !keep) {
      const said = f.join(' ')
      if (AFTER.has(said) && g !== '.' && out.length) out.at(-1)!.ish = true
      i += f.length
      about = (about || BEFORE.has(said)) && !words[i]?.gap
      continue
    }
    out.push({ ...words[i], gap, ...(about ? { about } : {}) })
    gap = ''
    about = false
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
  /** "A few" is no number. "A couple" is one when things are counted, but not of hours. */
  vague?: 'few' | 'couple'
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
  } else if (first === 'a' && w(k) === 'couple') return { n: 2, to: w(k + 1) === 'of' ? k + 2 : k + 1, vague: 'couple' }
  else if (first === 'couple') return { n: 2, to: w(k) === 'of' ? k + 1 : k, vague: 'couple' }
  else if (first === 'a' && w(k) === 'few') return { n: 3, to: k + 1, vague: 'few' }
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

const GIVE = new Set(['give or take', 'plus or minus'])
/** Not a filler, but says the same. */
const NEARLY = new Set(['around', 'almost', 'nearly', 'barely'])
/** Whether what is said from `i` up to `j` was said not to be exact. */
export function isAbout(words: Word[], i: number, j: number): boolean {
  const n = numberAt(words, i)
  const long = lengthAt(words, i)
  // "A coffee" and "maybe one" are one.
  if (!long && (!n || n.loose || n.n <= 1)) return false
  if (words[i].about || n?.vague === 'few' || (long && n?.vague)) return true
  if (!words[i].gap) {
    const [before, first] = [words[i - 1]?.w ?? '', words[i - 2]?.w]
    if (NEARLY.has(before) || (first === 'close' && before === 'to') || (first === 'at' && before === 'least') || (['more', 'less'].includes(first) && before === 'than')) return true
    // One can also talk over two coffees.
    if (['over', 'under'].includes(before) && (long || n!.n >= 10)) return true
  }
  // "Two cups of coffee or so": it may stand behind what is counted.
  const end = Math.min(words.length, j + (words[j + 1]?.w === 'of' ? 3 : 2))
  for (let k = i; k < end; k++) {
    if (k >= j && (words[k].gap || numberAt(words, k))) return false
    if (words[k].ish) return true
  }
  return false
}
/** "Give or take an hour", which may come after a comma: by how much. */
export function giveAt(words: Word[], i: number): { kind: 'min' | 'number'; by: number; to: number } | null {
  if (words[i]?.gap === '.' || !GIVE.has(words.slice(i, i + 3).map((x) => x.w).join(' '))) return null
  const long = lengthAt(words, i + 3)
  if (long) return { kind: 'min', by: long.min, to: long.to }
  const n = numberAt(words, i + 3)
  return n && n.n > 0 ? { kind: 'number', by: n.n, to: n.to } : null
}

export interface Range {
  /** Lengths are in minutes. */
  kind: 'min' | 'number'
  n: number
  by: number
  to: number
  /** What stood between the two ends. */
  with: 'or' | 'to' | 'and' | '-'
}
/** From how much to how much: "six or seven hours", "between two and three", "an hour or two", "30-40 minutes". Null if it is not that, or could only be a time. */
export function rangeAt(words: Word[], i: number): Range | null {
  const w = (k: number) => (words[k]?.gap ? undefined : words[k]?.w)
  const long = lengthAt(words, i)
  const first = numberAt(words, i)
  if ((!long && (!first || first.loose)) || words[i].dash) return null
  const at = long?.to ?? first!.to
  const word = w(at)
  const by = words[at]?.dash ? '-' : word === 'or' || word === 'to' || (word === 'and' && words[i - 1]?.w === 'between') ? word : undefined
  if (!by) return null
  let k = by === '-' ? at : at + 1
  // "A six or a seven".
  const next = numberAt(words, k)
  if (next?.loose && !lengthAt(words, k) && numberAt(words, k + 1)) k++
  if (words[k]?.gap) return null
  const n = numberAt(words, k)
  const upTo = lengthAt(words, k)
  const each = (word?: string) => (HOURS.test(word ?? '') ? 60 : MINUTES.test(word ?? '') ? 1 : undefined)
  let ends: [number, number, number] | undefined
  if (long && upTo) ends = [long.min, upTo.min, upTo.to]
  else if (long) {
    // "An hour or two."
    const unit = each(words[at - 1].w)
    if (by === 'or' && unit && n && !n.loose && (w(n.to) === 'of' || !counted(words, n.to))) ends = [long.min, n.n * unit, n.to]
  } else if (upTo) {
    const unit = n && each(w(n.to))
    if (unit) ends = [first!.n * unit, upTo.min, upTo.to]
  } else if (n && !n.loose && !words[n.to]?.dash) {
    // "Two or three hundred" begins at two hundred.
    ends = [first!.n * (words[n.to - 1].w === 'hundred' && first!.n < 10 ? 100 : 1), n.n, n.to]
  }
  if (!ends || ends[0] >= ends[1]) return null
  const [low, high, to] = ends
  return { kind: long || upTo ? 'min' : 'number', n: (low + high) / 2, by: (high - low) / 2, to, with: by }
}

/** The first length in a sentence, or the first amount that is or includes `like`, and how far off it was said to be. For what is found without `sort`. */
export function amountIn(text: string, like?: number): { n: number; give?: true | number } | null {
  const words = wordsOf(text)
  for (let i = 0; i < words.length; i++) {
    const range = rangeAt(words, i)
    if (range && (like === undefined ? range.kind === 'min' : range.kind === 'number' && Math.abs(like - range.n) <= range.by)) return { n: range.n, give: range.by }
    const long = lengthAt(words, i)
    const one = like === undefined ? long && { n: long.min, to: long.to } : long ? null : numberAt(words, i)
    if (!one || (like !== undefined && one.n !== like)) continue
    const by = giveAt(words, one.to) ?? (like === undefined ? null : giveAt(words, one.to + 1))
    const give = by?.kind === (like === undefined ? 'min' : 'number') ? by!.by : isAbout(words, i, one.to) || undefined
    return { n: one.n, ...(give ? { give } : {}) }
  }
  return null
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
const COUNTED = /^(?:h|hrs?|hours?|m|mins?|minutes?|ml|g|kg|grams?|kilos?|cups?|glass|glasses|slices?|reps?|sets?|times?|people|percent|%|coffees?|more|out|of|days?|weeks?|years?|pages?|steps?|km|miles?|kcal|calories|bottles?|cans?|pieces?)$/
export const counted = (words: Word[], i: number) => !words[i]?.gap && COUNTED.test(words[i]?.w ?? '')
