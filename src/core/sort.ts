import { clockAt, counted, giveAt, isAbout, lengthAt, numberAt, orderOf, rangeAt, wordsOf, type Word } from './spoken'
import { flat, tokens } from './text'
import { DAY, dayBegins, dayOf, MIN } from './time'
import type { Tracker } from './types'
import { convert, isMeasure, unitOf } from './units'
import { MEALS, namesOf } from './words'
import { rulesOf } from './worth'

/**
 * Takes apart what someone said without stopping to think about trackers. What it is about can come from words or
 * from a model (`hints`). How much, when, and whether it happened at all, and to whom, is always worked out here:
 * small models are bad at numbers, and code can say which words it used.
 *
 * It goes like this. The words are cut into clauses. In each, things that are tracked and amounts are looked for
 * separately, then every amount goes to the nearest thing it can belong to.
 */
export interface Fact {
  tag: string
  /** Where in the text it was read, from the first to the last word used. */
  from: number
  to: number
  /** How much, as it would stand in brackets. */
  value?: number | string
  /** How long, for a stopwatch. */
  ms?: number
  /** How far off either of them may be, or only that it is not exact. See `about.ts`. */
  give?: true | number
  /** When it happened, or began. */
  at: number
  end?: number
  /** Whether a time was said, or only guessed from "this morning". */
  timed?: 'said' | 'guessed'
  /** Which clause it is from. */
  clause: number
  by: 'words' | 'model'
}
export interface Task {
  from: number
  to: number
  text: string
}
/** A thing the model found: the words from `from` to `to` are about this tracker. */
export interface Hint {
  tag: string
  from: number
  to: number
}
export interface Sense {
  now: number
  hints?: Hint[]
  /** When the person usually gets up, in minutes since midnight, for "slept seven hours". */
  wakes?: number
}
export interface Clause {
  from: number
  to: number
  /** `me`: it happened. Otherwise it is about someone else, or did not happen (yet). */
  about: 'me' | 'other' | 'plan'
  /** Whether a sentence begins here. */
  strong: boolean
}
export interface Sorted {
  facts: Fact[]
  tasks: Task[]
  clauses: Clause[]
}

/** Words that begin a sentence and are not names. */
const COMMON = new Set('it this that there what today yesterday tonight everything nothing something work lunch dinner breakfast which who one day morning life weather traffic all really the my then also still finally almost barely never not after before when'.split(' '))
const VERBS = new Set('had have has drank drink ate eat went woke got slept did took felt feel was is said says told seems looks made finished started worked walked trained ran did didn\'t played called came needs wants just only been drove cooked bought stayed isn\'t wasn\'t weren\'t aren\'t were are would will doesn\'t can could should might has'.split(' '))
const FAMILY = new Set('mom mum mother dad father brother sister son daughter wife husband partner boyfriend girlfriend grandma grandpa aunt uncle cousin friend boss roommate colleague coworker neighbour neighbor kid kids baby family parents everyone everybody people'.split(' '))
const THEY = new Set(['he', 'she', 'they', "he's", "she's", "they're", "she'd", "he'd", "they'd", "he'll", "she'll", 'you', "you're", "you'll", "you'd", "you've"])
const ME = new Set(['i', "i'm", "i've", "i'd", "i'll", 'we', "we've", "we're", 'me'])
/** What a clause often begins with when nobody says "I". */
const STARTS = new Set('had woke went got slept felt feeling took did drank ate worked skipped walked finished trained ran focused spent couldn\'t didn\'t drove still managed'.split(' '))
const JOINS = new Set(['and', 'but', 'then', 'so', 'because', 'cause', 'although', 'though', 'while', 'plus', 'also'])
const NOT = new Set(['no', 'not', "didn't", "don't", "haven't", "wasn't", "isn't", 'never', 'without', 'skipped', "hasn't", "couldn't", 'zero', 'skip', 'skipping'])
const DAYPARTS: [string[], number][] = [
  [['this', 'morning'], 9 * 60], [['in', 'the', 'morning'], 9 * 60], [['before', 'noon'], 10 * 60], [['at', 'lunch'], 12.5 * 60], [['for', 'lunch'], 12.5 * 60], [['this', 'afternoon'], 15 * 60], [['in', 'the', 'afternoon'], 15 * 60],
  [['by', 'the', 'afternoon'], 15 * 60], [['whole', 'afternoon'], 15 * 60], [['this', 'evening'], 19.5 * 60], [['in', 'the', 'evening'], 19.5 * 60], [['by', 'the', 'evening'], 19.5 * 60], [['after', 'dinner'], 19.5 * 60], [['for', 'dinner'], 19 * 60], [['with', 'dinner'], 19 * 60], [['for', 'breakfast'], 8 * 60], [['tonight'], 20 * 60],
]
/** From worst to best, as people answer "how was it". The longest that fits counts. */
const FEEL: Record<string, number> = {
  terrible: 0, terribly: 0, awful: 0, horrible: 0, 'the worst': 0, miserable: 0, badly: 0.1, bad: 0.2, poorly: 0.2, poor: 0.2, low: 0.25, rough: 0.2, down: 0.25, 'not great': 0.25, 'not good': 0.25, 'not so good': 0.25, 'not well': 0.25, 'a bit low': 0.25, off: 0.25,
  ok: 0.5, okay: 0.5, fine: 0.5, alright: 0.5, 'so-so': 0.5, average: 0.5, meh: 0.5, 'not bad': 0.5, neutral: 0.5, normal: 0.5,
  good: 0.75, well: 0.75, nice: 0.75, solid: 0.75, better: 0.75, 'pretty good': 0.75, 'pretty well': 0.75, high: 0.8,
  great: 1, amazing: 1, fantastic: 1, excellent: 1, brilliant: 1, wonderful: 1, awesome: 1, 'the best': 1, 'really good': 1, 'really well': 1, 'very good': 1, perfect: 1, incredible: 1,
}
/** The same for how much of something, which is neither good nor bad. */
const MUCH: Record<string, number> = {
  'not at all': 0, 'not really': 0.1, 'at all': 0, none: 0, zero: 0, barely: 0.15, hardly: 0.15, 'a little': 0.25, 'a bit': 0.25, slightly: 0.25, low: 0.2, easy: 0.15, 'pretty easy': 0.15, light: 0.2, down: 0.3, some: 0.4, somewhat: 0.4, moderate: 0.5, moderately: 0.5, medium: 0.5, normal: 0.5, okay: 0.4, manageable: 0.4,
  quite: 0.7, pretty: 0.7, high: 0.8, 'a lot': 0.8, hard: 0.8, tough: 0.8, very: 0.95, really: 0.95, extremely: 1, super: 1, 'so much': 1, 'through the roof': 1, insane: 1, crazy: 1, 'out of my mind': 1, 'all out': 1, max: 1,
}
const MORE: Record<string, number> = { so: 0.15, very: 0.2, really: 0.2, super: 0.3, extremely: 0.3, pretty: 0, quite: 0, totally: 0.2, completely: 0.2, 'a little': -0.45, 'a bit': -0.45, slightly: -0.5, somewhat: -0.3, barely: -0.6 }

interface Mention {
  t: Tracker
  i: number
  j: number
  c: number
  /** A word that already says how much. */
  level?: number
  /** For a choice: what was chosen. */
  pick?: string
  by: 'words' | 'model'
}
interface Amount {
  kind: 'number' | 'min' | 'times' | 'rating'
  n: number
  i: number
  j: number
  c: number
  unit?: string
  loose?: boolean
  give?: true | number
}
interface When {
  from: number
  to?: number
  sure: boolean
  i: number
  j: number
  c: number
  /** "Until seven" is an end, "at seven" is not. */
  role: 'at' | 'until' | 'between' | 'from'
}

const BED = new Set(['bed', 'asleep', 'sleep', 'slept', 'sleeping', 'woke', 'wake', 'waking', 'awake', 'up', 'alarm', 'lights', 'until', 'till', 'til', 'nap', 'napped', 'dozed'])

const stem = (w: string) => (w.length > 3 ? w.replace(/'s$/, '').replace(/(?<=[^s])s$/, '') : w)
const same = (a: string, b: string) => a === b || stem(a) === stem(b)
function phraseAt(words: Word[], i: number, phrase: string[]): boolean {
  return phrase.every((p, k) => words[i + k] && (k === 0 || words[i + k].gap !== '.') && same(words[i + k].w, p))
}
/** The longest entry that stands here. */
function lookup(words: Word[], i: number, list: Record<string, number>): { share: number; to: number } | undefined {
  let best: { share: number; to: number } | undefined
  for (const [k, share] of Object.entries(list)) {
    const p = k.split(' ')
    if (words[i].w === p[0] && phraseAt(words, i, p) && (!best || i + p.length > best.to)) best = { share, to: i + p.length }
  }
  return best
}

type Part = Clause & { i: number; j: number; strong: boolean; join?: string }
function cut(words: Word[], busy: Set<number>, fresh: Set<number>): Part[] {
  const parts: Part[] = []
  let who: Part['about'] = 'me'
  let start = 0
  const close = (end: number) => {
    if (end <= start) return
    const strong = start === 0 || words[start].gap === '.'
    let i = start
    let join: string | undefined
    while (i < end - 1 && JOINS.has(words[i].w)) join = words[i++].w
    // Whatever comes after "she said" is hers.
    if (/^(?:said|says|told)$/.test(words[start - 1]?.w ?? '') && who === 'other') {
      parts.push({ i: start, j: end, from: words[start].from, to: words[end - 1].to, about: who, strong: false })
      start = end
      return
    }
    if (strong) who = 'me'
    const w = (k: number) => words[k]?.w ?? ''
    for (let k = i; k < Math.min(end, i + 6); k++) {
      if (ME.has(w(k)) && w(k) !== 'me') { who = 'me'; break }
      if (THEY.has(w(k))) { who = 'other'; break }
      const named = FAMILY.has(w(k)) || (words[k].big && k > 0 && !busy.has(k) && words[k].gap !== '.') || (words[k].big && k === i && !busy.has(k) && VERBS.has(w(k + 1)) && !STARTS.has(w(k)) && !VERBS.has(w(k)) && !NOT.has(w(k)) && !COMMON.has(w(k)))
      if (named && (VERBS.has(w(k + 1)) || (w(k + 1) === 'and' && words[k + 2]?.big)) && !['with', 'and', 'to', 'for', 'at'].includes(w(k - 1))) { who = 'other'; break }
      if (VERBS.has(w(k))) break
    }
    parts.push({ i: start, j: end, from: words[start].from, to: words[end - 1].to, about: who, strong, ...(join ? { join } : {}) })
    start = end
  }
  for (let i = 1; i < words.length; i++) {
    const { w, gap } = words[i]
    const before = words[i - 1].w
    if (gap === '.') close(i)
    // "Another one around three two hours of deep work": speech recognition may leave out every comma.
    else if (fresh.has(i)) close(i)
    else if (busy.has(i) && busy.has(i - 1) && !gap) continue
    else if (gap === ',') close(i)
    else if (JOINS.has(w) && !(w === 'also' && JOINS.has(before)) && !JOINS.has(before) && !(w === 'so' && ['is', 'was', "i'm", 'am', 'went', 'felt', 'feel', 'are'].includes(before))) close(i)
    else if (JOINS.has(before) || before === 'that') continue
    // "But by the evening I was fine" is one thing.
    else if (JOINS.has(words[start].w) && i - start < 5 && !words.slice(start, i).some((x) => VERBS.has(x.w) || STARTS.has(x.w)) && ['by', 'in', 'at', 'this', 'after', 'before', 'around'].includes(words[start + 1].w)) continue
    else if ((w === 'i' || w === "i'm" || w === "i've" || w === 'we' || THEY.has(w)) && !['when', 'if', 'that', 'whether', 'before', 'after', 'since', 'what', 'how', 'where', 'as', 'did', 'do', 'should', 'could'].includes(before)) close(i)
    else if (STARTS.has(w) && !['i', 'we', 'to', 'it', 'he', 'she', 'they', 'just', 'only', 'really', 'you', 'never', 'also', 'finally', 'still', 'already', 'who', 'which', "i've", 'not', 'was', 'is', "i'm", 'even', 'barely', 'almost', 'have', 'she\'s', 'he\'s'].includes(before) && !FAMILY.has(before) && !words[i - 1].big) close(i)
  }
  close(words.length)
  return parts
}

const PLAN = [
  'should', 'want to', 'wanna', 'would', 'could', 'might', 'gonna', 'going to go', 'going to do', 'going to be', 'going to have', 'going to start', 'going to try', 'was going to', 'will', "i'll", "won't", 'tomorrow', 'next week', 'if', 'whether', 'thinking about', "let's", 'wish', 'hope', 'planning', 'plan to', 'supposed to', 'someday', 'rather', 'thinking of', 'felt like going', 'feel like going', 'felt like taking', 'feel like taking', 'felt like having', 'feel like having', 'prefer', 'usually', 'always', 'sometimes', 'often', 'every time', 'whenever', 'habit', 'favorite', 'favourite', 'every day', 'i like', 'i love', 'i hate', 'most is', 'in spring', 'in summer', 'wonder',
].map((p) => p.split(' '))
const TASK = ['need to', 'have to', 'got to', 'gotta', 'must', 'remind me to', "don't forget to", 'remember to', "can't forget to", 'make sure to', 'to do'].map((p) => p.split(' '))
const NO_TASK = new Set(['say', 'admit', 'be', 'wait', 'get', 'sleep', 'rest', 'stop', 'drink', 'go'])

/** "Enough to buy lunch", "time to eat": said, not done. "Had to walk" was. */
const NO_VERB = new Set(['the', 'a', 'an', 'my', 'some', 'this', 'that', 'our', 'work', 'bed', 'school', 'town'])
const ACTS = new Set(['walk', 'run', 'sleep', 'nap', 'exercise', 'train', 'meditate'])

export function sort(text: string, trackers: Tracker[], sense: Sense): Sorted {
  const written = flat(tokens(text))
  // What is written as a tracker already stays as it is. The words around it still count.
  let clean = text
  for (const t of tokens(text)) clean = clean.slice(0, t.from) + ' '.repeat(t.to - t.from) + clean.slice(t.to)
  const words = wordsOf(clean)
  if (!words.length) return { facts: [], tasks: [], clauses: [] }
  const list = trackers.filter((t) => t.type !== 'form' && !t.formula && !written.some((w) => w.name === t.tag))

  // 1. Things that are tracked.
  const found: Omit<Mention, 'c'>[] = []
  for (const t of list) {
    const { names, levels } = namesOf(t)
    const phrases: { p: string[]; level?: number; pick?: string }[] = [
      ...Object.entries(levels).map(([w, level]) => ({ p: w.split(' '), level })),
      ...(t.type === 'choice' ? (t.picks ?? []).map((pick) => ({ p: wordsOf(pick).map((x) => x.w), pick })) : []),
      ...names.map((n) => ({ p: n.split(/[\s-]+/) })),
    ]
    // The more words, the more it says: "went to bed" before "bed".
    phrases.sort((a, b) => b.p.length - a.p.length)
    const used = new Set<number>()
    for (const { p, ...more } of phrases)
      for (let i = 0; i < words.length; i++) {
        if (!p.length || used.has(i) || !phraseAt(words, i, p)) continue
        for (let k = 0; k < p.length; k++) used.add(i + k)
        found.push({ t, i, j: i + p.length, by: 'words', ...more })
      }
  }
  const covered = (a: { i: number; j: number }, b: { i: number; j: number }) => b.i <= a.i && b.j >= a.j && b.j - b.i > a.j - a.i
  let mentions = found.filter((m) => !found.some((o) => o.t !== m.t && covered(m, o) && o.level === undefined))
  for (const h of sense.hints ?? []) {
    const t = list.find((x) => x.tag === h.tag)
    const i = words.findIndex((w) => w.to > h.from)
    const j = words.findLastIndex((w) => w.from < h.to) + 1
    if (!t || i < 0 || j <= i) continue
    // Words are surer than the model, so it only speaks where they say nothing.
    if (mentions.some((m) => m.t === t || (m.i < j && m.j > i && m.t.type === t.type))) continue
    mentions.push({ t, i, j, by: 'model' })
  }

  // 2. Amounts and times, longest first: "two fifteen" is a time before it is a two.
  const amounts: Omit<Amount, 'c'>[] = []
  const whens: Omit<When, 'c'>[] = []
  const busy = new Set<number>()
  const hold = (i: number, j: number) => { for (let k = i; k < j; k++) busy.add(k) }
  const w = (k: number) => words[k]?.w ?? ''
  for (let i = 0; i < words.length; i++) {
    if (busy.has(i)) continue
    const before = w(i - 1)
    const lead = ['at', 'around', 'by', 'until', 'till', 'til', 'from', 'to', 'before', 'after', 'since', 'between', 'past'].includes(before) || (['again'].includes(before) && w(i - 2) === 'then') || (before === 'and' && whens.at(-1)?.j === i - 1 && w(whens.at(-1)!.i - 1) === 'between') || (before === 'at' && w(i - 2) === 'again')
    const range = rangeAt(words, i)
    // "Six or seven" may be a time as well, and "from two to three" is one. What is counted is not.
    const some = range && (range.kind === 'min' || (!words[range.to]?.gap && (counted(words, range.to) || mentions.some((m) => m.i === range.to && m.level === undefined))) || (!lead && (range.with === 'or' || range.with === '-') && !clockAt(words, range.to - 1, false))) ? range : undefined
    const out = some ? { n: some.n, to: some.to } : numberAt(words, i)
    if (out && !('loose' in out) && some?.kind !== 'min' && ((w(out.to) === 'out' && w(out.to + 1) === 'of') || w(out.to) === '/')) {
      const of = numberAt(words, out.to + (w(out.to) === '/' ? 1 : 2))
      if (of) {
        amounts.push({ kind: 'rating', n: out.n, i, j: of.to, ...(some ? { give: some.by } : {}) })
        hold(i, of.to)
        continue
      }
    }
    const len = some?.kind === 'min' ? { min: some.n, to: some.to } : some ? null : lengthAt(words, i)
    if (len) {
      const give = giveAt(words, len.to)
      const by = some?.by ?? (give?.kind === 'min' ? give.by : isAbout(words, i, len.to) || undefined)
      amounts.push({ kind: 'min', n: len.min, i, j: len.to, ...(by ? { give: by } : {}) })
      hold(i, give?.kind === 'min' ? give.to : len.to)
      continue
    }
    const at = some ? null : clockAt(words, i, lead)
    if (at) {
      const role = ['until', 'till', 'til', 'to'].includes(before) ? 'until' : before === 'from' || before === 'between' ? 'from' : 'at'
      const last = whens.at(-1)
      const joined = last && last.to === undefined && last.j === i - 1 && (role === 'until' || (before === 'and' && w(last.i - 1) === 'between'))
      if (joined) Object.assign(last, { to: at.min, sure: last.sure && at.sure, role: 'between', j: at.to })
      else whens.push({ from: at.min, sure: at.sure, i, j: at.to, role })
      // "Around two or three": the three is not how many.
      hold(i, range?.with === 'or' ? Math.max(at.to, range.to) : at.to)
      continue
    }
    if (words[i].w === 'twice' || words[i].w === 'once') {
      if (w(i) === 'twice') (amounts.push({ kind: 'times', n: 2, i, j: i + 1 }), busy.add(i))
      continue
    }
    const nth = orderOf(w(i))
    if (nth !== undefined) {
      amounts.push({ kind: 'number', n: nth, i, j: i + 1, loose: true })
      busy.add(i)
      continue
    }
    const n: { n: number; to: number; loose?: boolean } | null = out
    if (!n) continue
    // "Five coffees, give or take one": what is counted may stand between them.
    const give = n.loose || some ? null : (giveAt(words, n.to) ?? giveAt(words, n.to + 1))
    const by = some?.by ?? (give?.kind === 'number' ? give.by : isAbout(words, i, n.to) || undefined)
    const loosely = by ? { give: by } : {}
    if (give?.kind === 'number') hold(give.to - 1, give.to)
    if (/^times?$/.test(w(n.to))) (amounts.push({ kind: 'times', n: n.n, i, j: n.to + 1, ...loosely }), hold(i, n.to + 1))
    else {
      const unit = !words[n.to]?.gap && /^(?:fl|oz|ounces?|cups?|glass|glasses|ml|millilit(?:er|re)s?|l|lit(?:er|re)s?|pints?|g|grams?|mg|kg|kilos?|lbs?|pounds?|slices?|scoops?|mugs?|bottles?|cans?|km|kilomet(?:er|re)s?|miles?|steps?|pages?|kcal|calories|bags?|bowls?|plates?|pieces?)$/.test(w(n.to)) ? w(n.to) : undefined
      amounts.push({ kind: 'number', n: n.n, i, j: n.to + (unit ? 1 : 0), ...(unit ? { unit } : {}), ...(n.loose ? { loose: true } : {}), ...loosely })
      hold(i, n.to)
    }
  }

  const parts = cut(words, new Set([...busy, ...mentions.flatMap((m) => Array.from({ length: m.j - m.i }, (_, k) => m.i + k))]),
    new Set(amounts.filter((a) => { const t = whens.find((x) => x.j === a.i); return t && !words[a.i].gap && [...amounts, ...mentions].some((x) => x !== a && x.j <= t.i && x.j >= t.i - 3) }).map((a) => a.i)))
  const clauseOf = (i: number) => parts.findIndex((p) => i >= p.i && i < p.j)
  const has = (p: { i: number; j: number }, phrases: string[][]) => {
    for (let i = p.i; i < p.j; i++) for (const x of phrases) if (phraseAt(words, i, x) && i + x.length <= p.j) return { i, j: i + x.length }
  }

  // 3. What did not happen, and what is still to do.
  const tasks: Task[] = []
  const undone = new Set<number>()
  parts.forEach((p, n) => {
    if (p.about === 'other') return
    const t = has(p, TASK)
    const verb = t && w(t.j) === 'remember' && w(t.j + 1) === 'to' ? t.j + 2 : t?.j
    const last = parts[n - 1]
    let from: number | undefined
    if (verb !== undefined && verb < p.j && !NO_TASK.has(w(verb))) from = verb
    else if (last && undone.has(n - 1) && !p.strong && tasks.length) {
      // "… and buy milk": it goes on with another verb, and nobody in particular.
      let k = p.i
      while (['and', 'also', 'then', 'or'].includes(w(k))) k++
      if (k > p.i && k < p.j && !ME.has(w(k)) && !STARTS.has(w(k)) && !['the', 'a', 'an', 'my', 'some', 'his', 'her', 'it', 'that', 'this'].includes(w(k)) && !mentions.some((m) => m.i === k && m.t.type !== 'timer') && !busy.has(k)) from = k
      else if (k > p.i && ['the', 'a', 'an', 'my', 'some'].includes(w(k))) {
        // "… the bread and the milk" is one task.
        const prev = tasks.at(-1)!
        prev.to = p.to
        prev.text = clean.slice(prev.from, p.to)
        undone.add(n)
        p.about = 'plan'
        return
      }
    }
    if (from !== undefined) {
      tasks.push({ from: words[from].from, to: p.to, text: clean.slice(words[from].from, p.to) })
      undone.add(n)
      p.about = 'plan'
    } else if (t || has(p, PLAN)) p.about = 'plan'
    // "I'll go to the gym and do legs": still tomorrow.
    else if (last?.about === 'plan' && !p.strong && p.join === 'and' && !ME.has(w(p.i + 1)) && !STARTS.has(w(p.i + 1)) && !busy.has(p.i + 1)) p.about = 'plan'
  })

  mentions = mentions.filter((m) => {
    const { about } = parts[clauseOf(m.i)]
    if (about !== 'me') return true
    for (let k = m.i - 1; k >= Math.max(parts[clauseOf(m.i)].i, m.i - 3); k--) {
      if (w(k) !== 'to') continue
      if (['had', 'managed', 'got', 'went', 'want'].includes(w(k - 1))) return true
      return k + 1 === m.i ? !ACTS.has(w(m.i)) : NO_VERB.has(w(k + 1)) || busy.has(k + 1)
    }
    // "Tired of this" and "happy for you" are about something else.
    if (m.level !== undefined && (/^(?:tired|sick|happy|sad)$/.test(w(m.j - 1)) && ['of', 'to', 'for', 'with', 'that'].includes(w(m.j)))) return false
    // "I feel that this is a good point" is an opinion, not a mood.
    if (m.level === undefined && /^(?:feel|felt|feeling)$/.test(w(m.j - 1)) && ['that', 'like', 'a', 'an', 'as', 'bad'].includes(w(m.j)) && !(w(m.j) === 'a' && ['bit', 'little', 'lot'].includes(w(m.j + 1))) && !(w(m.j) === 'bad' && w(m.j + 1) !== 'for')) return false
    if (m.t.tag === 'dream' && ['your', 'his', 'her', 'worst', 'been', 'pipe'].some((x) => x === w(m.i - 1) || x === w(m.i - 2))) return false
    // Coffee can be spilled, bought and liked. Without an amount, somebody has to have had it.
    if (m.by === 'words' && namesOf(m.t).taken && m.level === undefined) {
      const c = parts[clauseOf(m.i)]
      const near = words.slice(c.i, c.j).map((x) => x.w)
      if (near.some((x) => /^(?:spill(?:ed|t)|bought|buy|sold|sell|smell\w*|dropped|ran|watered|flavou?r)$/.test(x))) return false
      return amounts.some((a) => a.i >= c.i && a.i < c.j) || near.length < 4 || near.some((x) => /^(?:had|have|having|drank|drink|drinking|grabbed|got|took|ate|eating|made|after|another|more|finished|enjoyed|morning)$/.test(x))
    }
    return true
  })
  const live = mentions.map((m): Mention => ({ ...m, c: clauseOf(m.i) })).sort((a, b) => a.i - b.i || b.j - a.j)
  const sums = amounts.map((a): Amount => ({ ...a, c: clauseOf(a.i) }))
  const times = whens.map((x): When => ({ ...x, c: clauseOf(x.i) }))
  const strongBetween = (a: number, b: number) => parts.slice(Math.min(a, b) + 1, Math.max(a, b) + 1).some((p) => p.strong)

  // "Tom had four espressos and I had the one", "I drank two": the thing itself was only said before.
  for (const a of sums) {
    const p = parts[a.c]
    if (p.about !== 'me' || a.loose || a.kind === 'times' || live.some((m) => m.c === a.c)) continue
    if (a.j < p.j - 2 || a.unit === undefined && a.kind === 'number' && a.j < p.j && !['so', 'more', 'today', 'at', 'around', 'in', 'after', 'before', 'this', 'with', 'for'].includes(w(a.j))) continue
    const back = live.findLast((m) => m.c < a.c && a.c - m.c <= 2 && !strongBetween(m.c, a.c))
    if (!back || back.t.type === 'range') continue
    if (parts[back.c].about === 'other' || negated(back) || w(a.i - 1) === 'another') {
      if (back.t.type === 'timer' && a.kind === 'number') {
        const other = sums.find((x) => x.c === back.c && x.kind === 'min')
        if (other) (a.kind = 'min'), (a.n *= 60), typeof a.give === 'number' && (a.give *= 60)
      }
      live.push({ ...back, i: a.i, j: a.j, c: a.c })
    }
  }

  function negated(m: Mention): boolean {
    const p = parts[m.c]
    for (let k = m.i - 1; k >= p.i; k--) {
      if (['but', 'just', 'only', 'except'].includes(w(k)) && !(w(k) === 'just' && NOT.has(w(k - 1)))) return false
      if (NOT.has(w(k))) return !(w(k) === 'not' && ['only', 'just'].includes(w(k + 1)))
      if (busy.has(k) && !['a', 'an'].includes(w(k)) && m.t.type !== 'range') return false
    }
    return false
  }

  // "Bench press, eighty kilos for eight reps": nobody says "weight", but reps and kilos belong to the same card.
  for (const a of sums) {
    if (!a.unit || !isMeasure(a.unit) || parts[a.c].about !== 'me') continue
    const could = list.filter((t) => t.type === 'value' && t.unit && isMeasure(t.unit) && unitOf(t.unit) === unitOf(a.unit!) && !live.some((m) => m.t === t))
    const t = could.filter((t) => trackers.some((o) => { const together = [...Object.values(o.ask ?? {}).flat(), ...(o.parts ?? [])]; return together.includes(t.tag) && live.some((m) => m.t === o || (together.includes(m.t.tag) && m.t !== t)) }))
    if (t.length === 1 && !live.some((m) => m.i >= a.j && m.i <= a.j + 2 && m.t.type === 'value')) live.push({ t: t[0], i: a.i, j: a.j, c: a.c, by: 'words' })
  }

  // "Thirty pages": nothing else is counted in pages.
  for (const a of sums) {
    if (!a.unit || isMeasure(a.unit) || parts[a.c].about !== 'me' || live.some((m) => m.c === a.c)) continue
    const one = list.filter((t) => t.type === 'value' && t.unit && stem(t.unit.toLowerCase()) === stem(a.unit!))
    if (one.length === 1) live.push({ t: one[0], i: a.i, j: a.j, c: a.c, by: 'words' })
  }

  // 4. Every amount goes to the nearest thing it can belong to.
  const given = new Map<Mention, Amount>()
  const taken = new Set<Amount>()
  const fits = (a: Amount, m: Mention): number | null => {
    const { t } = m
    if (t.type === 'text' || t.type === 'yesno' || t.type === 'choice') return null
    if (parts[a.c].about !== parts[m.c].about) return null
    if (a.kind === 'min' ? t.type !== 'timer' && !(t.unit && ['min', 'h'].includes(unitOf(t.unit))) : t.type === 'timer') return null
    if (a.kind === 'rating' && t.type !== 'range') return null
    if (a.kind === 'times' && t.type !== 'tick') return null
    if (a.loose && t.type === 'range') return null
    if (t.type === 'range' && (a.unit || w(a.i - 1) === 'another')) return null
    if (a.unit && t.type === 'value' && t.unit && unitOf(a.unit) !== unitOf(t.unit) && convert(a.n, a.unit, t.unit, rulesOf(t)) === null && isMeasure(a.unit)) return null
    if (t.type === 'range' && ((t.max !== undefined && a.n > t.max) || a.n < (t.min ?? 0) && a.n !== 0)) return null
    const after = a.i >= m.j
    let far = after ? a.i - m.j : m.i - a.j
    if (far < 0) far = 0
    // "Two coffees", but "mood four".
    if (a.kind === 'number') far += t.type === 'range' ? (after ? 0 : 3) : after ? 3 : 0
    if (a.loose && (after || far > 3 || (!a.unit && words.slice(a.j, m.i).some((x) => x.w === 'of')))) return null
    if (a.unit && !after && w(a.j) === 'of' && m.i <= a.j + 2) far = -1
    const steps = Math.abs(a.c - m.c)
    if (strongBetween(a.c, m.c)) return a.kind === 'min' && steps === 1 && !live.some((o) => o.c === a.c) ? far + 8 : null
    if (steps && a.kind === 'number' && live.some((o) => o !== m && o.c === a.c && ['tick', 'value', 'range'].includes(o.t.type))) return null
    if (steps > 2) return null
    // What stands between them has a better claim.
    const between = live.some((o) => o !== m && o.t !== t && (after ? o.i >= m.j && o.j <= a.i : o.i >= a.j && o.j <= m.i) && o.t.type === t.type)
    return far + steps * 4 + (between ? 8 : 0)
  }
  const pairs = sums.flatMap((a) => live.flatMap((m) => { const cost = fits(a, m); return cost === null || cost > 16 ? [] : [{ a, m, cost }] })).sort((x, y) => x.cost - y.cost)
  for (const { a, m } of pairs) {
    if (taken.has(a)) continue
    const have = given.get(m)
    if (have) {
      // "A six, no wait, more like a seven": the last one counts.
      const mid = words.slice(have.j, a.i).map((x) => x.w)
      if (a.i > have.j && a.kind === have.kind && mid.length < 7 && (mid[0] === 'no' || mid.includes('wait') || mid.includes('sorry') || mid.includes('rather') || mid.includes('correction'))) (given.set(m, a), taken.add(a))
      continue
    }
    given.set(m, a)
    taken.add(a)
  }

  // 5. From words to values.
  const day0 = dayBegins(dayOf(sense.now, undefined, 0), 0)
  const all = words.map((x) => x.w).join(' ')
  const night = live.some((m) => (m.t.tag === 'sleep' || m.t.tag === 'woke') && parts[m.c].about === 'me') || /\bthis morning\b/.test(all)
  const facts: Fact[] = []
  const dayShift = (c: number) => (has(parts[c], [['yesterday']]) || (parts[c - 1] && !parts[c].strong && has(parts[c - 1], [['yesterday']])) ? -DAY : 0)
  /** The latest moment before now with this time, at the half of the day that makes sense. */
  const moment = (min: number, sure: boolean, t: Tracker, c: number, pick?: string): number => {
    let m = min
    const words = parts[c]
    if (!sure) {
      const h = Math.floor(min / 60) % 12
      const base = min % 720
      const pm = has(words, [['afternoon'], ['evening'], ['tonight'], ['dinner']]) || pick === 'dinner' || pick === 'lunch'
      const am = has(words, [['morning'], ['breakfast']]) || pick === 'breakfast' || t.tag === 'woke' || (h >= 7 && h < 12)
      m = pm && !(pick === 'lunch' && h === 11) ? base + 720 : am || base + 720 + day0 / MIN > sense.now / MIN && dayShift(c) === 0 ? base : base + 720
    }
    let at = day0 + dayShift(c) + m * MIN
    if (at > sense.now + 5 * MIN) at -= DAY
    return at
  }
  const part = (c: number): number | undefined => {
    for (const [p, min] of DAYPARTS) if (has(parts[c], [p])) return min
  }

  for (const m of live) {
    const p = parts[m.c]
    const { t } = m
    if (p.about === 'other') continue
    const a = given.get(m)
    const not = negated(m)
    let value: number | string | undefined
    let ms: number | undefined
    let give = a?.give
    let span: { start: number; end: number } | undefined
    let used = { i: m.i, j: m.j }
    const use = (x: { i: number; j: number }) => (used = { i: Math.min(used.i, x.i), j: Math.max(used.j, x.j) })

    if (t.type === 'yesno') {
      // Planned and then left: "I was going to go for a walk but then I didn't".
      const next = parts[m.c + 1]
      const left = p.about === 'plan' && next && !next.strong && /\b(?:i|we) (?:didn't|never did)$/.test(words.slice(next.i, next.j).map((x) => x.w).join(' '))
      if (p.about === 'plan' && !left) continue
      value = not || left ? 0 : 1
    } else {
      if (p.about === 'plan') continue
      if (t.type === 'timer') {
        const sleep = t.tag === 'sleep'
        // "Slept seven hours, had a croissant at nine": only times that have to do with a bed are about sleep.
        const abed = (c: number) => !sleep || words.slice(parts[c].i, parts[c].j).some((x) => BED.has(x.w))
        const own = times.filter((x) => (x.c === m.c || (abed(x.c) && (Math.abs(x.c - m.c) <= 2 && !strongBetween(x.c, m.c) && !live.some((o) => o.c === x.c && o.t !== t && (o.t.type === 'timer' || o.t.type === 'tick' || o.t.type === 'choice'))))) && !(x as { used?: boolean }).used)
        const between = own.filter((x) => x.role === 'between').sort((x, y) => Math.abs(x.i - m.i) - Math.abs(y.i - m.i))[0]
        const first = between ?? own.filter((x) => x.role !== 'until' && (sleep || Math.abs(x.c - m.c) < 2)).sort((x, y) => Math.abs(x.c - m.c) - Math.abs(y.c - m.c) || x.i - y.i)[0]
        const last = between || !first ? undefined : own.find((x) => x !== first && x.i > first.i)
        if (a) (ms = a.n * MIN, use(a))
        const mark = (x?: object) => x && Object.assign(x, { used: true })
        const until = (min: number, sure: boolean, start?: number): number => {
          let end = day0 + dayShift(m.c) + min * MIN
          if (sleep) return end > sense.now + 5 * MIN ? end - DAY : end
          if (start === undefined) return moment(min, sure, t, m.c)
          end = start + ((((min * MIN - (start - day0)) % (12 * 60 * MIN)) + 12 * 60 * MIN) % (12 * 60 * MIN))
          return end
        }
        const begins = (min: number, sure: boolean, end?: number): number => {
          if (!sleep || end === undefined) return moment(min, sure, t, m.c)
          // Someone who got up at seven and went to bed at eleven did so at night.
          const options = [end - (((end - day0) / MIN - min + 2880) % 1440) * MIN, ...(sure ? [] : [end - (((end - day0) / MIN - min - 720 + 2880) % 1440) * MIN])]
          const nights = options.filter((s) => end - s > 0 && end - s <= 14 * 60 * MIN).sort((x, y) => x - y)
          return (ms === undefined ? nights[0] : nights.toSorted((x, y) => Math.abs(end - x - ms!) - Math.abs(end - y - ms!))[0]) ?? options[0]
        }
        if (between) {
          const nap = sleep && (words.slice(m.i, m.j).some((x) => x.w.startsWith('nap')))
          const s0 = nap ? moment(between.from, between.sure, { ...t, tag: 'nap' }, m.c) : undefined
          if (s0 !== undefined || !sleep) {
            const start = s0 ?? moment(between.from, between.sure, t, m.c)
            span = { start, end: until(between.to!, between.sure, start) }
            if (nap) span.end = start + ((((between.to! - between.from) % 720) + 720) % 720) * MIN
          } else {
            const end = until(between.to!, between.sure)
            span = { start: begins(between.from, between.sure, end), end }
          }
          mark(between), use(between)
        } else if (first && last) {
          const end = until(last.from, last.sure, sleep ? undefined : begins(first.from, first.sure))
          span = { start: begins(first.from, first.sure, end), end }
          mark(first), mark(last), use(first), use(last)
        } else if (first && ms) {
          const start = first.role === 'at' && /finished|ended/.test(words.slice(p.i, p.j).map((x) => x.w).join(' ')) ? moment(first.from, first.sure, t, m.c) - ms : moment(first.from, first.sure, t, m.c)
          span = { start, end: start + ms }
          mark(first), use(first)
        } else {
          const only = own.filter((x) => x.role === 'until').sort((x, y) => Math.abs(x.i - m.i) - Math.abs(y.i - m.i))[0]
          if (only) {
            const before = sleep ? undefined : times.findLast((x) => x.i < only.i && x !== only && only.c - x.c <= 2)
            const end = until(only.from, only.sure, before ? moment(before.from, before.sure, t, m.c) : undefined)
            if (before) (span = { start: moment(before.from, before.sure, t, m.c), end }), use(before)
            else if (sleep) {
              const since = times.findLast((x) => x.i < only.i && only.c - x.c <= 2)
              if (since) (span = { start: begins(since.from, since.sure, end), end }), use(since)
            } else if (ms) span = { start: end - ms, end }
            mark(only), use(only)
          }
        }
        // From when to when says it better than any guess of how long that was.
        const rough = give && !(span && (!a || Math.abs(span.end - span.start - a.n * MIN) > 1)) ? { give: give === true ? give : give * MIN } : {}
        if (span && ms === undefined) ms = span.end - span.start
        if (ms === undefined || ms <= 0) {
          if (not || m.by === 'model' || sleep) continue
          // It happened, but nobody said for how long. Saying so is better than losing it, if it was the point.
          if (!STARTS.has(w(m.i - 1)) && !['the', 'my', 'to', 'did', 'was'].includes(w(m.i - 1)) && m.i !== p.i) continue
          continue
        }
        if (!span) {
          const guess = sleep && !words.slice(m.i, m.j).some((x) => x.w.startsWith('nap')) ? (sense.wakes ?? 7 * 60) : undefined
          const about = part(m.c)
          const end = guess !== undefined ? Math.min(day0 + dayShift(m.c) + guess * MIN, sense.now) : about !== undefined ? Math.min(day0 + dayShift(m.c) + about * MIN + ms, sense.now) : sense.now + dayShift(m.c)
          span = { start: end - ms, end }
          facts.push({ tag: t.tag, from: words[used.i].from, to: words[used.j - 1].to, ms, ...rough, at: span.start, end: span.end, ...(guess !== undefined || about !== undefined ? { timed: 'guessed' as const } : {}), clause: m.c, by: m.by })
        } else facts.push({ tag: t.tag, from: words[used.i].from, to: words[used.j - 1].to, ms, ...rough, at: span.start, end: span.end, timed: 'said', clause: m.c, by: m.by })
        continue
      }
      if (t.type === 'range') {
        const min = t.min ?? 1
        const max = t.max ?? 5
        if (a) {
          // Nobody measures a mood, so "maybe a seven" is a seven. "Six or seven" is both.
          const by = typeof give === 'number' ? give : 0
          const [low, high] = [a.n - by, a.n + by].map((x) => Math.min(max, Math.max(min, x)))
          value = (low + high) / 2
          give = (high - low) / 2 || undefined
          use(a)
        }
        else {
          const share = howMuch(m, not)
          if (share === undefined) continue
          use(share)
          const step = t.step || 1
          value = min + Math.round(((max - min) * Math.min(1, Math.max(0, share.share))) / step) * step
        }
      } else if (t.type === 'choice') {
        if (!m.pick || not) continue
        // "Push" only means a workout if one was talked about. A meal is a meal.
        const near = live.some((o) => o !== m && (o.t === t && !o.pick || o.t.ask && Object.values(o.t.ask).flat().includes(t.tag)))
        if (!near && !MEALS.has(m.pick.toLowerCase())) continue
        if (w(m.j) === 'break') continue
        value = m.pick
      } else if (t.type === 'text') {
        if (not) continue
      } else {
        if (not && !(a && a.i > m.i)) continue
        if (a) {
          use(a)
          const other = a.unit && t.unit && unitOf(a.unit) !== unitOf(t.unit)
          value = other && convert(a.n, a.unit!, t.unit!, rulesOf(t)) !== null ? `${a.n} ${a.unit}` : a.n
          // Lengths are counted in minutes here, but not by everything that is tracked.
          const each = a.kind === 'min' && t.unit ? (convert(1, 'min', t.unit) ?? 1) : 1
          const turn = (n: number) => Number((n * each).toPrecision(6))
          if (typeof value === 'number') value = turn(value)
          if (typeof give === 'number') give = turn(give)
          if (value === 0) continue
        } else if (t.type === 'tick') {
          if (t.tag === 'woke' && !atNight(m)) continue
          value = 1
        }
        else continue
      }
    }
    let at = sense.now + dayShift(m.c)
    let timed: Fact['timed']
    const own = times.filter((x) => x.c === m.c && x.role === 'at' && !(x as { used?: boolean }).used).sort((x, y) => Math.abs(x.i - m.i) - Math.abs(y.i - m.i))[0]
    const about = part(m.c) ?? (m.pick ? ({ breakfast: 480, brunch: 660, lunch: 750, dinner: 1140, supper: 1140 } as Record<string, number>)[m.pick.toLowerCase()] : undefined)
    if (own && t.type !== 'range') (at = moment(own.from, own.sure, t, m.c, m.pick), timed = 'said', use(own))
    else if (about !== undefined) {
      const x = day0 + dayShift(m.c) + about * MIN
      if (x < sense.now) (at = x, timed = 'guessed')
    }
    facts.push({ tag: t.tag, from: words[used.i].from, to: words[used.j - 1].to, ...(value !== undefined ? { value } : {}), ...(give && value !== undefined ? { give } : {}), at, ...(timed ? { timed } : {}), clause: m.c, by: m.by })
  }

  /** Getting up is not the same as waking up in the night, which is what people count. */
  function atNight(m: Mention): boolean {
    const p = parts[m.c]
    const near = words.slice(p.i, parts[m.c + 1] && !parts[m.c + 1].strong ? parts[m.c + 1].j : p.j).map((x) => x.w).join(' ')
    if (/\b(?:night|again|back to sleep|back asleep|fall back|middle)\b/.test(near)) return true
    const x = times.find((x) => x.c === m.c)
    return !!x && x.from % 720 < 5.5 * 60 && x.from < 720
  }
  function howMuch(m: Mention, not: boolean): { share: number; i: number; j: number } | undefined {
    const p = parts[m.c]
    const scale = m.t.good === 'down' || m.t.tag === 'effort' ? MUCH : FEEL
    const between = (i: number, j: number) => live.some((o) => o !== m && o.t !== m.t && o.i >= i && o.j <= j && ['range', 'timer'].includes(o.t.type) && o.level === undefined)
    // Tired says the same about several things. It goes where people expect it.
    if (m.level !== undefined) {
      const rivals = live.filter((o) => o !== m && o.i === m.i && o.level !== undefined && o.t !== m.t)
      if (rivals.length) {
        const order = night ? ['rested', 'energy'] : ['energy', 'rested']
        const best = [m, ...rivals].sort((x, y) => (order.indexOf(x.t.tag) + 9) % 9 - (order.indexOf(y.t.tag) + 9) % 9)[0]
        if (best !== m) return
      }
      if (live.some((o) => o !== m && o.t === m.t && (given.has(o) || o.i < m.i && o.level !== undefined))) return
      let share = m.level
      let i = m.i
      for (const back of [2, 1]) {
        const x = m.i - back >= p.i ? lookup(words, m.i - back, MORE) : undefined
        if (x && x.to <= m.i) (share += share < 0.5 && x.share > 0 && scale === FEEL ? -x.share : x.share, (i = Math.min(i, m.i - back)))
      }
      if (scale === MUCH && not) return { share: 0.05, i, j: m.j }
      if (not) share = 1 - share
      // "Out of my mind", "through the roof".
      for (let k = m.j; k < Math.min(p.j, m.j + 2); k++) {
        const x = lookup(words, k, { 'out of my mind': 1, 'to the max': 1, 'like crazy': 1 })
        if (x) return { share: 1, i, j: x.to }
      }
      return { share, i, j: m.j }
    }
    if (live.some((o) => o.t === m.t && o !== m && (given.has(o) || (o.level !== undefined && o.c === m.c)))) return
    // The nearest word that says how it was. After the name first, since "mood was good", then before it.
    const span = parts[m.c + 1] && !parts[m.c + 1].strong && parts[m.c + 1].about === 'me' && !live.some((o) => o.c === m.c + 1) && !p.join?.startsWith('because') ? parts[m.c + 1].j : p.j
    let best: { share: number; i: number; j: number; far: number } | undefined
    for (let k = p.i; k < span; ) {
      const x = lookup(words, k, scale)
      if (!x) { k++; continue }
      const far = k >= m.j ? k - m.j : k >= m.i ? 0 : m.i - x.to + 1
      let share = x.share
      if (['not', "wasn't", "isn't", "didn't"].includes(w(k - 1)) && !x.to) share = 1 - share
      const boost = k > p.i ? lookup(words, k - 1, { so: 0.15, very: 0.2, really: 0.25 }) : undefined
      if (boost && scale === FEEL) share += share >= 0.5 ? boost.share : -boost.share
      if (['much', 'a bit'].includes(w(k - 1)) && w(k) === 'better') share = 0.75
      const blocked = k >= m.j ? between(m.j, k) : between(x.to, m.i)
      if (!blocked && far < 7 && (!best || far < best.far)) best = { share, i: k, j: x.to, far }
      k = x.to
    }
    // Names such as "went well" contain the answer.
    const inside = words.slice(m.i, m.j).map((_, k) => lookup(words, m.i + k, scale)).find(Boolean)
    if (inside) return { share: inside.share + 0, i: m.i, j: Math.max(m.j, inside.to) }
    return best
  }

  // "Ninety minutes of focus, then a break": without times, one came after the other, and the last ended just now.
  let end = sense.now
  for (const f of facts.toReversed()) {
    if (f.ms === undefined || f.timed || f.end !== sense.now) continue
    f.end = end
    f.at = end = end - f.ms
  }

  // 6. The same thing said twice in a breath is one thing.
  const seen: Fact[] = []
  for (const f of facts) {
    const t = list.find((x) => x.tag === f.tag)!
    const twin = seen.find((x) => x.tag === f.tag && (Math.abs(x.clause - f.clause) <= (t.type === 'range' ? 0 : 1) || t.type === 'yesno' || (t.type === 'choice' && x.value === f.value)) && !(x.timed === 'said' && f.timed === 'said' && x.at !== f.at))
    const vague = (x: Fact) => x.ms === undefined && (x.value === 1 || x.value === undefined)
    const again = words.some((x) => x.from >= (twin?.to ?? 0) && x.to <= f.to && ['another', 'second'].includes(x.w))
    if (!twin || (t.type !== 'yesno' && t.type !== 'choice' && t.type !== 'text' && (again || (!vague(f) && !vague(twin))))) seen.push(f)
    else if (vague(twin) && !vague(f)) Object.assign(twin, f)
    else if (!twin.timed && f.timed) Object.assign(twin, { at: f.at, timed: f.timed })
  }
  return { facts: seen.sort((a, b) => a.from - b.from), tasks: tasks.map((t) => ({ ...t, text: t.text.trim() })), clauses: parts.map(({ from, to, about, strong }) => ({ from, to, about, strong })) }
}
