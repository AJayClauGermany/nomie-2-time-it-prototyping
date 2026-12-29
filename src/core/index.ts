import type { Context, Note, Noun, Span, Tracker } from './types'
import { COMMON, covers, daysOf, episodesOf, isOf, isOn, nounsOf, timeIn, type Episode, type Mention } from './contexts'
import { giveOfDay, through, together } from './about'
import { oneOf, rises, wayOf, type Way } from './adding'
import { arithmetic, tokens, type Token } from './text'
import { Days } from './days'
import { guess } from './nouns'
import { addDays, HOUR, minuteOf, MIN } from './time'
import { giveOfSpan, life } from './span'
import { labelOf, lineOf, takesAfter } from './tree'
import { isMeasure, unitOf } from './units'
import { giveOf, ROUGHLY, worth } from './worth'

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

/** What the index has to know of a card. */
type Card = Pick<Context, 'name' | 'label'> & Partial<Pick<Context, 'apart' | 'quiet' | 'hides'>>
const NONE: ReadonlySet<string> = new Set()
const cache = new WeakMap<Note, Token[]>()
export function tokensOf(note: Note): Token[] {
  let t = cache.get(note)
  if (!t) cache.set(note, (t = tokens(note.text)))
  return t
}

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
  #read(list: Token[], base: Pick<Sample, 'at' | 'off' | 'day' | 'note'>, push: (map: Map<string, Sample[]>, s: Sample) => void, goesOn: boolean, hidden = false) {
    for (const [i, t] of list.entries()) {
      const v = t.value
      const line = lineOf(t.name)
      if (t.type !== 'tracker') {
        const map = t.type === 'person' ? this.people : this.contexts
        if (t.type === 'context' && base.note) {
          const [raw, nouns] = [timeIn(t), nounsOf(base.note.text, list, i)]
          this.mentions.push({ name: t.name, ...(raw ? { raw } : {}), ...(nouns.length ? { with: nouns } : {}), note: base.note })
        }
        for (const tag of line) push(map, { ...base, tag, value: t.type === 'context' && v.kind === 'number' ? v.n : 1 })
        if (t.parts) this.#read(t.parts, base, push, goesOn, hidden)
        continue
      }
      for (const tag of hidden ? [] : line) {
        const def = this.def(tag)
        const type = def?.type
        // `#sleep` in a sentence mentions it, but nothing was measured.
        if (type === 'timer' && (v.kind === 'none' || v.kind === 'word')) continue
        const word = v.kind === 'word' && (this.#asWritten || !type || !['value', 'range', 'yesno'].includes(type)) && worth(v, t.raw, def) !== 0
        if (word || (type === 'choice' && t.raw)) push(this.samples, { ...base, tag, value: 1, word: t.raw })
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
      if (t.parts) this.#read(t.parts, base, push, false, hidden || whole.some((d) => d?.apart))
      const gives = whole.find((d) => d?.gives)?.gives
      if (!gives || goesOn || hidden) continue
      const amounts = this.amounts(t, base.at)
      const loose = this.givesOf(t, base.at)
      for (const g of gives) {
        const work = (value: (name: string) => number | null) => arithmetic(g.formula, value)
        const n = work((name) => amounts.get(name) ?? null)
        const by = loose.size ? through(work, (name) => amounts.get(name) ?? null, (name) => loose.get(name)) : undefined
        if (n !== null) for (const tag of lineOf(g.tag)) push(this.samples, { ...base, tag, value: n, estimate: true, ...(by ? { by } : {}) })
      }
    }
  }
  /** What something is made of, each part in its own unit. `n` is how much of it there was. */
  amounts(t: Token, at = this.now): Map<string, number> {
    const out = new Map([['n', worth(t.value, t.raw, this.def(t.name), at) ?? 1]])
    for (const p of t.parts ?? []) {
      if (p.type !== 'tracker') continue
      for (const tag of lineOf(p.name)) {
        const n = worth(p.value, p.raw, this.#asPart(tag), at)
        if (n !== null) out.set(tag, (out.get(tag) ?? 0) + n)
      }
    }
    return out
  }
  /** How far off each of these amounts may be, for those that are not exact. */
  givesOf(t: Token, at = this.now): Map<string, number> {
    const out = new Map<string, number>()
    const add = (tag: string, by: number | undefined) => by && out.set(tag, together([out.get(tag), by])!)
    add('n', giveOf(t.value, t.raw, this.def(t.name), at))
    for (const p of t.parts ?? []) {
      if (p.type === 'tracker') for (const tag of lineOf(p.name)) add(tag, giveOf(p.value, p.raw, this.#asPart(tag), at))
    }
    return out
  }
  #asPart(tag: string): Tracker {
    const def = this.def(tag)
    return def?.unit ? def : ({ ...def, tag, unit: this.unit(tag) } as Tracker)
  }
  /** A tracker, or for `chips.lays` what it takes from `chips`. */
  def(tag: string): Tracker | undefined {
    return takesAfter(this.trackers, tag)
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
    if (tracker?.formula) {
      for (const day of this.days) {
        const value = (name: string) => {
          if (name === tag) return null
          const x = this.daily(name).get(day)
          if (x === undefined) return null
          return this.isTime(name) ? x / HOUR : x
        }
        const work = (value: (name: string) => number | null) => arithmetic(tracker.formula!, value)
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
    const values = way === 'sum' ? list : list.filter((s) => !s.word)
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
