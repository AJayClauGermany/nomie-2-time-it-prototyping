import type { Note, Span, Tracker } from './types'
import { arithmetic, tokens, type Token } from './text'
import { Days } from './days'
import { addDays, HOUR, minuteOf } from './time'
import { life } from './span'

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
  /** What was noted, and what ended, on each day. */
  readonly #on = new Map<string, { notes: Note[]; spans: Span[] }>()
  /** Days with anything on them, in order. */
  readonly days: string[]
  /** What counts as one day. */
  readonly calendar: Days
  #daily = new Map<string, Map<string, number>>()

  constructor(
    notes: Note[],
    spans: Span[],
    trackers: Tracker[],
    readonly now: number,
    /** The hour a day begins at. With `bySleep`, only where no night was recorded. */
    readonly dayStart = 4,
    readonly bySleep = false,
    /** `before` holds everything that ended before the first of these, already worked out. */
    more: { calendar?: Days; before?: Index } = {},
  ) {
    this.calendar = more.calendar ?? new Days(dayStart, bySleep ? spans.filter((s) => s.tag === 'sleep') : undefined, now)
    const { before } = more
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
      for (const t of tokensOf(note)) {
        const v = t.value
        const base = { tag: t.name, at: note.at, off: note.off, day, note }
        const type = t.type === 'tracker' ? this.trackers.get(t.name)?.type : undefined
        // `#sleep` in a sentence mentions it, but nothing was measured.
        if (type === 'timer' && (v.kind === 'none' || v.kind === 'word')) continue
        if (t.type === 'person') push(this.people, { ...base, value: 1 })
        else if (t.type === 'context') push(this.contexts, { ...base, value: v.kind === 'number' ? v.n : 1 })
        else if (v.kind === 'word' || (type === 'choice' && t.raw)) push(this.samples, { ...base, value: 1, word: t.raw })
        else push(this.samples, { ...base, value: v.kind === 'number' ? v.n : v.kind === 'length' ? v.ms : 1 })
      }
    }
    for (const span of this.spans) {
      const end = span.end ?? now
      const day = this.dayOf(end, span.endOff ?? span.off)
      on(day).spans.push(span)
      const l = life(span, this.bySpan.get(span.id) ?? [], now)
      push(this.samples, { tag: span.tag, at: end, off: span.endOff ?? span.off, day, value: l.active, span })
    }
    for (const list of this.samples.values()) list.sort((a, b) => a.at - b.at)
    if (before) {
      this.notes = [...before.notes, ...this.notes]
      this.spans = [...before.spans, ...this.spans].sort((a, b) => a.start - b.start)
      for (const kind of ['samples', 'people', 'contexts'] as const) {
        for (const [tag, list] of before[kind]) {
          const own = this[kind].get(tag)
          this[kind].set(tag, own ? [...list, ...own] : list)
        }
      }
      for (const [day, old] of before.#on) {
        const own = this.#on.get(day)
        this.#on.set(day, own ? { notes: [...old.notes, ...own.notes], spans: [...old.spans, ...own.spans] } : old)
      }
    }
    this.days = [...this.#on.keys()].sort()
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
    return this.spans.filter((s) => s.tag === tag && s.end !== undefined)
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
      for (const d of this.days) if (d >= first && !out.has(d)) out.set(d, 0)
    }
    return out
  }

  isMean(tag: string): boolean {
    const t = this.trackers.get(tag)
    return t ? (t.math ?? (t.type === 'range' || t.type === 'yesno' ? 'mean' : 'sum')) === 'mean' : false
  }
  isTime(tag: string): boolean {
    const t = this.trackers.get(tag)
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
