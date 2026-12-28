import { contextToken, readDay, whenText } from './contexts'
import { surely } from './nouns'
import { numberAt, orderOf, wordsOf, type Word } from './spoken'
import { sort } from './sort'
import { toTag } from './text'
import { addDays, weekday } from './time'
import type { Noun } from './types'

/**
 * Finds what goes on for days in what someone said: "I'm sick", "we're in Rome until Friday", "mum went home". It
 * becomes the same `+sick(start)` people can write themselves.
 *
 * A wrong one would colour days nobody was ill on, so it only listens to whoever speaks (or to who came to stay), not to
 * wishes, plans without a date, or what happens when. What it is not sure of is marked, to be asked about.
 */
export interface Going {
  name: string
  is: 'on' | 'end'
  first: string
  /** Without one, until further notice. */
  last?: string
  nouns: { name: string; label: string; what: 'place' | 'person'; link: string }[]
  /** Where in the text it was read. */
  from: number
  to: number
  sure: boolean
  /** Goes on already, and nothing was said that would change that. */
  still?: true
}
interface World {
  today: string
  /** What goes on, and who or where with it. */
  on?: { name: string; with: string[] }[]
  /** Everyone and everywhere that is known. */
  names?: { label: string; name: string; what: Noun['what'] }[]
  /** Contexts of one's own, and how they are called. */
  own?: { name: string; label: string }[]
}

const NUMBERS = 'zero|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|twenty|thirty|\\d+'
/** Small words that change nothing about it. */
const ADV = '(?:(?:so|really|still|also|now|officially|finally|already|just|currently|pretty|quite|very|both|all|totally|properly|sadly|only|back|again|a bit|a little|definitely|both) )*'
/** Whoever speaks. At the beginning, people leave themselves out: "still sick", "on holiday since Friday". */
const I = `(?:^(?:(?:so|and|but|then|ugh|well|okay|ok|yeah|today|now|because|tomorrow|yesterday|last weekend|next week|this week|last week) )*|\\b(?:i|we|i'm|we're|i've|we've|i'll|we'll) )`
const BE = '(?:(?:am|are|was|were|been|be|being|will|have|had|got|get to|feel|felt|feeling|getting|going|gonna|to) )*'
const ME = `${I}${ADV}${BE}${ADV}`
/** What may follow, so that "a cold beer" and "sick of it" are something else. */
const THEN = "(?=$| (?:since|for|until|till|til|through|from|all|and(?! tired)|so|today|yesterday|tonight|tomorrow|last|now|this|again|but|which|on|my|i|i'm|we|stayed|slept|at|day|days|just|as|these|because|still|it|it's|in bed|the whole|next)\\b)"
const ILLNESS = '(?:cold|flu|covid|corona|fever|bug|stomach bug|stomach flu|virus|infection|food poisoning|tonsillitis|bronchitis|pneumonia|strep|strep throat|norovirus)'
const FREE = '(?:holidays?|vacations?|vacay|annual leave|leave|summer break|winter break)'
const MY = '(?:(?:my|our|a|the|this|that|some|well|deserved|summer|winter|christmas|easter|paid|family|short|long|little|nice|first|second|whole|bad|nasty|terrible|awful|horrible|mild|slight|high|stupid|stubborn) )*'
const ON_TRIP = `${ME}on ${MY}(?:(?:business|work|road|weekend|city|school) )?trip`
/** Then it did not happen, not to them, or not now. */
const HEDGE = /\b(?:if|when|whenever|unless|hope|hoping|wish|want|wants|wanna|would|i'd|we'd|could|might|may|should|thinking|think of|dream(?:ed|t|ing)?|almost|nearly|usually|always|sometimes|often|never|imagine|love to|like to|used to|cancell?ed|watch(?:ed|ing)?|film|movie|book about|read|reading|every time|last year|years? ago|as a (?:kid|child)|like a|like an|afraid|worried|instead of|need|not)\b|n't\b/
/** Places one goes to on any day. */
const NEAR = new Set('home work bed office gym school town store shop church downtown uni university class hospital doctor dentist kitchen garden bathroom meeting traffic love pain hurry shower car train bus'.split(' '))
const OUT = new Set('lake mountains beach coast sea seaside countryside cabin alps island islands woods'.split(' '))
const NO_NAME = new Set("i i'm i've we monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december christmas easter".split(' '))
const KIN = new Set('mom mum mama mother dad papa father parents brother sister siblings son daughter grandma grandpa grandparents grandmother grandfather aunt uncle cousin cousins niece nephew in-laws friend girlfriend boyfriend roommate family'.split(' '))
const ORDINALS = 'first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth'.split(' ')

interface Time {
  first?: string
  last?: string
  /** From the first to the last word used. */
  i: number
  j: number
}
interface More {
  is?: 'end'
  /** Said without a time, it is about today only. */
  open?: false
  /** Could be anything, so it is asked about unless a time was said. */
  ask?: true
  /** About the week it is said in. */
  week?: true
}
/** With `@` at the end, somewhere has to follow. With `&` in front, someone has to come before it. */
type Rule = [re: string, more?: More]
const RULES: Record<string, Rule[]> = {
  sick: [
    [`${ME}(?:sick|ill|unwell|under the weather)${THEN}`],
    [`${ME}(?:have|got|had|caught|catching|coming down with|came down with|down with|fighting|with|sick with) (?:${MY})${ILLNESS}${THEN}`],
    [`${ME}(?:called|calling|call) in sick\\b`, { open: false }],
    [`${ME}(?:off|home|out|stayed home|staying home|stayed in bed|in bed) sick\\b`],
    [`${ME}(?:took|taking|had|having|have) a sick day\\b`, { open: false }],
    [`\\b(?:no longer|not) (?:sick|ill)(?: any ?more)?\\b`, { is: 'end' }],
    [`\\b(?:my|the|this|that) (?:\\w+ )?${ILLNESS} is ${ADV}(?:gone|over)\\b`, { is: 'end' }],
    [`\\b(?:over|got rid of|recovered from|beat) (?:my|the|this|that) (?:\\w+ )?${ILLNESS}\\b`, { is: 'end' }],
    [`${ME}(?:(?:much|a lot|so much|way|completely|fully) )*(?:better|healthy|recovered|human again|normal again|like (?:a human|myself) again)\\b(?! than)`, { is: 'end' }],
  ],
  holiday: [
    [`${ME}(?:on|off on|enjoying|starting) ${MY}${FREE}\\b`],
    [`\\b(?:my|our|the) (?:\\w+ )?${FREE} (?:(?:has|have|finally|officially|just) )*(?:starts?|started|begins?|began)\\b`],
    [`\\bfirst day of (?:my|our|the) (?:\\w+ )?${FREE}\\b`],
    [`${ME}(?:took|taking|take|have|having|had|got) (?:the|a|this) (?:whole )?day off\\b`, { open: false }],
    [`${ME}(?:took|taking|take|have|having|got) (?:the|a|this) (?:whole |rest of the )?week off\\b`, { week: true }],
    [`${ME}(?:have|having|got|taking) (?:${NUMBERS}) (?:days|weeks) off\\b`],
    [`\\b(?:holidays?|vacation|leave|break) (?:is|are) ${ADV}(?:over|done|finished|at an end)\\b`, { is: 'end' }],
    [`\\blast day of (?:my|our|the) (?:\\w+ )?${FREE}\\b`, { is: 'end' }],
    [`\\bback (?:from|after) (?:my|our|the) (?:\\w+ )?${FREE}\\b`, { is: 'end' }],
    [`^(?:${ADV})(?:i'm |we're )?${ADV}back (?:at|to) (?:work|the office)\\b`, { is: 'end' }],
  ],
  travel: [
    [`${ME}(?:flying|flew|travell?ing|travell?ed|heading|headed|off|on (?:my|our|the) way|going|taking the train|took the train) (?:(?:over|up|down|out|back) )*to @`],
    [`${ME}(?:driving|drove) (?:(?:over|up|down|out) )*to @`, { open: false }],
    [`${ME}(?:arrived|landed|touched down|checked in|made it|here) (?:in|at|to) @`],
    [`${ON_TRIP} (?:to|in|through|around) @`],
    [`${ON_TRIP}${THEN}`],
    [`${ME}(?:(?:staying|stay|spending (?:a few days|some time|the week|the weekend|a week)|visiting|over|here) )?(?:in|at|visiting) @`, { ask: true }],
    [`${ME}(?:travell?ing|on the road) (?:in|through|around) @`],
    [`${ME}(?:travell?ing|on the road)${THEN}`],
    [`\\b(?:back home|home again|back at home|home sweet home|finally home)\\b`, { is: 'end' }],
    [`\\b(?:back|home|returned) from @`, { is: 'end' }],
    [`\\b(?:back|home|returned) from (?:my|our|the) (?:\\w+ )?trip\\b`, { is: 'end' }],
  ],
  visitors: [
    [`\\b(?:have|having|got|hosting|had) (?:some |our |a few )?(?:visitors|guests|house ?guests|friends staying|family staying|people staying)\\b(?! (?:for|over for) (?:dinner|lunch|coffee|breakfast|drinks))`],
    [`& (?:(?:is|are|'s|has|have|been|just|now|still|finally|currently|also) )*(?:staying|visiting|in town|come to (?:stay|visit)|came to (?:stay|visit)|coming to (?:stay|visit)|coming to stay|moved in for)(?=$| (?:with (?:me|us)|at (?:my|our)|me|us|here|over|from|for|until|till|through|this|next|again|and|since|today|tomorrow|on|which|so|but|now|they're|the whole|all)\\b)`],
    [`& (?:(?:is|are|'s|has|have|just|now|finally) )*(?:got here|arrived|here)\\b`, { ask: true }],
    [`& (?:(?:has|have|just|already|finally|both) )*(?:left|went home|went back home|flew home|drove home|flew back|drove back|headed home|is gone|are gone)\\b`, { is: 'end' }],
    [`\\b(?:visitors|guests) (?:(?:have|are|just|finally|all) )*(?:left|gone|went home)\\b`, { is: 'end' }],
  ],
  period: [
    [`\\b(?:got|on|started|have|having|getting) my period${THEN}`],
    [`\\bmy period (?:(?:has|just|finally|also) )*(?:started|starts|came|arrived|began|is here)\\b`],
    [`\\bfirst day of my period\\b`],
    [`\\bmy period (?:is|has) (?:(?:finally|almost not) )*(?:over|done|finished|ended|stopped)\\b`, { is: 'end' }],
    [`\\bmy period (?:ended|stopped)\\b`, { is: 'end' }],
  ],
  busy: [
    [`\\b(?:this is|it's|it is|it's been|having|have|had|what|in|got|a) (?:(?:such|a|really|very|super|crazy|insanely|another|pretty|quite|an) )*(?:busy|hectic|insane|packed|stressful|crazy) week\\b`, { week: true }],
    [`\\bthis week is (?:(?:so|really|very|super|crazy|insanely|pretty|going to be) )*(?:busy|hectic|insane|packed|crazy)\\b`, { week: true }],
    [`\\bcrunch time\\b`],
    [`${ME}(?:swamped|snowed under)\\b`],
  ],
}
const compile = ([re, more = {}]: Rule) => ({
  ...more,
  slot: re.endsWith('@') ? ('place' as const) : re.startsWith('&') ? ('person' as const) : undefined,
  re: re.endsWith('@') ? new RegExp(re.slice(0, -1), 'g') : re.startsWith('& ') ? new RegExp(`^${re.slice(2)}`) : new RegExp(re),
})
const COMMON_RULES = Object.entries(RULES).map(([name, list]) => ({ name, list: list.map(compile) }))
/** Other names people give the common ones. */
const ALSO: Record<string, string[]> = {
  sick: ['ill', 'illness', 'unwell'], holiday: ['vacation', 'holidays', 'leave'], travel: ['trip', 'travelling', 'traveling', 'away'],
  visitors: ['visitor', 'guests', 'visit'], period: ['menstruation'], busy: ['busy_time', 'busy_week'],
}

/** A day, from the most words that make one: "the third of january", "next friday", "the 28th". */
function dayAt(words: Word[], i: number, end: number, today: string, way: 'next' | 'last'): { day: string; to: number } | undefined {
  let k = i
  while (k < end && ['the', 'on', 'this'].includes(words[k].w)) k++
  const w = (n: number) => (n < end ? words[n]?.w ?? '' : '')
  if (w(k) === 'end' && w(k + 1) === 'of') {
    const what = w(k + 2) === 'the' || w(k + 2) === 'this' ? k + 3 : k + 2
    if (w(what) === 'week') return { day: readDay('sunday', today, 'next')!, to: what + 1 }
    if (w(what) === 'month') return { day: addDays(`${addDays(`${today.slice(0, 7)}-28`, 4).slice(0, 7)}-01`, -1), to: what + 1 }
  }
  if (w(k) === 'weekend') return { day: readDay('sunday', today, 'next')!, to: k + 1 }
  if (w(k) === 'next' && w(k + 1) === 'week') return { day: readDay('monday', addDays(today, 1), 'next')!, to: k + 2 }
  if (w(k) === 'last' && w(k + 1) === 'week') return { day: addDays(today, -7), to: k + 2 }
  // Ordinals become digits: "third", "twenty first", "28 th".
  const parts: { text: string; to: number; nth?: number }[] = []
  for (let n = k; n < Math.min(end, k + 6); ) {
    const one = ORDINALS.indexOf(w(n)) + 1 || orderOf(w(n))
    const tens = ({ twenty: 20, thirty: 30 } as Record<string, number>)[w(n)]
    const next = tens ? ORDINALS.indexOf(w(n + 1)) + 1 : 0
    if (next && next < 10) (parts.push({ text: String(tens + next), nth: tens + next, to: n + 2 }), (n += 2))
    else if (one) (parts.push({ text: String(one), nth: one, to: n + 1 }), n++)
    else if (/^\d{1,2}$/.test(w(n)) && /^(?:st|nd|rd|th)$/.test(w(n + 1))) (parts.push({ text: w(n), nth: Number(w(n)), to: n + 2 }), (n += 2))
    else (parts.push({ text: w(n), to: n + 1 }), n++)
  }
  for (let n = Math.min(4, parts.length); n > 0; n--) {
    const day = readDay(parts.slice(0, n).map((p) => p.text).join(' ').replace(' of the ', ' of '), today, way)
    if (day) return { day, to: parts[n - 1].to }
  }
  const nth = parts[0]?.nth
  if (nth && nth <= 31) {
    for (let d = today, n = 0; n < 62; n++, d = addDays(d, way === 'next' ? 1 : -1)) if (Number(d.slice(8)) === nth) return { day: d, to: parts[0].to }
  }
}

/** "Until Friday", said on a Friday: whoever means today says so. */
const ahead = (d: { day: string; to: number } | undefined, words: Word[], i: number, today: string) =>
  d && d.day === today && words.slice(i, d.to).some((x) => /day$/.test(x.w) && x.w !== 'today') ? { ...d, day: addDays(d.day, 7) } : d

/** From when to when, in some of the words. */
function timeOf(words: Word[], i0: number, end: number, today: string, past: boolean, perfect: boolean, near: boolean): Time | undefined {
  const w = (n: number) => (n >= i0 && n < end ? words[n].w : '')
  const all = words.slice(i0, end).map((x) => x.w).join(' ')
  // "Next week, from Monday to Wednesday": seen from then.
  const base = /\bnext week\b/.test(all) ? dayAt([{ w: 'next' }, { w: 'week' }] as Word[], 0, 2, today, 'next')!.day : today
  const way = past ? 'last' : 'next'
  let out: Time | undefined
  const put = (t: Partial<Time> & { i: number; j: number }) => (out = { ...out, ...t, i: Math.min(out?.i ?? t.i, t.i), j: Math.max(out?.j ?? t.j, t.j) })
  for (let i = i0; i < end; i++) {
    if (['until', 'till', 'til', 'through', 'thru'].includes(w(i)) || (w(i) === 'to' && out?.first !== undefined && out.j === i)) {
      const from = out?.first && out.first > base ? out.first : base
      const d = ahead(dayAt(words, i + 1, end, out?.first && past ? out.first : from, 'next'), words, i, today)
      if (d) (put({ last: d.day, i, j: d.to }), (i = d.to - 1))
    } else if (w(i) === 'since' || w(i) === 'from') {
      const d = dayAt(words, i + 1, end, w(i) === 'since' ? today : base, w(i) === 'since' || past ? 'last' : 'next')
      if (d) (put({ first: d.day, i, j: d.to }), (i = d.to - 1))
    } else if (['for', 'another', 'next'].includes(w(i)) || (w(i) !== '' && /^(?:days|nights|weeks)$/.test(w(i + 1)))) {
      let k = ['for', 'another', 'next'].includes(w(i)) ? i + 1 : i
      while (['the', 'next', 'another', 'only', 'just'].includes(w(k))) k++
      if (w(i) === 'for' && w(k) === 'weekend') {
        put({ first: weekday(base) === 0 ? base : readDay('saturday', base, 'next')!, last: readDay('sunday', base, 'next')!, i, j: k + 1 })
        continue
      }
      const n = numberAt(words.slice(0, end), k)
      const unit = n && { day: 1, days: 1, night: 1, nights: 1, week: 7, weeks: 7, month: 30, months: 30 }[w(n.to)]
      // Nights are one day more, but people say "for three days" and "for three nights" about the same trip.
      if (n && unit && n.n > 0 && n.n * unit < 400 && w(n.to + 1) !== 'ago') {
        const days = Math.ceil(n.n * unit)
        if (perfect) put({ first: addDays(today, 1 - days), i, j: n.to + 1 })
        else if (!past) put({ last: `+${days}`, i, j: n.to + 1 })
        i = n.to
      }
    } else if (near) continue
    else if (w(i) === 'yesterday') put({ first: addDays(today, -1), last: addDays(today, -1), i, j: i + 1 })
    else if (w(i) === 'tomorrow') put({ first: addDays(today, 1), i, j: i + 1 })
    else if (w(i) === 'last' && w(i + 1) === 'week') (put({ first: addDays(readDay('monday', today, 'last')!, -7), last: addDays(readDay('monday', today, 'last')!, -1), i, j: i + 2 }), i++)
    else if (w(i) === 'last' && w(i + 1) === 'weekend') {
      const sunday = addDays(readDay('monday', today, 'last')!, -1)
      put({ first: addDays(sunday, -1), last: sunday, i, j: i + 2 })
      i++
    } else if (['this', 'the', 'over'].includes(w(i)) && w(i + 1) === 'weekend' && !past) (put({ first: weekday(today) === 0 ? today : readDay('saturday', today, 'next')!, last: readDay('sunday', today, 'next')!, i, j: i + 2 }), i++)
    else if (['all', 'whole', 'entire'].includes(w(i)) && w(i + 1) === 'week') (put(past || perfect ? { first: readDay('monday', today, 'last')!, last: today, i, j: i + 2 } : { last: readDay('sunday', today, 'next')!, i, j: i + 2 }), i++)
    else if (['all', 'whole', 'entire'].includes(w(i)) && w(i + 1) === 'day') (put({ first: today, last: today, i, j: i + 2 }), i++)
    else if (w(i) === 'on') {
      const read = dayAt(words, i + 1, end, base, way)
      const d = past ? read : ahead(read, words, i, today)
      if (!d) continue
      put({ first: d.day, ...(past ? { last: d.day } : {}), i, j: d.to })
      const also = words[d.to]?.w === 'and' ? dayAt(words, d.to + 1, words.length, d.day, 'next') : undefined
      if (also && also.day === addDays(d.day, 1)) (put({ last: also.day, i, j: also.to }), (i = also.to - 1))
      else i = d.to - 1
    }
  }
  if (!out && base !== today) return { first: base, last: addDays(base, 6), i: i0, j: i0 }
  if (out?.last?.startsWith('+')) out.last = addDays(out.first ?? base, Number(out.last.slice(1)) - 1)
  return out
}

export function goingOn(text: string, world: World): Going[] {
  const { today, names = [], on = [], own = [] } = world
  const words = wordsOf(text)
  if (!words.length) return []
  const clauses = sort(text, [], { now: Date.parse(`${today}T12:00:00`) }).clauses.map((c) => {
    const i = words.findIndex((x) => x.from >= c.from)
    return { ...c, i, j: words.findLastIndex((x) => x.to <= c.to) + 1 }
  }).filter((c) => c.i >= 0 && c.j > c.i)

  const byLabel = new Map(names.map((x) => [x.label.toLowerCase(), x]))
  /** Somewhere, or someone, at this word. */
  const nounAt = (i: number, end: number, what: 'place' | 'person'): { noun: Going['nouns'][number]; to: number } | undefined => {
    let k = i
    while (k < end && ['the', 'my', 'our'].includes(words[k].w)) k++
    if (k >= end) return
    const link = what === 'place' ? 'to' : 'with'
    for (let n = Math.min(4, end - k); n > 0; n--) {
      const part = words.slice(k, k + n)
      const known = byLabel.get(part.map((x) => x.w).join(' '))
      if (known) return known.what === what && !NEAR.has(known.name) ? { noun: { name: known.name, label: known.label, what, link }, to: k + n } : undefined
    }
    const { w } = words[k]
    if (what === 'person' ? KIN.has(w) : OUT.has(w)) return { noun: { name: toTag(w), label: w, what, link }, to: k + 1 }
    let n = k
    while (n < Math.min(end, k + 3) && words[n].big && !NO_NAME.has(words[n].w) && (n === k || !words[n].gap)) n++
    // The first word of a sentence is always written like a name.
    if (n === k || NEAR.has(w) || (k === 0 || words[k].gap === '.' ? what === 'place' : false)) return
    const label = text.slice(words[k].from, words[n - 1].to)
    if (surely(toTag(label)) === (what === 'place' ? 'person' : 'place') || !toTag(label)) return
    return { noun: { name: toTag(label), label, what, link }, to: n }
  }
  const allAt = (i: number, end: number): { nouns: Going['nouns']; to: number } | undefined => {
    const nouns: Going['nouns'] = []
    let to = i
    for (let k = i; ; ) {
      const x = nounAt(k, end, 'person')
      if (!x) break
      nouns.push(x.noun)
      to = x.to
      if (words[to]?.w !== 'and' || to + 1 >= end) break
      k = to + 1
    }
    return nouns.length ? { nouns, to } : undefined
  }

  const out: Going[] = []
  const has = new Set(own.map((c) => c.name))
  const called = (name: string) => (has.has(name) ? name : (ALSO[name].find((x) => has.has(x)) ?? name))
  const common = COMMON_RULES.map((r) => ({ ...r, kind: r.name, name: called(r.name) }))
  const taken = new Set(common.map((r) => r.name))
  const mine = own.filter((c) => !taken.has(c.name)).flatMap((c) => {
    const labels = [...new Set([c.label.toLowerCase(), c.name.split('.').at(-1)!.replaceAll('_', ' ')])].filter((l) => l.length > 2).map((l) => l.replace(/[^\p{L}\p{N} ]/gu, '.'))
    if (!labels.length) return []
    const label = `(?:${labels.join('|')})`
    const rules: Rule[] = [
      [`${ME}(?:on|in|having|doing) ${MY}${label}${THEN}`],
      [`\\b${label} (?:(?:has|have|finally|officially|just) )*(?:starts?|started|begins?|began)\\b`],
      [`\\bfirst day of ${MY}${label}\\b`],
      [`\\b${label} (?:is|are) ${ADV}(?:over|done|finished)\\b`, { is: 'end' }],
      [`\\b(?:last day of|done with|finished with) ${MY}${label}\\b`, { is: 'end' }],
    ]
    return [{ kind: c.name, name: c.name, list: rules.map(compile) }]
  })

  clauses.forEach((c, at) => {
    const list = words.slice(c.i, c.j).map((x) => x.w)
    const starts: number[] = []
    let s = ''
    for (const w of list) (starts.push(s.length), (s += `${w} `))
    s = s.trimEnd()
    const wordAt = (pos: number) => c.i + starts.findLastIndex((x) => x <= pos)
    const raw = text.slice(c.from, c.to).toLowerCase()
    for (const { name, kind, list: rules } of [...common, ...mine]) {
      for (const rule of rules) {
        let nouns: Going['nouns'] = []
        // The words it was read from, `i` to before `j`.
        let i = -1
        let j = 0
        if (rule.slot === 'person') {
          // Whoever it is comes first: "my parents are visiting".
          for (let k = c.i; k < c.j && i < 0; k++) {
            const who = allAt(k, c.j)
            if (!who) continue
            const m = rule.re.exec(list.slice(who.to - c.i).join(' '))
            if (m) {
              ;[nouns, i, j] = [who.nouns, k, who.to + m[0].trim().split(' ').length]
              // "Mom and Dad are staying": the first may be in a clause of its own.
              for (let b = i - 2; words[i - 1]?.w === 'and' && b >= Math.max(0, i - 5); b--) {
                const first = nounAt(b, i - 1, 'person')
                if (first?.to === i - 1 && !nouns.some((n) => n.name === first.noun.name)) {
                  ;[nouns, i] = [[first.noun, ...nouns], b]
                  break
                }
              }
            }
            else k = who.to - 1
          }
        } else if (rule.slot === 'place') {
          for (const m of s.matchAll(rule.re)) {
            const k = starts.indexOf(m.index + m[0].length)
            const place = k < 0 ? undefined : nounAt(c.i + k, c.j, 'place')
            if (!place) continue
            ;[nouns, i, j] = [[place.noun], wordAt(m.index), place.to]
            break
          }
        } else {
          const m = rule.re.exec(s)
          if (m) [i, j] = [wordAt(m.index), wordAt(m.index + m[0].trimEnd().length - 1) + 1]
        }
        if (i < 0) continue
        const is = rule.is ?? 'on'
        const going = on.find((o) => o.name === name || o.name.startsWith(`${name}.`))
        // Someone else's, unless it is about who came to stay.
        if (c.about === 'other' && rule.slot !== 'person') continue
        if (kind === 'sick' && is === 'on' && words[j]?.w === 'and' && words[j + 1]?.w === 'tired') continue
        const before = s.slice(0, (starts[j - c.i] ?? s.length + 1) - 1)
        if (is === 'on' && (HEDGE.test(before) || HEDGE.test(words.slice(j, Math.min(c.j, j + 3)).map((x) => x.w).join(' ')))) continue
        if (is === 'end') {
          const other = kind === 'travel' && !going ? on.find((o) => o.name.split('.')[0] === called('holiday') && (nouns.length ? nouns.some((n) => o.with.includes(n.name)) : o.with.length > 0)) : undefined
          const ends = going ?? other
          // Nothing to end, or someone else left.
          if (!ends || /\b(?:almost|nearly|if|when|hope|wish|until|not (?:yet|over))\b/.test(before) || (rule.slot === 'person' && !nouns.some((n) => ends.with.includes(n.name)))) continue
          push({ name: ends.name, is, first: today, last: today, nouns: rule.slot === 'person' ? nouns.filter((n) => ends.with.includes(n.name)) : [], from: words[i].from, to: words[j - 1].to, sure: true })
          break
        }
        const said = words.slice(i, j).map((x) => x.w).join(' ')
        const perfect = /\b(?:been|have had|i've had|we've had)\b/.test(said) || (/^(?:i've|we've|have)\b/.test(said) && /\bhad\b/.test(said))
        const past = !perfect && /\b(?:was|were|had|felt|took)\b/.test(said) && !/\bcame down\b/.test(said)
        let t = timeOf(words, c.i, c.j, today, past, perfect, false)
        let end = c.j
        // "They got here today, they're staying until Thursday".
        for (const near of [clauses[at + 1], clauses[at + 2], clauses[at - 1]]) {
          if (t?.last || t?.first || !near || (near === clauses[at - 1] ? c.strong : near.strong)) continue
          const other = words.slice(near.i, near.j).map((x) => x.w).join(' ')
          if (near.j - near.i > 6 && !/\b(?:stay|staying|here|there|away|off|back|home)\b/.test(other)) continue
          if (/\b(?:meeting|deadline|appointment|work(?:ed|ing)?|slept|focus|meetings)\b/.test(other)) continue
          t = timeOf(words, near.i, near.j, today, past, perfect, true)
          if (t && near !== clauses[at - 1]) end = near.j
        }
        // In or at somewhere, or visiting someone, with whom: "in Rome with Sam".
        if (['travel', 'holiday'].includes(kind)) {
          if (!nouns.length && ['in', 'to', 'at'].includes(words[j]?.w) && j + 1 < c.j) {
            const place = nounAt(j + 1, c.j, 'place')
            if (place) (nouns = [{ ...place.noun, link: words[j].w }], j = place.to)
          }
          for (let k = j; k < c.j; k++) {
            const who = words[k].w === 'with' ? allAt(k + 1, c.j) : undefined
            if (who) { nouns = [...nouns, ...who.nouns]; j = Math.max(j, who.to); break }
          }
        }
        let [first, last] = [t?.first, t?.last]
        const week = rule.week && !last
        if (week) [first, last] = past || perfect || /\bwhat a\b/.test(s) ? [readDay('monday', today, 'last')!, today] : [first ?? today, readDay('sunday', first ?? today, 'next')!]
        else if (!first && !last && (past || rule.open === false)) first = last = today
        // There and back in a day.
        if (kind === 'travel' && /\band back\b/.test(s)) first = last = first ?? today
        first ??= today
        // It cannot go on before it began.
        if (first > today && !last) last = first
        if (last && last < first) last = undefined
        const still = !!going && !t && !week && first === today
        // Someone may live there. With a length, or on the way, nobody does.
        const sure = !(rule.ask && !t?.last && !t?.first && !(going && kind === 'travel')) && !/\b(?:maybe|probably|perhaps|possibly)\b/.test(raw)
        // Being somewhere once, without saying when, is a memory.
        if (rule.ask && past && !t) continue
        push({ name: going?.name ?? name, is, first, ...(last && !still ? { last } : {}), nouns, from: words[Math.min(i, t && t.i < t.j && t.i >= c.i && t.i < c.j ? t.i : i)].from, to: words[Math.max(j, t && t.j <= end ? t.j : j) - 1].to, sure, ...(still ? { still } : {}) })
        break
      }
    }
  })

  function push(g: Going) {
    const twin = out.find((x) => x.name === g.name)
    if (twin) {
      // Said twice, the second time with more: "I'm sick, I've been sick since Friday".
      if (twin.is === g.is && twin.first === today && !twin.last && (g.first !== today || g.last)) Object.assign(twin, g, { nouns: twin.nouns.length ? twin.nouns : g.nouns })
      else if (twin.is === g.is && !twin.nouns.length) twin.nouns = g.nouns
      twin.sure ||= g.sure
      return
    }
    // On holiday in Rome is not a trip to Rome as well.
    const away = [called('holiday'), called('travel')]
    const same = away.includes(g.name) && out.find((x) => away.includes(x.name) && x.from < g.to && g.from < x.to)
    if (same) return
    out.push(g)
  }
  return out
}

/** What stands in the note for it, seen from a day. */
export function goingToken(g: Going, day: string): string {
  const raw = g.is === 'end' ? 'end' : g.still ? '' : whenText(g.first, g.last, day)
  return contextToken(g.name, raw, g.nouns.map((n, i) => `${n.link === 'with' && g.nouns[i - 1]?.link === 'with' ? 'and' : n.link} @${n.name}`).join(' '))
}
