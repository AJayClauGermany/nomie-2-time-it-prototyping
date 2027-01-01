import type { Context, Note, Noun, Span, Tracker } from './types'
import { COMMON, covers, daysOf, episodesOf, isOf, isOn, nounsOf, timeIn, type Episode, type Mention } from './contexts'
import { giveOfDay, through, together } from './about'
import { oneOf, rises, wayOf, type Way } from './adding'
import { derive, givesAt, type Rule } from './derive'
import { arithmetic, parse } from './formula'
import { pickIn, tokens, type Token, type Value } from './text'
import { Days } from './days'
import { guess } from './nouns'
import { addDays, HOUR, minuteOf, MIN } from './time'
import { giveOfSpan, life } from './span'
import { labelOf, lineOf, takesAfter } from './tree'
import { isMeasure, share, unitOf } from './units'
import { asOf, giveOf, ROUGHLY, rulesOf, unitFor, worth } from './worth'

/** One value of a tracker, wherever it came from. */
export interface Sample {
  tag: string
  at: number
  off: number
  day: string
  /** Milliseconds for time, otherwise the number that was written. */
  value: number
  word?: string
  note?: Note
  span?: Span
  /** Worked out from what something was made of. */
  estimate?: true
  /** How far off it may be either way, if it was not given exactly. */
  by?: number
  /** The longer name it was written under, for what counts for a shorter one as well. */
  full?: string
}

/** How many times what stands on its packet something was. No tag can have this name. */
export const PACKETS = '×'
/** Something about one thing that was logged. `said`: it was not worked out. */
export interface Fact {
  value: number
  by?: number
  said?: true
}
const NOTHING: ReadonlyMap<string, Fact> = new Map()

/** What the index has to know of a card. */
type Card = Pick<Context, 'name' | 'label'> & Partial<Pick<Context, 'apart' | 'quiet' | 'hides'>>
const NONE: ReadonlySet<string> = new Set()
const cache = new WeakMap<Note, Token[]>()
export function tokensOf(note: Note): Token[] {
  let t = cache.get(note)
  if (!t) cache.set(note, (t = tokens(note.text)))
  return t
}

/** So many of it, as if someone had written that. */
const countOf = ({ value: n, by }: Fact, unit: string | undefined): Value => ({ kind: 'number', n, ...(unit ? { unit } : {}), ...(by ? { about: true as const, by } : {}) })

/** Everything insights and views ask for, worked out once per change. */
export class Index {
  notes: Note[]
  spans: Span[]
  readonly trackers: Map<string, Tracker>
  readonly bySpan: Map<string, Note[]> = new Map()
  readonly samples = new Map<string, Sample[]>()
  readonly people = new Map<string, Sample[]>()
  readonly contexts = new Map<string, Sample[]>()
  /** The same, as it was written. */
  mentions: Mention[] = []
  readonly #cards: Map<string, Card>
  readonly #nouns: Map<string, Pick<Noun, 'what'> & Partial<Pick<Noun, 'label'>>>
  readonly #kinds = new Map<string, Noun['what']>()
  #away: Set<string> | undefined
  #typical = new Map<string, Map<string, number>>()
  #episodes: Episode[] | undefined
  #during = new Map<string, Set<string>>()
  /** Days on which something was there, but nobody said how much. They are not days without any. */
  readonly #unknown = new Map<string, Set<string>>()
  /** What was noted, and what ended, on each day. */
  readonly #on = new Map<string, { notes: Note[]; spans: Span[] }>()
  /** Days with anything on them, in order. */
  readonly days: string[]
  /** What counts as one day. */
  readonly calendar: Days
  #daily = new Map<string, Map<string, number>>()
  readonly #give = new Map<string, Map<string, number>>()
  readonly #spread = new Map<string, Set<string>>()
  /** The unit of what was never given one: the first that was written with it. */
  readonly #units: Map<string, string>
  readonly #rules = new Map<string, Rule[]>()
  #changes = new Map<string, number[]>()
  readonly #asWritten: boolean

  constructor(
    notes: Note[],
    spans: Span[],
    trackers: Tracker[],
    readonly now: number,
    /** The hour a day begins at. With `bySleep`, only where no night was recorded. */
    readonly dayStart = 4,
    readonly bySleep = false,
    /** `before` holds everything that ended before the first of these, already worked out. */
    more: { calendar?: Days; before?: Index; /** Contexts from before the first of these, which may still go on. */ mentions?: Mention[]; /** The cards behind contexts. */ cards?: Card[]; /** What stands behind an @, where someone said so. */ nouns?: (Pick<Noun, 'name' | 'what'> & Partial<Pick<Noun, 'label'>>)[]; /** Takes numbers as they stand, whatever their unit, to compare them with another app. */ asWritten?: boolean } = {},
  ) {
    this.#asWritten = !!more.asWritten
    this.#cards = new Map(more.cards?.map((c) => [c.name, c]))
    this.#nouns = new Map(more.nouns?.map((n) => [n.name, n]))
    this.calendar = more.calendar ?? new Days(dayStart, bySleep ? spans.filter((s) => s.tag === 'sleep') : undefined, now)
    const { before } = more
    this.#units = new Map(before ? before.#units : [])
    if (before) this.bySpan = new Map(before.bySpan)
    this.notes = notes.toSorted((a, b) => a.at - b.at)
    this.spans = spans.toSorted((a, b) => a.start - b.start)
    this.trackers = new Map(trackers.map((t) => [t.tag, t]))
    const on = (day: string) => this.#on.get(day) ?? this.#on.set(day, { notes: [], spans: [] }).get(day)!
    const push = (map: Map<string, Sample[]>, s: Sample) => {
      const list = map.get(s.tag)
      if (list) list.push(s)
      else map.set(s.tag, [s])
    }
    for (const note of this.notes) {
      if (note.span) {
        const list = this.bySpan.get(note.span)
        if (list && list !== before?.bySpan.get(note.span)) list.push(note)
        else this.bySpan.set(note.span, [...(list ?? []), note])
      }
      const day = this.dayOf(note.at, note.off)
      on(day).notes.push(note)
      const goesOn = !!note.more && (this.notes.some((n) => n.id === note.more) || !!before?.notes.some((n) => n.id === note.more))
      this.#read(tokensOf(note), { at: note.at, off: note.off, day, note }, push, goesOn)
    }
    for (const span of this.spans) {
      const end = span.end ?? now
      const day = this.dayOf(end, span.endOff ?? span.off)
      on(day).spans.push(span)
      const l = life(span, this.bySpan.get(span.id) ?? [], now)
      const give = giveOfSpan(span, l.active)
      const by = give === true ? l.active * ROUGHLY : give
      for (const tag of lineOf(span.tag)) push(this.samples, { tag, at: end, off: span.endOff ?? span.off, day, value: l.active, span, ...(by ? { by } : {}) })
    }
    for (const list of this.samples.values()) list.sort((a, b) => a.at - b.at)
    if (more.mentions) this.mentions = more.mentions
    if (before) {
      this.mentions = [...before.mentions, ...this.mentions]
      this.notes = [...before.notes, ...this.notes]
      this.spans = [...before.spans, ...this.spans].sort((a, b) => a.start - b.start)
      for (const kind of ['samples', 'people', 'contexts'] as const) {
        for (const [tag, list] of before[kind]) {
          const own = this[kind].get(tag)
          this[kind].set(tag, own ? [...list, ...own] : list)
        }
      }
      for (const [tag, days] of before.#unknown) this.#unknown.set(tag, days.union(this.#unknown.get(tag) ?? new Set()))
      for (const [day, old] of before.#on) {
        const own = this.#on.get(day)
        this.#on.set(day, own ? { notes: [...old.notes, ...own.notes], spans: [...old.spans, ...own.spans] } : old)
      }
    }
    this.days = [...this.#on.keys()].sort()
  }

  /** Turns what is written into samples, for the name itself and for every shorter one. */
  #read(list: Token[], base: Pick<Sample, 'at' | 'off' | 'day' | 'note'>, push: (map: Map<string, Sample[]>, s: Sample) => void, goesOn: boolean, hidden = false, around: ReadonlySet<string> = NONE) {
    for (const [i, t] of list.entries()) {
      let v = t.value
      const line = lineOf(t.name)
      if (t.type !== 'tracker') {
        const map = t.type === 'person' ? this.people : this.contexts
        if (t.type === 'context' && base.note) {
          const [raw, nouns] = [timeIn(t), nounsOf(base.note.text, list, i)]
          this.mentions.push({ name: t.name, ...(raw ? { raw } : {}), ...(nouns.length ? { with: nouns } : {}), note: base.note })
        }
        for (const tag of line) push(map, { ...base, tag, value: t.type === 'context' && v.kind === 'number' ? v.n : 1 })
        if (t.parts) this.#read(t.parts, base, push, goesOn, hidden, around)
        continue
      }
      const facts = hidden ? NOTHING : this.follows(t, base.at)
      const own = this.def(t.name, base.at)
      // "Cookies with 320 kcal" says how many it were, only in another way.
      const n = v.kind === 'none' && !goesOn && !this.#asWritten && (own?.type === 'tick' || own?.type === 'value') ? facts.get('n') : undefined
      if (n && n.value !== worth(v, t.raw, own)) v = countOf(n, unitFor(own!))
      for (const tag of hidden ? [] : line) {
        let def = this.def(tag, base.at)
        // What counts for cookies in general was on the packet of these.
        if (def && !def.same && own?.same) def = { ...def, same: own.same }
        const type = def?.type
        // `#sleep` in a sentence mentions it, but nothing was measured.
        if (type === 'timer' && (v.kind === 'none' || v.kind === 'word')) continue
        const word = v.kind === 'word' && (this.#asWritten || !type || !['value', 'range', 'yesno'].includes(type)) && worth(v, t.raw, def) !== 0
        if (word || (type === 'choice' && pickIn(t))) push(this.samples, { ...base, tag, value: 1, word: pickIn(t) })
        else {
          if (v.kind === 'number' && v.unit && isMeasure(v.unit) && !def?.unit && (!def || type === 'value') && !this.#units.has(tag)) this.#units.set(tag, unitOf(v.unit))
          const unit = this.unit(tag)
          const full = tag === t.name ? {} : { full: t.name }
          // What was never set up can still be known: nobody's body weight adds up.
          const plain = !!def?.unit || (!unit && (!!def || this.wayOf(tag) === 'sum'))
          const as: Tracker | undefined = plain ? def : { ...(def ?? { id: tag, tag, label: tag, emoji: '', colour: 'blue', type: 'value' }), unit }
          const n = this.#asWritten ? worth(v, undefined, undefined) : worth(v, t.raw, as, base.at)
          const by = this.#asWritten ? undefined : giveOf(v, t.raw, as, base.at)
          // The rest of the same coffee is not another one.
          const rest = goesOn && v.kind === 'none'
          if (n !== null || rest) push(this.samples, { ...base, tag, value: rest ? 0 : n!, ...full, ...(by ? { by } : {}) })
          else (this.#unknown.get(tag) ?? this.#unknown.set(tag, new Set()).get(tag)!).add(base.day)
        }
      }
      const whole = line.map((tag) => this.trackers.get(tag))
      const apart = whole.some((d) => d?.apart)
      const known = [...facts].flatMap(([name, f]) => (name !== 'n' && name !== PACKETS && (!goesOn || f.said) ? [name] : []))
      // A lunch of 800 kcal is one of 800, whatever would follow from what was in it.
      if (t.parts) this.#read(t.parts, base, push, false, hidden || apart, new Set([...around, ...known]))
      if (goesOn) continue
      const gives = apart ? new Set(this.#rulesOf(t.name, base.at).map((r) => r.name)) : undefined
      for (const name of known) {
        const f = facts.get(name)!
        // What was said is read with the parts. If those are kept apart, only what it gives still counts.
        if (gives ? !gives.has(name) : f.said) continue
        // On a packet, the saturated fat is a part of the fat, and not more of it.
        for (const tag of lineOf(name)) if (!around.has(tag) && (tag === name || !facts.has(tag))) push(this.samples, { ...base, tag, value: f.value, ...(f.said ? {} : { estimate: true as const }), ...(f.by ? { by: f.by } : {}) })
      }
    }
  }

  /** How the amounts of something hang together: its packet first, then its formulas. */
  #rulesOf(tag: string, at: number): Rule[] {
    const until = this.until(tag, at)
    const key = until === undefined ? tag : `${tag} ${until}`
    let rules = this.#rules.get(key)
    if (rules) return rules
    rules = []
    const def = this.def(tag, at)
    if (def?.same) {
      const unit = unitFor(def)
      const one = unit && share(1, unit, rulesOf(def))
      if (one) rules.push({ name: 'n', is: { op: '/', a: PACKETS, b: one } })
      for (const s of def.same) {
        if (!s.tag) continue
        if (s.unit && isMeasure(s.unit) && !this.unit(s.tag)) this.#units.set(s.tag, unitOf(s.unit))
        const n = worth({ kind: 'number', n: s.n, unit: s.unit }, undefined, this.#asPart(s.tag))
        if (n !== null) rules.push({ name: s.tag, is: { op: '*', a: PACKETS, b: n } })
      }
    }
    for (const g of lineOf(tag).map((x) => givesAt(this.trackers.get(x)?.gives, at)).find((l) => l.length) ?? []) {
      const is = parse(g.formula)
      if (is !== null) rules.push({ name: g.tag, is })
    }
    this.#rules.set(key, rules)
    return rules
  }
  /** When its packet or a formula was changed after `at`. Something logged then is still read with the ones from before. */
  until(tag: string, at: number): number | undefined {
    let all = this.#changes.get(tag)
    if (!all) {
      const line = lineOf(tag).map((x) => this.trackers.get(x)?.gives ?? [])
      // One with formulas of its own does not go by the more general ones.
      const own = line.findIndex((l) => givesAt(l).length)
      const gives = (own < 0 ? line : line.slice(0, own + 1)).flat()
      all = [...(this.def(tag)?.sameWas ?? []).map((w) => w.until), ...gives.flatMap((g) => [g.from ?? [], g.until ?? []].flat())].sort((a, b) => a - b)
      this.#changes.set(tag, all)
    }
    return all.find((x) => at < x)
  }
  /**
   * Everything known about one thing that was logged: what is in its brackets, and whatever follows from that. Each part
   * is in its own unit, `n` is how much of it there was, and `PACKETS` how many times what stood on its packet then.
   */
  follows(t: Token, at = Infinity): ReadonlyMap<string, Fact> {
    const all = this.#rulesOf(t.name, at)
    if (!all.length && !t.parts) return NOTHING
    const def = this.def(t.name, at)
    const known = new Map<string, number>()
    const loose = new Map<string, number>()
    const add = (name: string, n: number | null, by?: number) => {
      if (n === null) return
      known.set(name, (known.get(name) ?? 0) + n)
      if (by) loose.set(name, together([loose.get(name), by])!)
    }
    for (const p of t.parts ?? []) {
      if (p.type === 'tracker') for (const tag of lineOf(p.name)) add(tag, worth(p.value, p.raw, this.#asPart(tag, at), at), giveOf(p.value, p.raw, this.#asPart(tag, at), at))
    }
    const v = t.value
    let rules = all
    const n = worth(v, t.raw, def, at)
    // One of it, unless something else in the brackets says how much it was.
    const guesses = n !== null && (v.kind === 'none' || v.kind === 'word' || v.kind === 'clock') ? [['n', n] as const] : []
    if (!guesses.length) add('n', n, giveOf(v, t.raw, def, at))
    if (def?.same && v.kind === 'number' && v.unit) {
      const packets = share(v.n, v.unit, rulesOf(def))
      // "250 ml" of what is only known by weight is one of it, but nobody knows how much that is.
      if (packets === null) rules = all.filter((r) => r.name !== 'n')
      else if (!all.some((r) => r.name === 'n')) add(PACKETS, packets, v.about && Math.abs(packets) * (v.by === undefined ? ROUGHLY : v.by / Math.abs(v.n)))
    }
    const found = derive(rules, known, guesses)
    const out = new Map<string, Fact>()
    for (const [name, value] of found) {
      if (known.has(name)) out.set(name, { value, said: true, ...(loose.has(name) ? { by: loose.get(name) } : {}) })
      else {
        const work = (look: (name: string) => number | null) => derive(rules, new Map([...known.keys()].map((k) => [k, look(k)!])), guesses).get(name) ?? null
        const by = loose.size ? through(work, (k) => known.get(k) ?? null, (k) => loose.get(k)) : undefined
        out.set(name, { value, ...(by ? { by } : {}) })
      }
    }
    return out
  }
  #asPart(tag: string, at = Infinity): Tracker {
    const def = this.def(tag, at)
    return def?.unit ? def : ({ ...def, tag, unit: this.unit(tag) } as Tracker)
  }
  /** A tracker, or for `chips.lays` what it takes from `chips`. With `at`, as its packet was then. */
  def(tag: string, at = Infinity): Tracker | undefined {
    const t = takesAfter(this.trackers, tag)
    return t && asOf(t, at)
  }
  unit(tag: string): string | undefined {
    return this.def(tag)?.unit ?? this.#units.get(tag)
  }

  dayOf(ms: number, off?: number): string {
    return this.calendar.of(ms, off)
  }
  get today(): string {
    return this.dayOf(this.now)
  }

  on(day: string): { notes: Note[]; spans: Span[] } {
    return this.#on.get(day) ?? { notes: [], spans: [] }
  }
  of(tag: string): Sample[] {
    return this.samples.get(tag) ?? []
  }
  finished(tag: string): Span[] {
    return this.spans.filter((s) => (s.tag === tag || s.tag.startsWith(`${tag}.`)) && s.end !== undefined)
  }
  running(): Span[] {
    return this.spans.filter((s) => s.end === undefined)
  }

  /**
   * One number a day. Things that add up count as 0 on days when something else was logged, because then their
   * absence means something. Ratings have no value on days without one.
   */
  daily(tag: string): Map<string, number> {
    const known = this.#daily.get(tag)
    if (known) return known
    const out = new Map<string, number>()
    this.#daily.set(tag, out)
    const give = new Map<string, number>()
    this.#give.set(tag, give)
    const tracker = this.trackers.get(tag)
    const was = tracker?.formulaWas?.map((w) => ({ before: this.dayOf(w.until), formula: w.formula })) ?? []
    if (tracker?.formula) {
      for (const day of this.days) {
        const earlier = was.find((w) => day < w.before)
        const formula = earlier ? earlier.formula : tracker.formula
        if (!formula) continue
        const value = (name: string) => {
          if (name === tag) return null
          const x = this.daily(name).get(day)
          if (x === undefined) return null
          return this.isTime(name) ? x / HOUR : x
        }
        const work = (value: (name: string) => number | null) => arithmetic(formula, value)
        const v = work(value)
        if (v === null) continue
        out.set(day, v)
        const by = through(work, value, (name) => {
          const x = name === tag ? undefined : this.giveOf(name).get(day)
          return x && this.isTime(name) ? x / HOUR : x
        })
        if (by) give.set(day, by)
      }
      return out
    }
    const list = this.of(tag).filter((s) => !s.span || s.span.end !== undefined)
    if (!list.length) return out
    const way = this.wayOf(tag)
    // Nobody rates something with 0 that begins at 1. Some say with it that they did not want to answer.
    const skip = way === 'mean' && this.def(tag)?.skipZeros
    const values = way === 'sum' ? list : list.filter((s) => !s.word && !(skip && !s.value))
    if (way === 'rise') {
      // The meters for gas and for power are read each by itself, and what they rose adds up.
      const spread = new Set<string>()
      for (const one of Map.groupBy(values, (s) => s.full ?? s.tag).values()) {
        const r = rises(one)
        for (const [d, v] of r.days) out.set(d, (out.get(d) ?? 0) + v)
        for (const d of r.spread) spread.add(d)
      }
      this.#spread.set(tag, spread)
      return out
    }
    for (const [d, all] of Map.groupBy(values, (s) => s.day)) {
      out.set(d, oneOf(way, all.map((s) => s.value)))
      const by = giveOfDay(way, all)
      if (by) give.set(d, by)
    }
    if (way === 'sum' && tag !== 'sleep') {
      const first = list[0].day
      const unknown = this.#unknown.get(tag)
      for (const d of this.days) if (d >= first && !out.has(d) && !unknown?.has(d)) out.set(d, 0)
    }
    return out
  }

  /** How far off the days in `daily` may be either way. Only those with something in them that was not exact. */
  giveOf(tag: string): ReadonlyMap<string, number> {
    this.daily(tag)
    return this.#give.get(tag)!
  }

  /** What was going on, and for how long, in order. */
  get episodes(): Episode[] {
    return (this.#episodes ??= episodesOf(this.mentions, this.calendar, (name) => this.nounIs(name) === 'place'))
  }
  /** Someone, somewhere or something. */
  nounIs(name: string): Noun['what'] {
    let is = this.#kinds.get(name)
    if (!is) this.#kinds.set(name, (is = this.#nouns.get(name)?.what ?? guess(name, (this.people.get(name) ?? []).slice(-20).map((s) => s.note!.text))))
    return is
  }
  /** The cards behind what goes on at a moment. For a kind of something, also those of the more general, after its own. */
  cardsAt(ms: number): Card[] {
    return this.episodes.filter((e) => isOn(e, ms)).flatMap((e) => lineOf(e.name)).flatMap((name) => this.#cards.get(name) ?? [])
  }
  /** Whether something that goes on then wants no reminders, or none about this. */
  quietAt(ms: number, tag?: string): boolean {
    return this.cardsAt(ms).some((c) => c.quiet || (tag && c.hides?.some((h) => lineOf(tag).includes(h))))
  }
  /** What a day was in. */
  contextsOn(day: string): Episode[] {
    return this.episodes.filter((e) => covers(e, day))
  }
  /** The days with it, or with any kind of it, so far. */
  during(name: string): Set<string> {
    let days = this.#during.get(name)
    if (!days) this.#during.set(name, (days = daysOf(this.episodes.filter((e) => isOf(e, name)), this.today)))
    return days
  }

  /** Days that say nothing about the others, such as those spent ill in bed, if someone said so. */
  get away(): Set<string> {
    return (this.#away ??= new Set([...this.#cards.values()].filter((c) => c.apart).flatMap((c) => [...this.during(c.name)])))
  }
  /** The same, but for contexts that are left out for another reason than `own`. */
  awayBut(own: (name: string) => boolean): Set<string> {
    return new Set([...this.#cards.values()].filter((c) => c.apart && !own(c.name)).flatMap((c) => [...this.during(c.name)]))
  }
  nounName(name: string): string {
    return this.#nouns.get(name)?.label ?? labelOf(name)
  }
  contextName(name: string): string {
    return this.#cards.get(name)?.label ?? COMMON.find((c) => c.name === name)?.label ?? labelOf(name)
  }
  /** `daily`, without the days that are left out. */
  typical(tag: string): Map<string, number> {
    if (!this.away.size) return this.known(tag)
    let out = this.#typical.get(tag)
    if (!out) this.#typical.set(tag, (out = new Map([...this.known(tag)].filter(([d]) => !this.away.has(d)))))
    return out
  }
  /** Days that only have a share of what a meter rose over several. */
  spread(tag: string): ReadonlySet<string> {
    this.daily(tag)
    return this.#spread.get(tag) ?? NONE
  }
  /** `daily`, without those. The same share on five days is one observation, not five. */
  known(tag: string): Map<string, number> {
    const spread = this.spread(tag)
    return spread.size ? new Map([...this.daily(tag)].filter(([d]) => !spread.has(d))) : this.daily(tag)
  }

  /** How several values become one for a day. */
  wayOf(tag: string): Way {
    const t = this.def(tag)
    if (t) return wayOf(t)
    return this.#asWritten || this.isTime(tag) ? 'sum' : wayOf({ tag, type: 'value', unit: this.#units.get(tag) })
  }
  isTime(tag: string): boolean {
    const t = this.def(tag)
    return t ? t.type === 'timer' : this.of(tag).some((s) => s.span)
  }

  /** When a day's first span of this kind started or its last one ended, in minutes since midnight. */
  clockTimes(tag: string, which: 'start' | 'end'): Map<string, number> {
    const out = new Map<string, number>()
    for (const s of this.finished(tag)) {
      const day = this.dayOf(s.end!, s.endOff ?? s.off)
      if (which === 'end') out.set(day, minuteOf(s.end!, s.endOff ?? s.off))
      else if (!out.has(day)) out.set(day, minuteOf(s.start, s.off))
    }
    return out
  }

  /** How far off, in minutes, the start may be on days it was worked out from a length nobody measured. */
  startsGive(tag: string): Map<string, number> {
    const out = new Map<string, number>()
    const seen = new Set<string>()
    for (const s of this.finished(tag)) {
      const day = this.dayOf(s.end!, s.endOff ?? s.off)
      if (seen.has(day)) continue
      seen.add(day)
      const long = s.end! - s.start
      const by = giveOfSpan(s, long)
      if (by) out.set(day, (by === true ? long * ROUGHLY : by) / MIN)
    }
    return out
  }

  last(tag: string): Sample | undefined {
    return this.of(tag).at(-1)
  }

  /** The value people usually give, to show beside a control. */
  usual(tag: string, n = 14): number | undefined {
    const all = this.of(tag).filter((s) => !s.word && (!s.span || s.span.end !== undefined)).slice(-n).map((s) => s.value)
    // The next one is near the last, not somewhere in the middle of what a meter showed all year.
    if (['last', 'rise'].includes(this.wayOf(tag))) return all.at(-1)
    const values = all.sort((a, b) => a - b)
    return values.length ? values[values.length >> 1] : undefined
  }

  recentDays(n: number): string[] {
    const today = this.today
    return Array.from({ length: n }, (_, i) => addDays(today, i - n + 1))
  }
}
