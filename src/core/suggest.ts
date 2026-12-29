import { written } from './about'
import { amountIn } from './spoken'
import type { Tracker } from './types'
import { convert, isMeasure, unitOf } from './units'
import { rulesOf } from './worth'
import { flat, token, tokens } from './text'
import { HOUR, MIN } from './time'

/**
 * Finds trackers in ordinary sentences, so speech and quick notes can become values without anyone learning a
 * syntax. Rules only, no model: it runs offline and says exactly which words it used. It suggests; a tap accepts.
 */
export interface Suggestion {
  tag: string
  /** The words it was read from. */
  from: number
  to: number
  /** What would be added to the note. */
  token: string
  /** For a timer: how long it lasted. */
  ms?: number
  value?: number | string
  /** How far off that may be, or only that it is not exact. */
  give?: true | number
}

const ONES: Record<string, number> = {
  zero: 0, no: 0, a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, couple: 2, few: 3, half: 0.5,
}
/** How words map onto a scale from worst (0) to best (1). */
const FEEL: [RegExp, number][] = [
  [/\b(terrible|awful|horrible|miserable|wrecked|the worst)\b/, 0],
  [/\b(badly|bad|poorly|poor|low|rough|tired|down|not (?:so |very )?(?:good|great|well))\b/, 0.25],
  [/\b(ok|okay|fine|alright|all right|so-so|average|meh)\b/, 0.5],
  [/\b(well|good|nice|solid|high)\b/, 0.75],
  [/\b(great|amazing|fantastic|excellent|brilliant|wonderful|the best|really (?:good|well))\b/, 1],
]
/** The same for how much of something, which is neither good nor bad. */
const MUCH: [RegExp, number][] = [
  [/\b(not at all|none|zero)\b/, 0],
  [/\b(barely|hardly|a (?:little|bit)|slightly|low)\b/, 0.25],
  [/\b(some|somewhat|moderate(?:ly)?|medium)\b/, 0.5],
  [/\b(quite|pretty|high|a lot)\b/, 0.75],
  [/\b(very|extremely|super|really|so much|totally)\b/, 1],
]

const NUM = String.raw`\d+(?:[.,]\d+)?|${Object.keys(ONES).join('|')}`
/** The same without articles, for "mood was a four". */
const PLAIN = NUM.replace('|a|an|', '|')
const COUNT = String.raw`(?:(?:a|an)\s+(?=couple|few|half))?(${NUM})(?:[\s-]+(one|two|three|four|five|six|seven|eight|nine)(?=\b))?(\s+and a half)?`
const HOURS = new RegExp(String.raw`\b${COUNT}\s*(?:of\s+)?(?:h\b|hrs?\b|hours?\b)(\s+and a half)?(?:\s*(?:and\s+)?(${NUM})\s*(?:m\b|mins?\b|minutes?\b))?`, 'i')
const MINUTES = new RegExp(String.raw`\b${COUNT}\s*(?:of\s+)?(?:m\b|mins?\b|minutes?\b)`, 'i')
const HALF_HOUR = /\b(?:half an hour|half hour)\b/i
const QUARTER = /\b(?:three quarters of an hour|quarter of an hour)\b/i

const read = (w: string) => ONES[w.toLowerCase()] ?? Number(w.replace(',', '.'))
const count = (m: RegExpExecArray) => {
  const n = read(m[1])
  return (m[2] && n >= 20 ? n + read(m[2]) : n) + (m[3] ? 0.5 : 0)
}

function length(text: string): { ms: number; from: number; to: number } | null {
  const q = QUARTER.exec(text)
  if (q) return { ms: (q[0].startsWith('three') ? 45 : 15) * MIN, from: q.index, to: q.index + q[0].length }
  const half = HALF_HOUR.exec(text)
  if (half) return { ms: 30 * MIN, from: half.index, to: half.index + half[0].length }
  const h = HOURS.exec(text)
  if (h) return { ms: Math.round((count(h) + (h[4] ? 0.5 : 0)) * HOUR + (h[5] ? read(h[5]) * MIN : 0)), from: h.index, to: h.index + h[0].length }
  const m = MINUTES.exec(text)
  return m ? { ms: Math.round(count(m) * MIN), from: m.index, to: m.index + m[0].length } : null
}

const UNITS = String.raw`fl\.? oz|oz|ounces?|cups?|glass(?:es)?|ml|millilit(?:er|re)s?|l|lit(?:er|re)s?|pints?|g|grams?|kg|kilos?|lbs?|pounds?|slices?|scoops?|mugs?|bottles?|cans?`
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function suggest(text: string, trackers: Tracker[]): Suggestion[] {
  const taken = new Set(flat(tokens(text)).map((t) => t.name))
  const out: Suggestion[] = []
  // Each clause speaks about its own thing: "slept seven hours, two coffees and felt great".
  const clauses: { text: string; at: number }[] = []
  let at = 0
  for (const part of text.split(/([;!?\n]+|[.,](?!\d|\s*(?:give or take|or so)\b)|\band then\b|\bthen\b|\bbut\b|(?<!\bbetween\s+(?:\S+\s+){1,2})\band\b(?! (?:a half|a quarter|\d+ min)))/i)) {
    if (!/^([;!?\n]+|[.,]|and then|then|but|and)$/i.test(part) && part.trim()) clauses.push({ text: part, at })
    at += part.length
  }
  const names = (t: Tracker) => [t.label, t.tag.replaceAll('_', ' '), ...(t.words ?? [])].filter((w) => w.length > 1)
  const like = (words: string[]) => new RegExp(String.raw`(?<![\p{L}\p{N}#@+_])(?:${[...new Set(words)].sort((a, b) => b.length - a.length).map((n) => escape(n) + '(?:s|es)?').join('|')})(?![\p{L}\p{N}_])`, 'iu')
  const all = like(trackers.flatMap(names).concat('\u0000'))
  for (const t of trackers) {
    if (taken.has(t.tag) || t.type === 'form' || t.formula) continue
    const pattern = like(names(t))
    for (const c of clauses) {
      const hit = pattern.exec(c.text)
      if (!hit) continue
      let found = valueIn(c.text, hit, t)
      let to = c.at + c.text.trimEnd().length
      const next = clauses[clauses.indexOf(c) + 1]
      if (!found && t.type === 'timer' && next && !all.test(next.text) && length(next.text)) {
        // "Slept badly, about six hours": a length on its own belongs to what came before it.
        found = valueIn(next.text, hit, t)
        to = next.at + next.text.trimEnd().length
      }
      if (!found) continue
      const lead = c.text.length - c.text.trimStart().length
      out.push({ tag: t.tag, from: c.at + lead, to, ...found })
      break
    }
  }
  return out.sort((a, b) => a.from - b.from)
}

function valueIn(clause: string, hit: RegExpExecArray, t: Tracker): Pick<Suggestion, 'token' | 'ms' | 'value' | 'give'> | null {
  const before = clause.slice(0, hit.index)
  const rest = clause.slice(hit.index + hit[0].length)
  if (/\b(no|not|didn't|did not|without|skipped|never|haven't)\b[^,]{0,16}$/i.test(before)) {
    return t.type === 'yesno' ? { token: token(t.tag, 0), value: 0 } : null
  }
  if (t.type === 'timer') {
    const l = length(clause)
    if (!l || !l.ms) return null
    const said = amountIn(clause)
    if (typeof said?.give === 'number') return { ms: said.n * MIN, give: said.give * MIN, token: token(t.tag, written(said.n, said.give, 'min')) }
    const m = Math.round(l.ms / MIN)
    return { ms: l.ms, ...(said?.give ? { give: true } : {}), token: token(t.tag, `${said?.give ? '~' : ''}${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:00`) }
  }
  if (t.type === 'yesno') return { token: token(t.tag, 1), value: 1 }
  if (t.type === 'text') return rest.trim() ? { token: token(t.tag), value: rest.trim() } : { token: token(t.tag) }
  if (t.type === 'choice') {
    const pick = (t.picks ?? []).find((p) => new RegExp(String.raw`(?<![\p{L}])${escape(p)}(?![\p{L}])`, 'iu').test(clause))
    return pick ? { token: token(t.tag, pick), value: pick } : null
  }
  // The number right beside the name wins: "two coffees", "mood was a four", "stress 7 out of 10".
  const bare = String.raw`(${NUM})(?:[\s-]+(one|two|three|four|five|six|seven|eight|nine)\b)?(\s+and a half)?`
  const near = new RegExp(String.raw`\b${bare}(?:\s+(?:${t.unit ? escape(t.unit) + '|' : ''}${UNITS}|more|big|small|large|strong)){0,2}(?:\s+of)?\s*$`, 'i').exec(before.replace(/(\d)([a-z]+)\s*(?=$|of\b)/i, '$1 $2 '))
  const after = new RegExp(String.raw`^\s*(?:is|was|at|of|about|around|level|:|=|like|maybe|a|an|\s)*\s*\b${bare.replace(NUM, PLAIN)}\b`, 'i').exec(rest)
  const m = t.type === 'range' ? (after ?? near) : (near ?? after)
  if (m && !(t.type === 'range' && /^(a|an|no)$/i.test(m[1]))) {
    // "Coffee around two or three" says when. A mood is never measured, so "maybe a seven" is a seven.
    const said = m === after && t.type === 'tick' ? null : amountIn(clause, count(m))
    const give = said?.give === true && t.type === 'range' ? undefined : said?.give
    const n = give ? said!.n : count(m)
    const say = (unit = '') => (give ? written(n, give, unit) : unit ? `${n}${unit}` : n)
    const more = give ? { give } : {}
    // "Three glasses of water" are not three millilitres.
    const unit = m === near && t.type === 'value' && t.unit && isMeasure(t.unit) ? new RegExp(String.raw`\s(${UNITS})(?:\s+of)?\s*$`, 'i').exec(m[0])?.[1].toLowerCase() : undefined
    if (unit && unitOf(unit) !== unitOf(t.unit!)) return convert(n, unit, t.unit!, rulesOf(t)) === null ? null : { token: token(t.tag, say(` ${unit}`)), value: `${n} ${unit}`, ...more }
    if ((t.min === undefined || n >= t.min) && (t.max === undefined || n <= t.max || t.type !== 'range')) return { token: token(t.tag, say()), value: n, ...more }
  }
  if (t.type === 'range') {
    // "Slept badly" is about quality, "stressed" about amount.
    const scale = t.good === 'down' ? MUCH : FEEL
    for (const [re, share] of scale.toReversed()) {
      if (!re.test(clause.toLowerCase())) continue
      if (share > 0.5 && /\bnot\b/i.test(clause)) continue
      const min = t.min ?? 1
      const max = t.max ?? 5
      const step = t.step || 1
      const n = min + Math.round(((max - min) * share) / step) * step
      return { token: token(t.tag, n), value: n }
    }
    return null
  }
  return t.type === 'tick' ? { token: token(t.tag) } : null
}
