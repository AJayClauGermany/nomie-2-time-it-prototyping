import type { Context, Note, Span, Tracker } from './types'
import { COMMON, covers, daysOf, episodesOf, isOf, type Episode, type Mention } from './contexts'
import { arithmetic, tokens, type Token } from './text'
import { Days } from './days'
import { addDays, HOUR, minuteOf } from './time'
import { life } from './span'
import { labelOf, lineOf, takesAfter } from './tree'
import { isMeasure, unitOf } from './units'
import { worth } from './worth'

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
}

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
  readonly #cards: Map<string, Pick<Context, 'name' | 'label' | 'apart'>>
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
    more: { calendar?: Days; before?: Index; /** Contexts from before the first of these, which may still go on. */ mentions?: Mention[]; /** The cards behind contexts. */ cards?: Pick<Context, 'name' | 'label' | 'apart'>[]; /** Takes numbers as they stand, whatever their unit, to compare them with another app. */ asWritten?: boolean } = {},
  ) {
    this.#asWritten = !!more.asWritten
    this.#cards = new Map(more.cards?.map((c) => [c.name, c]))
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
      for (const tag of lineOf(span.tag)) push(this.samples, { tag, at: end, off: span.endOff ?? span.off, day, value: l.active, span })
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
    for (const t of list) {
      const v = t.value
      const line = lineOf(t.name)
      if (t.type !== 'tracker') {
        const map = t.type === 'person' ? this.people : this.contexts
        if (t.type === 'context' && base.note) this.mentions.push({ name: t.name, ...(t.raw ? { raw: t.raw } : {}), note: base.note })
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
          const n = this.#asWritten ? worth(v, undefined, undefined) : worth(v, t.raw, unit && !def?.unit ? { ...(def ?? { id: tag, tag, label: tag, emoji: '', colour: 'blue', type: 'value' }), unit } : def, base.at)
          // The rest of the same coffee is not another one.
          const rest = goesOn && v.kind === 'none'
          if (n !== null || rest) push(this.samples, { ...base, tag, value: rest ? 0 : n! })
          else (this.#unknown.get(tag) ?? this.#unknown.set(tag, new Set()).get(tag)!).add(base.day)
        }
      }
      const whole = line.map((tag) => this.trackers.get(tag))
      if (t.parts) this.#read(t.parts, base, push, false, hidden || whole.some((d) => d?.apart))
      const gives = whole.find((d) => d?.gives)?.gives
      if (!gives || goesOn || hidden) continue
      const amounts = this.amounts(t, base.at)
      for (const g of gives) {
        const n = arithmetic(g.formula, (name) => amounts.get(name) ?? null)
        if (n !== null) for (const tag of lineOf(g.tag)) push(this.samples, { ...base, tag, value: n, estimate: true })
      }
    }
  }
  /** What something is made of, each part in its own unit. `n` is how much of it there was. */
  amounts(t: Token, at = this.now): Map<string, number> {
    const out = new Map([['n', worth(t.value, t.raw, this.def(t.name), at) ?? 1]])
    for (const p of t.parts ?? []) {
      if (p.type !== 'tracker') continue
      for (const tag of lineOf(p.name)) {
        const def = this.def(tag)
        const n = worth(p.value, p.raw, def?.unit ? def : ({ ...def, tag, unit: this.unit(tag) } as Tracker), at)
        if (n !== null) out.set(tag, (out.get(tag) ?? 0) + n)
      }
    }
    return out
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
    const tracker = this.trackers.get(tag)
    if (tracker?.formula) {
      for (const day of this.days) {
        const v = arithmetic(tracker.formula, (name) => {
          if (name === tag) return null
          const x = this.daily(name).get(day)
          if (x === undefined) return null
          return this.isTime(name) ? x / HOUR : x
        })
        if (v !== null) out.set(day, v)
      }
      return out
    }
    const list = this.of(tag).filter((s) => !s.span || s.span.end !== undefined)
    if (!list.length) return out
    const mean = this.isMean(tag)
    const counts = new Map<string, number>()
    for (const s of list) {
      out.set(s.day, (out.get(s.day) ?? 0) + s.value)
      counts.set(s.day, (counts.get(s.day) ?? 0) + 1)
    }
    if (mean) for (const [d, n] of counts) out.set(d, out.get(d)! / n)
    else if (tag !== 'sleep') {
      const first = list[0].day
      const unknown = this.#unknown.get(tag)
      for (const d of this.days) if (d >= first && !out.has(d) && !unknown?.has(d)) out.set(d, 0)
    }
    return out
  }

  /** What was going on, and for how long, in order. */
  get episodes(): Episode[] {
    return (this.#episodes ??= episodesOf(this.mentions, this.calendar))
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
  contextName(name: string): string {
    return this.#cards.get(name)?.label ?? COMMON.find((c) => c.name === name)?.label ?? labelOf(name)
  }
  /** `daily`, without the days that are left out. */
  typical(tag: string): Map<string, number> {
    if (!this.away.size) return this.daily(tag)
    let out = this.#typical.get(tag)
    if (!out) this.#typical.set(tag, (out = new Map([...this.daily(tag)].filter(([d]) => !this.away.has(d)))))
    return out
  }

  isMean(tag: string): boolean {
    const t = this.def(tag)
    return t ? (t.math ?? (t.type === 'range' || t.type === 'yesno' ? 'mean' : 'sum')) === 'mean' : false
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

  last(tag: string): Sample | undefined {
    return this.of(tag).at(-1)
  }

  /** The value people usually give, to show beside a control. */
  usual(tag: string, n = 14): number | undefined {
    const values = this.of(tag).filter((s) => !s.word && (!s.span || s.span.end !== undefined)).slice(-n).map((s) => s.value).sort((a, b) => a - b)
    return values.length ? values[values.length >> 1] : undefined
  }

  recentDays(n: number): string[] {
    const today = this.today
    return Array.from({ length: n }, (_, i) => addDays(today, i - n + 1))
  }
}
