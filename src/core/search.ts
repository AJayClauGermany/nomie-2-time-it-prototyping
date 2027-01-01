import type { Index } from './index'
import { spansOf } from './source'
import type { Note, Span } from './types'
import { tokensOf } from './index'
import { flat } from './text'
import { isUnder } from './tree'

/**
 * What to look for. Words have to be somewhere in the note, in any order, `"as one"` together, and `-word` nowhere.
 * `#run`, `@sam` and `+ill` are found as what they are, with every kind of them, and not as text.
 */
export interface Query {
  words: string[]
  not: string[]
  /** With their sign. */
  names: string[]
  from?: string
  to?: string
}
export function readQuery(text: string, from?: string, to?: string): Query {
  const q: Query = { words: [], not: [], names: [], ...(from ? { from } : {}), ...(to ? { to } : {}) }
  for (const m of text.toLowerCase().matchAll(/(-?)"([^"]+)"|(\S+)/g)) {
    const [, minus, phrase, word] = m
    if (phrase) (minus ? q.not : q.words).push(phrase)
    else if (/^[#@+][\p{L}\p{N}_.]+$/u.test(word)) q.names.push(word)
    else if (/^-./.test(word)) q.not.push(word.slice(1))
    else q.words.push(word)
  }
  return q
}
export const isEmpty = (q: Query) => !q.words.length && !q.names.length && !q.not.length && !q.from && !q.to

const SIGN = { tracker: '#', person: '@', context: '+' }
/** Everything that fits, the latest first. Stretches of time only if nothing but what they are was asked for. */
export function search(ix: Index, q: Query): { at: number; note?: Note; span?: Span }[] {
  if (isEmpty(q)) return []
  const inside = (day: string) => (!q.from || day >= q.from) && (!q.to || day <= q.to)
  const out: { at: number; note?: Note; span?: Span }[] = []
  for (const note of ix.notes) {
    if (!note.text && (q.words.length || q.names.length)) continue
    const text = note.text.toLowerCase()
    if (q.words.some((w) => !text.includes(w)) || q.not.some((w) => text.includes(w))) continue
    if (q.names.length) {
      const have = flat(tokensOf(note)).map((t) => `${SIGN[t.type]}${t.name}`)
      // Someone who is there for a week is found with the week as well.
      if (!q.names.every((n) => have.some((h) => h === n || (h[0] === n[0] && isUnder(h.slice(1), n.slice(1)))))) continue
    }
    if (inside(ix.dayOf(note.at, note.off))) out.push({ at: note.at, note })
  }
  const [name] = q.names
  if (!q.words.length && !q.not.length && q.names.length === 1 && name[0] === '#') for (const span of spansOf(ix, name.slice(1))) if (inside(ix.dayOf(span.end ?? ix.now, span.endOff ?? span.off))) out.push({ at: span.start, span })
  return out.sort((a, b) => b.at - a.at)
}

/** The last ones that were looked for, each once. */
export const remember = (list: string[], text: string) => (text.trim() ? [text.trim(), ...list.filter((x) => x.toLowerCase() !== text.trim().toLowerCase())].slice(0, 12) : list)

/** The same day in the years before, and a month or half a year ago, where something was noted. */
export function onThisDay(ix: Index, day: string, back: (day: string, months: number) => string): { day: string; months: number }[] {
  const first = ix.days[0]
  if (!first) return []
  const out: { day: string; months: number }[] = []
  for (const months of [1, 6, ...Array.from({ length: 80 }, (_, i) => (i + 1) * 12)]) {
    const d = back(day, -months)
    if (d < first) break
    // On 29 February there is only every fourth year.
    if (d.slice(8) !== day.slice(8)) continue
    const { notes, spans } = ix.on(d)
    if (notes.length || spans.length) out.push({ day: d, months })
  }
  return out
}
