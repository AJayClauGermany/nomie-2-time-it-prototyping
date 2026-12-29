import { written } from './about'
import type { Fact, Hint, Sorted } from './sort'
import { token, tokens } from './text'
import { MIN } from './time'
import type { Tracker } from './types'
import { isMeasure, unitOf } from './units'

/** What becomes of a part of what was said: a line in the diary with its trackers, and the stretches of time in it. */
export interface Entry {
  at: number
  text: string
  spans: { tag: string; start: number; end: number; about?: true | number }[]
  /** Answers what its stopwatch asks at the end, so nobody has to be asked again. */
  end?: boolean
  /** Found by a model, so somebody should have a look. */
  guesses: Guess[]
  /** What goes on that was said here, by its place in `World.going`. */
  goes: number[]
}
export interface Guess {
  tag: string
  /** The words that made it think so. */
  words: string
}
interface World {
  now: number
  tracker: (tag: string) => Tracker | undefined
  /** People, places and things with a card: how they are called, and what stands behind the @. */
  names?: { label: string; name: string }[]
  /** What a model found, to be able to ask about just those words. */
  hints?: Hint[]
  /** What goes on for days: where it was said, what stands in the note for it, and whom it names. To be asked about first without a `token`. */
  going?: { from: number; token?: string; nouns: string[] }[]
  dayOf?: (ms: number) => string
}

const LEAD = /^[\s,.;:!?…–-]*(?:(?:um+|uh+|er+m?|hm+|mm|oh|ugh|okay|ok|well|and|but|so|then|also|because|plus)\b[\s,.;:!?…–-]*)*/i
const FILLERS = /(?:,\s*)?\b(?:um+|uh+|erm|hm+)\b,?/gi
const TAIL = /(?:[\s,;:–-]|\b(?:and|but|so|then|also|because)$)+$/i

/** The same words, without what nobody means to write down. */
export function tidy(text: string): string {
  const s = text.replace(FILLERS, '').replace(LEAD, '').replace(TAIL, '').replace(/\s+/g, ' ').replace(/ ([.,!?])/g, '$1').trim()
  return s && s[0].toUpperCase() + s.slice(1)
}
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function withNames(text: string, names: World['names'] = []): string {
  let out = text
  // The longest first, so that Anna Lena is not Anna.
  for (const { label, name } of [...names].sort((a, b) => b.label.length - a.label.length)) {
    if (label.length < 3) continue
    out = out.replace(new RegExp(String.raw`(?<![\p{L}\p{N}@#+_])${escape(label)}(?![\p{L}\p{N}_])`, 'iu'), `@${name}`)
  }
  return out
}

/** Waking up at night, dreams and how rested one feels belong to the sleep before them. */
const OF_SLEEP = new Set(['woke', 'dream', 'rested'])

/**
 * What was said in one go, cut into lines the way someone would have written them down over the day. Clauses stay
 * together while they are about the same moment. Nothing is left out but fillers, so the lines say what was said.
 */
export function entriesOf(text: string, sorted: Sorted, world: World): Entry[] {
  const { clauses, facts, tasks } = sorted
  const { now } = world
  type Draft = { from: number; to: number; at: number; facts: Fact[]; spans: Fact[]; task?: string }
  const drafts: Draft[] = []
  const goesWith = (tag: string, timer: Fact) => {
    const ask = world.tracker(timer.tag)?.ask
    return (timer.tag === 'sleep' && OF_SLEEP.has(tag)) || [...(ask?.end ?? []), ...(ask?.start ?? [])].includes(tag)
  }
  clauses.forEach((c, i) => {
    const task = tasks.find((t) => t.from >= c.from && t.from < c.to)
    if (task) return drafts.push({ from: task.from, to: task.to, at: now, facts: [], spans: [], task: task.text })
    let last = drafts.at(-1)
    // "The bread and the milk" goes on over several clauses.
    if (last?.task !== undefined && c.from < last.to) return
    if (last?.task !== undefined) last = undefined
    const mine = facts.filter((f) => f.clause === i)
    const timers = mine.filter((f) => f.ms !== undefined)
    const others = mine.filter((f) => f.ms === undefined)
    if (last && !mine.length) return void (last.to = c.to)
    const timer = timers[0] ?? last?.spans[0]
    const close = !!timer && others.length > 0 && others.every((f) => goesWith(f.tag, timer))
    const said = others.find((f) => f.timed)
    const at = timer && (timers.length || close) ? timer.end! : (said?.at ?? now)
    const empty = last && !last.facts.length && !last.spans.length
    if (last && ((empty && (!c.strong || Math.abs(at - now) < MIN)) || (!timers.length && (close || (!c.strong && Math.abs(last.at - at) < MIN))))) {
      last.to = c.to
      if (empty) last.at = at
      last.facts.push(...others)
      last.spans.push(...timers)
    } else drafts.push({ from: c.from, to: c.to, at, facts: others, spans: timers })
  })
  // Words that nothing was made of, such as "maybe" and "or so", stay with what they were said about.
  drafts.forEach((d, i) => {
    const last = drafts[i - 1]
    const from = last?.to ?? 0
    const between = text.slice(from, d.from)
    const stop = /[.,;!?\n…]/.exec(between)
    if (last && last.task === undefined && stop) last.to = from + stop.index
    if (d.task === undefined) d.from = last && stop ? from + stop.index : from
    if (i === drafts.length - 1 && d.task === undefined) d.to = text.length
  })
  // The same moment for several, one after the other, so that they stay in the order they were said.
  let k = drafts.length
  const going = world.going ?? []
  // What is in brackets is seen from the day of the note, so it cannot stand in one from yesterday.
  const home = going.map((g) => drafts.findIndex((d) => d.task === undefined && g.from >= d.from && g.from < d.to && (!world.dayOf || world.dayOf(d.at) === world.dayOf(now))))
  const out = drafts.map((d, i): Entry => {
    const at = d.at === now ? now - --k : (k--, d.at)
    if (d.task !== undefined) return { at, text: `- [ ] ${withNames(tidy(d.task), world.names)}`, spans: [], guesses: [], goes: [] }
    const ends = /^[\s"”]*([?!])/.exec(text.slice(d.to))?.[1] ?? ''
    const words = tidy(text.slice(d.from, d.to))
    const goes = going.flatMap((_, n) => (home[n] === i ? [n] : []))
    // They stand in the brackets already.
    const inside = new Set(goes.flatMap((n) => (going[n].token ? going[n].nouns : [])))
    // What is not tracked yet still says when it was, but gets no value.
    const spans = d.spans.filter((f) => world.tracker(f.tag))
    const values = d.facts.filter((f) => world.tracker(f.tag)).map((f) => {
      const t = world.tracker(f.tag)
      // "A tomato" is not a gram of it. If it is known what one is, that is what it was.
      const one = typeof f.value === 'number' && f.value < 10 && t?.unit && ['g', 'ml', 'mg', 'kcal'].includes(unitOf(t.unit)) ? t.sizes?.[0]?.name : undefined
      const v = typeof f.value === 'number' && t?.unit && isMeasure(t.unit) ? `${f.value}${one ? ` ${one}` : t.unit}` : f.value
      if (f.give) {
        const [, n, unit] = /^([\d.]+)( .+)$/.exec(String(f.value)) ?? [, f.value, one ? ` ${one}` : t?.unit && isMeasure(t.unit) ? t.unit : '']
        return token(f.tag, written(Number(n), f.give, unit))
      }
      return token(f.tag, v === 1 && t?.type === 'tick' ? undefined : v)
    })
    return {
      at, text: [withNames(words, world.names?.filter((n) => !inside.has(n.name))) + (words ? ends : ''), ...values, ...goes.map((n) => going[n].token)].filter(Boolean).join(' '),
      spans: spans.map((f) => ({ tag: f.tag, start: f.at, end: f.end!, ...(f.give ? { about: f.give } : {}) })),
      ...(spans.length === 1 && d.facts.some((f) => world.tracker(spans[0].tag)?.ask?.end?.includes(f.tag)) ? { end: true } : {}),
      guesses: [...d.facts, ...d.spans].filter((f) => f.by === 'model').map((f) => {
        const { from, to } = world.hints?.find((h) => h.tag === f.tag && h.from < f.to && h.to > f.from) ?? f
        return { tag: f.tag, words: text.slice(from, to) }
      }),
      goes,
    }
  })
  const alone = going.flatMap((g, n) => (home[n] < 0 && g.token ? [{ at: now, text: g.token, spans: [], guesses: [], goes: [n] }] : []))
  return [...out, ...alone]
}

/** Whether someone has already sorted it. With trackers, lists or headings written out, there is nothing to guess, and a list cut into pieces is no list. */
export const isWritten = (text: string) => /^[ \t]*(?:#{1,6} |[-*+>] |\d+[.)] |```)/m.test(text) || /\]\(|https?:\/\//.test(text) || tokens(text).some((t) => t.type === 'tracker' || (t.type === 'context' && !!t.raw))
