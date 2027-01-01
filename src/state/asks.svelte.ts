import { low } from '../lang/lang'
import { SvelteSet } from 'svelte/reactivity'
import { DAY, hms, human, MIN } from '../core/time'
import { insideOf, pickIn, prose, token, tokens, type Token } from '../core/text'
import { counted, isMeasure } from '../core/units'
import { asOf, giveOf, unitFor, worth } from '../core/worth'
import { written } from '../core/about'
import { isLoose, type Answer, type Loose } from '../inputs/shared'
import type { Mark, Span, Tracker } from '../core/types'
import { newId } from '../core/id'
import { offsetAt } from '../core/time'
import { lab } from '../lab/experiments.svelte'
import { ui } from '../ui/ui.svelte'
import { clock } from './clock.svelte'
import { go, route } from './route.svelte'
import { mark, start, stop } from './actions'
import { alerts, hold } from './alerts.svelte'
import { withAdds } from './log'
import { tellNote } from './heard'
import { store } from './store.svelte'
import { say } from './toast.svelte'

export type Answers = Record<string, Answer>

/** A number with the unit it was given in, so that it still means the same after the unit of the tracker changes. */
export const withUnit = (t: Tracker, v: Answer): Exclude<Answer, Loose> => (isLoose(v) ? looseText(t, v) : typeof v === 'number' && t.type !== 'timer' && t.unit && isMeasure(t.unit) ? `${v}${t.unit}` : typeof v === 'number' && !t.unit && unitFor(t) ? counted(v, unitFor(t)!) : v)
/** `~250g`, `200-300g`, `30-40min`. */
function looseText(t: Tracker, { n, by }: Loose): string {
  if (t.type !== 'timer') return written(n, by, t.unit ? (isMeasure(t.unit) ? t.unit : '') : unitFor(t) ? ` ${unitFor(t)}` : '')
  const whole = by === true ? n % MIN === 0 : [n - by, n + by].every((ms) => ms % MIN === 0)
  const each = whole ? MIN : 1000
  return written(n / each, by === true || by / each, whole ? 'min' : 's')
}
/** What a control shows for something written, in the unit it asks in. `at`: when that was, since packets change. */
export function answerOf(t: Token, at = Infinity): Answer {
  const { value: v } = t
  const def = asOf(store.tracker(t.name), at)
  if (def.type === 'choice' && pickIn(t)) return pickIn(t)!
  if (v.kind === 'word' && !['value', 'range', 'yesno', 'tick'].includes(def.type)) return v.word
  const n = v.kind === 'none' || v.kind === 'clock' || (v.kind === 'between' && def.type !== 'timer') ? null : worth(v, t.raw, def)
  if (n === null || (v.kind !== 'number' && v.kind !== 'length') || !v.about) return n
  return { n, by: v.by === undefined || (giveOf(v, t.raw, def) ?? true) }
}

/** Answers as text, which is all that is stored. Words come first, so a note reads like one. */
export function answersToText(answers: Answers, inside: Record<string, string> = {}, at = Infinity): string {
  const words: string[] = []
  const values: string[] = []
  for (const [tag, v] of Object.entries(answers)) {
    if (v === null || v === '') continue
    if (store.tracker(tag).type === 'text') words.push(`${String(v).trim()} #${tag}`)
    else if (Array.isArray(v)) values.push(...v.map((x) => token(tag, x)))
    // What was chosen can be a part itself, which must not stay beside what is chosen instead.
    else if (store.tracker(tag).type === 'choice') values.push(token(tag, String(v)))
    // A length is written so that it can be read.
    else values.push(token(tag, store.tracker(tag).type === 'timer' && typeof v === 'number' ? hms(v, true) : typeof v === 'string' ? v : (withUnit(asOf(store.tracker(tag), at), v) as string | number), inside[tag]))
  }
  return [...words, values.join(' ')].filter(Boolean).join('\n')
}

/** The other way round, to change answers later with the same controls. */
export function textToAnswers(text: string, at = Infinity): Answers {
  const out: Answers = {}
  for (const line of text.split('\n')) {
    for (const t of tokens(line)) {
      if (t.type !== 'tracker') continue
      const v = t.value
      const { many, type } = store.tracker(t.name)
      const pick = many ? pickIn(t) : undefined
      if (pick) {
        const have = out[t.name]
        out[t.name] = [...(Array.isArray(have) ? have : []), pick]
        continue
      }
      out[t.name] = v.kind !== 'none' || type === 'choice' ? answerOf(t, at) : type === 'text' ? prose(line) : worth(v, undefined, store.tracker(t.name))
    }
  }
  return out
}

const known = (tags: string[] | undefined) => (tags ?? []).filter((t) => store.ix.def(t))
const has = (span: string, m: Mark) => (store.ix.bySpan.get(span) ?? []).some((n) => n.mark === m)

export interface Waiting {
  span: Span
  tracker: Tracker
  mark: 'start' | 'end'
  tags: string[]
}

class Asks {
  /** Questions nobody has answered or skipped yet. They wait a day, then go quietly. */
  waiting: Waiting[] = $derived.by(() => {
    const out: Waiting[] = []
    for (const span of store.ix.spans.toReversed()) {
      const tracker = store.ix.def(span.tag)
      if (!tracker?.ask || span.by) continue
      if (span.end !== undefined) {
        const tags = known(tracker.ask.end)
        if (clock.minute - span.end < DAY && tags.length && !has(span.id, 'end')) out.push({ span, tracker, mark: 'end', tags })
      } else {
        const tags = known(tracker.ask.start)
        if (clock.minute - span.start < 30 * MIN && tags.length && !has(span.id, 'start')) out.push({ span, tracker, mark: 'start', tags })
      }
    }
    return out
  })
  /** The latest lap, while nobody has said what was in it. */
  lap(span: Span) {
    const tags = known(store.ix.def(span.tag)?.ask?.lap)
    const last = (store.ix.bySpan.get(span.id) ?? []).findLast((n) => n.mark === 'lap')
    return tags.length && last && !last.text && !skipped.has(last.id) ? { note: last, tags } : undefined
  }
}
export const asks = new Asks()
/** Laps left without answers on purpose. Kept in memory: the empty lap itself is the record. */
const skipped = new SvelteSet<string>()
export const skipLap = (id: string) => skipped.add(id)

export function answer(w: { span?: string; mark?: Mark; note?: string; card?: string }, answers: Answers) {
  const before = w.note ? store.get('note', w.note) : undefined
  const old = before?.text ?? ''
  // The card only asks for the value. What it was made of was written by hand, and stays.
  const said = answersToText(answers, Object.fromEntries(tokens(old).map((t) => [t.name, insideOf(old, t)])), before?.at)
  // Like Nomie does, so that it is known when a card was filled in, and what belonged together.
  const full = said && w.card ? `#${w.card} ${said}` : said
  const text = w.note || w.mark ? full : withAdds(full)
  const undo = store.step(() => {
    if (w.note) store.put('note', w.note, { text })
    else if (w.span) {
      const s = store.get('span', w.span)
      if (!s) return
      const at = w.mark === 'end' ? (s.end ?? clock.now()) : w.mark === 'start' ? s.start : clock.now()
      if (w.mark) mark(w.span, w.mark, text, at)
      else store.put('note', newId(at), { at, off: offsetAt(at), text, span: w.span })
    } else if (text) {
      const at = clock.now()
      store.put('note', newId(at), { at, off: offsetAt(at), text })
    }
  })
  if (text && !w.note) tellNote(text)
  if (text) say('Saved', undo)
}

/** Start and stop as a person does it, followed by whatever that timer asks. */
export function begin(tag: string, at?: number, aim?: number) {
  const id = start(tag, { at, aim })
  if (store.get('span', id)?.aim) {
    alerts.arm()
    if (alerts.prefs.lock) void hold(id).catch(() => {})
  }
  const tags = known(store.ix.def(tag)?.ask?.start)
  const ask = () => {
    if (tags.length && lab.pick('stop') === 'sheet' && !has(id, 'start')) ui.show({ kind: 'ask', tags, title: `Before ${low(store.tracker(tag).label)}`, span: id, mark: 'start' })
  }
  if (store.ix.def(tag)?.zen?.open && route.screen !== 'zen') go(`zen/${tag}`, ask)
  else ask()
  return id
}
export function finish(span: Span) {
  stop(span.id)
  const { adds } = store.tracker(span.tag)
  const now = store.get('span', span.id)
  // What goes along with a stopwatch is only known once it was stopped.
  if (adds && now?.end) store.put('note', newId(now.end), { at: now.end, off: now.endOff ?? now.off, text: adds.replaceAll('{value}', human(now.end - now.start)), span: span.id })
  const tags = known(store.ix.def(span.tag)?.ask?.end)
  if (tags.length && lab.pick('stop') === 'sheet' && !has(span.id, 'end')) ui.show({ kind: 'ask', tags, title: `How was ${low(store.tracker(span.tag).label)}?`, span: span.id, mark: 'end' })
}
