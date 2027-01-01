import type { Index, Sample } from './index'
import type { Compare, Focus, Note, Score } from './types'
import { minuteOf } from './time'

/**
 * How good things were, from -2 to 2. People say on a tracker what is good about it, and the rest follows, so changing
 * their mind changes the past as well. Only a score given to one note by hand is kept, and counts more.
 */
export const LEVELS = [
  { score: 2, emoji: '💚', name: 'Great' },
  { score: 1, emoji: '🟢', name: 'Good' },
  { score: 0, emoji: '⚪', name: 'Neutral' },
  { score: -1, emoji: '🟠', name: 'Not good' },
  { score: -2, emoji: '🔴', name: 'Awful' },
]
export const FOCUS: { id: Focus; name: string; emoji: string; colour: 'blue' | 'red' | 'yellow' }[] = [
  { id: 'mind', name: 'Mind', emoji: '🧠', colour: 'blue' },
  { id: 'body', name: 'Body', emoji: '🫀', colour: 'red' },
  { id: 'spirit', name: 'Spirit', emoji: '✨', colour: 'yellow' },
]
export const levelOf = (score: number) => LEVELS.find((l) => l.score === Math.max(-2, Math.min(2, Math.round(score))))!

export function holds(is: Compare, a: number, b: number): boolean {
  // Lengths and sums of fractions are never exactly what was typed.
  const same = Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
  if (is === 'eq') return same
  if (is === 'lte' || is === 'gte') return same || (is === 'lte' ? a < b : a > b)
  return !same && (is === 'lt' ? a < b : a > b)
}

/** What the rules of a tracker say about one value. Nothing if none of them fits. */
export function scoreBy(rules: Score[] | undefined, x: { value: number; at: number; off: number }): number | undefined {
  return rules?.find((r) => {
    if (!r.if) return true
    if (!r.is || r.than === undefined) return false
    const local = new Date(x.at + x.off * 60_000)
    return holds(r.is, r.if === 'value' ? x.value : r.if === 'hour' ? Math.floor(minuteOf(x.at, x.off) / 60) : local.getUTCDate(), r.than)
  })?.score
}

const about = (ix: Index, s: Sample) => scoreBy(ix.def(s.full ?? s.tag)?.scores, s)

export interface Mood {
  /** The scores that were found, one for each thing that has an opinion behind it. */
  all: number[]
  good: number
  bad: number
  neutral: number
  /** The middle of them, or nothing. */
  mean?: number
}
const moodOf = (all: number[]): Mood => ({
  all, good: all.filter((s) => s > 0).length, bad: all.filter((s) => s < 0).length, neutral: all.filter((s) => s === 0).length,
  ...(all.length ? { mean: all.reduce((a, b) => a + b, 0) / all.length } : {}),
})

/** Each thing with a score on these days. A note scored by hand counts once, whatever is in it. */
export function mood(ix: Index, days: ReadonlySet<string>): Mood {
  const all: number[] = []
  for (const day of days) for (const n of ix.on(day).notes) if (n.score !== undefined) all.push(n.score)
  for (const [tag, list] of ix.samples) {
    if (!ix.def(tag)?.scores?.length) continue
    for (const s of list) {
      if (!days.has(s.day) || s.note?.score !== undefined || (s.full ?? s.tag) !== tag) continue
      const score = about(ix, s)
      if (score !== undefined) all.push(score)
    }
  }
  return moodOf(all)
}
/** What one note comes to, by hand or from what is in it. */
export function scoreOf(ix: Index, n: Note): { score: number; own: boolean } | undefined {
  if (n.score !== undefined) return { score: n.score, own: true }
  let sum: number | undefined
  for (const [tag, list] of scoredIn(ix)) {
    for (const s of list.get(n.id) ?? []) {
      const x = (s.full ?? s.tag) === tag ? about(ix, s) : undefined
      if (x !== undefined) sum = (sum ?? 0) + x
    }
  }
  return sum === undefined ? undefined : { score: Math.max(-2, Math.min(2, sum)), own: false }
}
const found = new WeakMap<Index, Map<string, Map<string, Sample[]>>>()
/** The samples of everything with rules, by their note, so that a list of notes is not a search for each. */
function scoredIn(ix: Index) {
  let out = found.get(ix)
  if (!out) {
    out = new Map([...ix.samples].filter(([tag]) => ix.def(tag)?.scores?.length).map(([tag, list]) => [tag, Map.groupBy(list.filter((s) => s.note), (s) => s.note!.id)]))
    found.set(ix, out)
  }
  return out
}

/** How much was done for mind, body and spirit: how often, and what it was worth. */
export function focus(ix: Index, days: ReadonlySet<string>): { id: Focus; n: number; score: number }[] {
  const out = new Map(FOCUS.map((f) => [f.id, { id: f.id, n: 0, score: 0 }]))
  for (const [tag, list] of ix.samples) {
    const def = ix.def(tag)
    if (!def?.focus?.length) continue
    for (const s of list) {
      if (!days.has(s.day) || (s.full ?? s.tag) !== tag) continue
      for (const f of def.focus) {
        const x = out.get(f)!
        x.n++
        x.score += about(ix, s) ?? 0
      }
    }
  }
  return [...out.values()]
}
