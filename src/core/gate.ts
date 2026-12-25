import type { Index } from './index'
import { tokensOf } from './index'
import { tokens } from './text'
import { addDays, clock, dayOf, HOUR, minuteOf } from './time'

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
  { name: 'time_spans', description: 'Start and end of each stretch of a timer, as clock times.', input: { type: 'object', properties: { tag: { type: 'string', description: 'Tag without #' }, days: { type: 'number', description: 'How many days back, at most 90' } }, required: ['tag'] } },
  { name: 'notes', description: 'What was written, if words were allowed.', input: { type: 'object', properties: { days: { type: 'number', description: 'How many days back, at most 90' } }, required: [] } },
  { name: 'add_note', description: 'Adds a note now. Values go in as #tag(value).', writes: true, input: { type: 'object', properties: { text: { type: 'string', description: 'The note' } }, required: ['text'] } },
  { name: 'start_timer', description: 'Starts a stopwatch.', writes: true, input: { type: 'object', properties: { tag: { type: 'string', description: 'Tag without #' } }, required: ['tag'] } },
  { name: 'stop_timer', description: 'Stops a running stopwatch.', writes: true, input: { type: 'object', properties: { tag: { type: 'string', description: 'Tag without #' } }, required: ['tag'] } },
]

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
    return TOOLS.filter((t) => (t.writes ? this.grant.writes.length > 0 : t.name === 'notes' ? this.grant.words : true))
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
    const days = Math.max(1, Math.min(name === 'daily_totals' ? 366 : 90, Number(args.days) || 30))
    const from = addDays(dayOf(ix.now, undefined, ix.dayStart), 1 - days)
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
      case 'time_spans': {
        const t = tag()
        return ix.finished(t).filter((s) => dayOf(s.end!, s.endOff ?? s.off, ix.dayStart) >= from).map((s) => ({
          day: dayOf(s.end!, s.endOff ?? s.off, ix.dayStart), start: clock(minuteOf(s.start, s.off)), end: clock(minuteOf(s.end!, s.endOff ?? s.off)), hours: Math.round(((s.end! - s.start) / HOUR) * 100) / 100,
        }))
      }
      case 'notes': {
        if (!this.grant.words) throw new Denied('Not allowed to read notes.')
        return ix.notes.filter((n) => dayOf(n.at, n.off, ix.dayStart) >= from)
          .map((n) => ({ day: dayOf(n.at, n.off, ix.dayStart), time: clock(minuteOf(n.at, n.off)), text: this.#cut(n.text) }))
          .filter((n) => n.text)
      }
      case 'add_note': {
        const text = String(args.text ?? '').slice(0, 4000)
        const used = tokens(text).filter((t) => t.type === 'tracker').map((t) => t.name)
        const not = used.find((t) => !this.#mayWrite(t))
        if (not) throw new Denied(`Not allowed to write #${not}.`)
        if (!used.length && !this.grant.writes.length) throw new Denied('Not allowed to write.')
        return { id: this.acts.add(text, this.grant.who) }
      }
      case 'start_timer':
      case 'stop_timer': {
        const t = String(args.tag ?? '').replace(/^#/, '').toLowerCase()
        if (!this.#mayWrite(t)) throw new Denied(`Not allowed to write #${t}.`)
        if (ix.trackers.get(t)?.type !== 'timer') throw new Denied(`#${t} is not a stopwatch.`)
        return name === 'start_timer' ? { id: this.acts.start(t, this.grant.who) } : { stopped: this.acts.stop(t, this.grant.who) }
      }
      default:
        throw new Denied(`There is no tool called ${name}.`)
    }
  }

  #mayRead = (tag: string) => this.grant.reads.includes('*') || this.grant.reads.includes(tag)
  #mayWrite = (tag: string) => this.grant.writes.includes('*') || this.grant.writes.includes(tag)

  /** Removes trackers that were not granted and, unless allowed, replaces names. A note that is left empty goes. */
  #cut(text: string): string {
    let out = ''
    let at = 0
    for (const t of tokens(text)) {
      out += text.slice(at, t.from)
      at = t.to
      if (t.type === 'tracker' && !this.#mayRead(t.name)) continue
      if (t.type === 'person' && !this.grant.people) {
        if (!this.#names.has(t.name)) this.#names.set(t.name, `person ${this.#names.size + 1}`)
        out += this.#names.get(t.name)
      } else out += text.slice(t.from, t.to)
    }
    out += text.slice(at)
    if (!this.grant.people) {
      // Names are also written without an @, once someone has been mentioned with one.
      for (const name of this.#known()) out = out.replace(new RegExp(String.raw`(?<![\p{L}\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\p{L}\p{N}])`, 'giu'), () => this.#names.get(name) ?? 'someone')
    }
    return out.replace(/[ \t]{2,}/g, ' ').trim()
  }
  #known(): string[] {
    const all = new Set<string>()
    for (const n of this.ix().notes) for (const t of tokensOf(n)) if (t.type === 'person') all.add(t.name)
    return [...all]
  }
}
