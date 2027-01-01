import type { Index } from './index'
import { giveOfSpan } from './span'
import type { Span } from './types'
import { ROUGHLY } from './worth'
import { tokensOf } from './index'
import { flat, tokens, type Token } from './text'
import { lineOf } from './tree'
import { addDays, clock, HOUR, minuteOf } from './time'

/**
 * The one door for everything that is not the person: plugins, agents and exports for a chat. It hands out only
 * what was granted, cut down before it leaves, and writes down every request. Places and media never pass.
 */
export interface Grant {
  who: string
  /** Tags it may read, or `*`. */
  reads: string[]
  /** Tags it may write. */
  writes: string[]
  /** Whether it sees what was written around the values. */
  words: boolean
  /** Whether names stay. Otherwise @sam becomes "person 1". */
  people: boolean
  /** Stops working after this moment. */
  until?: number
}

export interface Entry {
  at: number
  who: string
  what: string
  /** Size of what it got, in characters. */
  got: number
  denied?: string
}

export interface Acts {
  add(text: string, by: string): string
  start(tag: string, by: string): string
  stop(tag: string, by: string): boolean
  /** A small place of its own, for plugins. */
  box?: { get(key: string): unknown; set(key: string, value: unknown): void }
  /** Puts text where one writes. It is the person who saves it. */
  fill?(text: string): void
}

export class Denied extends Error {}

export interface Tool {
  name: string
  description: string
  input: { type: 'object'; properties: Record<string, { type: string; description: string }>; required: string[] }
  writes?: boolean
}

export const TOOLS: Tool[] = [
  { name: 'list_trackers', description: 'What is tracked: tags, labels, units and types.', input: { type: 'object', properties: {}, required: [] } },
  { name: 'daily_totals', description: 'One value a day for a tag. Time is in hours.', input: { type: 'object', properties: { tag: { type: 'string', description: 'Tag without #' }, days: { type: 'number', description: 'How many days back, at most 366' } }, required: ['tag'] } },
  { name: 'daily_ranges', description: 'Lowest and highest a day may have been, for days with estimates in them. Days that are missing here are exact.', input: { type: 'object', properties: { tag: { type: 'string', description: 'Tag without #' }, days: { type: 'number', description: 'How many days back, at most 366' } }, required: ['tag'] } },
  { name: 'time_spans', description: 'Start and end of each stretch of a timer, as clock times. With hours_off, its length is an estimate, and that far off at most.', input: { type: 'object', properties: { tag: { type: 'string', description: 'Tag without #' }, days: { type: 'number', description: 'How many days back, at most 90' } }, required: ['tag'] } },
  { name: 'notes', description: 'What was written, if words were allowed.', input: { type: 'object', properties: { days: { type: 'number', description: 'How many days back, at most 90' } }, required: [] } },
  { name: 'search_notes', description: 'What was written with all of these words in it, newest first, if words were allowed.', input: { type: 'object', properties: { text: { type: 'string', description: 'Words, #tags, @names' }, days: { type: 'number', description: 'How many days back, at most 3660' } }, required: ['text'] } },
  { name: 'add_note', description: 'Adds a note now. Values go in as #tag(value).', writes: true, input: { type: 'object', properties: { text: { type: 'string', description: 'The note' } }, required: ['text'] } },
  { name: 'start_timer', description: 'Starts a stopwatch.', writes: true, input: { type: 'object', properties: { tag: { type: 'string', description: 'Tag without #' } }, required: ['tag'] } },
  { name: 'stop_timer', description: 'Stops a running stopwatch.', writes: true, input: { type: 'object', properties: { tag: { type: 'string', description: 'Tag without #' } }, required: ['tag'] } },
]

const hoursOff = (s: Span) => {
  const by = giveOfSpan(s, s.end! - s.start)
  return by ? { hours_off: Math.round(((by === true ? (s.end! - s.start) * ROUGHLY : by) / HOUR) * 100) / 100 } : {}
}

export class Gate {
  #names = new Map<string, string>()
  constructor(
    readonly grant: Grant,
    readonly ix: () => Index,
    readonly acts: Acts,
    readonly log: (e: Entry) => void = () => {},
  ) {}

  /** The tools this grant can use at all, so that nobody is offered a door that is locked. */
  tools(): Tool[] {
    return TOOLS.filter((t) => (t.writes ? this.grant.writes.length > 0 : t.name === 'notes' || t.name === 'search_notes' ? this.grant.words : true))
  }

  call(name: string, args: Record<string, unknown> = {}): unknown {
    const what = `${name}(${Object.entries(args).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(', ')})`
    try {
      if (this.grant.until !== undefined && this.ix().now > this.grant.until) throw new Denied('This permission has run out.')
      const out = this.#run(name, args)
      this.log({ at: this.ix().now, who: this.grant.who, what, got: JSON.stringify(out ?? null).length })
      return out
    } catch (e) {
      this.log({ at: this.ix().now, who: this.grant.who, what, got: 0, denied: e instanceof Error ? e.message : String(e) })
      throw e
    }
  }

  #run(name: string, args: Record<string, unknown>): unknown {
    const ix = this.ix()
    const days = Math.max(1, Math.min(name.startsWith('daily_') ? 366 : name === 'search_notes' ? 3660 : 90, Number(args.days) || (name === 'search_notes' ? 366 : 30)))
    const from = addDays(ix.today, 1 - days)
    const tag = () => {
      const t = String(args.tag ?? '').replace(/^#/, '').toLowerCase()
      if (!this.#mayRead(t)) throw new Denied(`Not allowed to read #${t}.`)
      return t
    }
    switch (name) {
      case 'list_trackers':
        return [...ix.trackers.values()].filter((t) => this.#mayRead(t.tag)).map(({ tag, label, type, unit, min, max }) => ({ tag, label, type, unit, min, max }))
      case 'daily_totals': {
        const t = tag()
        const time = ix.isTime(t)
        return Object.fromEntries([...ix.daily(t)].filter(([d]) => d >= from).sort().map(([d, v]) => [d, Math.round((time ? v / HOUR : v) * 100) / 100]))
      }
      case 'daily_ranges': {
        const t = tag()
        const time = ix.isTime(t)
        const all = ix.daily(t)
        return Object.fromEntries([...ix.giveOf(t)].filter(([d]) => d >= from).sort().map(([d, by]) => [d, [-by, by].map((x) => Math.round(((all.get(d)! + x) / (time ? HOUR : 1)) * 100) / 100)]))
      }
      case 'time_spans': {
        const t = tag()
        return ix.finished(t).filter((s) => ix.dayOf(s.end!, s.endOff ?? s.off) >= from).map((s) => ({
          day: ix.dayOf(s.end!, s.endOff ?? s.off), start: clock(minuteOf(s.start, s.off)), end: clock(minuteOf(s.end!, s.endOff ?? s.off)), hours: Math.round(((s.end! - s.start) / HOUR) * 100) / 100, ...hoursOff(s),
        }))
      }
      case 'notes': {
        if (!this.grant.words) throw new Denied('Not allowed to read notes.')
        return ix.notes.filter((n) => ix.dayOf(n.at, n.off) >= from)
          .map((n) => ({ day: ix.dayOf(n.at, n.off), time: clock(minuteOf(n.at, n.off)), text: this.#cut(n.text) }))
          .filter((n) => n.text)
      }
      case 'search_notes': {
        if (!this.grant.words) throw new Denied('Not allowed to read notes.')
        const words = String(args.text ?? '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 10)
        if (!words.length) return []
        // Looks only through what it may see. Otherwise, finding something would tell it about the rest.
        const out: unknown[] = []
        for (const n of ix.notes.toReversed()) {
          const day = ix.dayOf(n.at, n.off)
          if (day < from || out.length >= 200) break
          const text = this.#cut(n.text)
          if (words.every((w) => text.toLowerCase().includes(w))) out.push({ day, time: clock(minuteOf(n.at, n.off)), text })
        }
        return out
      }
      case 'kept':
        if (!this.acts.box) throw new Denied('Nothing can be kept here.')
        return this.acts.box.get(String(args.key ?? '')) ?? null
      case 'keep':
        if (!this.acts.box) throw new Denied('Nothing can be kept here.')
        this.acts.box.set(String(args.key ?? ''), args.value)
        return true
      case 'fill':
        if (!this.acts.fill) throw new Denied('Only while someone looks at it.')
        this.acts.fill(String(args.text ?? '').slice(0, 4000))
        return true
      case 'add_note': {
        const text = String(args.text ?? '').slice(0, 4000)
        const used = flat(tokens(text)).filter((t) => t.type === 'tracker').map((t) => t.name)
        const not = used.find((t) => !this.#mayWrite(t))
        if (not) throw new Denied(`Not allowed to write #${not}.`)
        if (!used.length && !this.grant.writes.length) throw new Denied('Not allowed to write.')
        return { id: this.acts.add(text, this.grant.who) }
      }
      case 'start_timer':
      case 'stop_timer': {
        const t = String(args.tag ?? '').replace(/^#/, '').toLowerCase()
        if (!this.#mayWrite(t)) throw new Denied(`Not allowed to write #${t}.`)
        if (ix.def(t)?.type !== 'timer') throw new Denied(`#${t} is not a stopwatch.`)
        return name === 'start_timer' ? { id: this.acts.start(t, this.grant.who) } : { stopped: this.acts.stop(t, this.grant.who) }
      }
      default:
        throw new Denied(`There is no tool called ${name}.`)
    }
  }

  /** What it may know about a note that was just written. Nothing, if there is nothing in it for it. */
  hear(text: string): { text: string } | undefined {
    if (this.grant.words) {
      const out = this.#cut(text)
      return out ? { text: out } : undefined
    }
    const mine = tokens(text).filter((t) => t.type === 'tracker' && this.#mayRead(t.name)).map((t) => this.#cut(text.slice(t.from, t.to)))
    return mine.length ? { text: mine.join(' ') } : undefined
  }

  /** A permission for `chips` is one for every kind of chips. One for `chips.lays` says nothing about the others. */
  #mayRead = (tag: string) => this.grant.reads.includes('*') || lineOf(tag).some((t) => this.grant.reads.includes(t))
  #mayWrite = (tag: string) => this.grant.writes.includes('*') || lineOf(tag).some((t) => this.grant.writes.includes(t))

  /** Removes trackers that were not granted and, unless allowed, replaces names. A note that is left empty goes. */
  #cut(text: string): string {
    let out = this.#allowed(text, tokens(text), 0, text.length)
    if (!this.grant.people) {
      // Names are also written without an @, once someone has been mentioned with one.
      for (const name of this.#known()) out = out.replace(new RegExp(String.raw`(?<![\p{L}\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\p{L}\p{N}])`, 'giu'), () => this.#names.get(name) ?? 'someone')
    }
    return out.replace(/[ \t]{2,}/g, ' ').trim()
  }
  #allowed(text: string, list: Token[], from: number, until: number): string {
    let out = ''
    let at = from
    for (const t of list) {
      out += text.slice(at, t.from)
      at = t.to
      // Goes with everything in its brackets, even what may be read elsewhere.
      if (t.type === 'tracker' && !this.#mayRead(t.name)) continue
      const start = t.from + 1 + t.name.length
      const rest = t.parts ? this.#allowed(text, t.parts, start, t.to) : text.slice(start, t.to)
      if (t.type === 'person' && !this.grant.people) {
        if (!this.#names.has(t.name)) this.#names.set(t.name, `person ${this.#names.size + 1}`)
        out += this.#names.get(t.name) + (t.parts ? rest : '')
      } else out += text.slice(t.from, start) + rest
    }
    return out + text.slice(at, until)
  }
  #known(): string[] {
    const all = new Set<string>()
    for (const n of this.ix().notes) for (const t of flat(tokensOf(n))) if (t.type === 'person') all.add(t.name)
    return [...all]
  }
}
