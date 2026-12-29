import type { Aim, Note, Span } from './types'
import { MIN } from './time'

export interface Lap {
  /** Moments, not lengths. */
  from: number
  to: number
  /** Time that counted, without pauses. */
  active: number
  /** What was noted when it ended. */
  note?: Note
}

/** Everything that can be worked out about a span from its marks. */
export interface Life {
  total: number
  active: number
  paused: number
  /** Paused right now. */
  isPaused: boolean
  /** Stretches that counted. */
  parts: [number, number][]
  /** Finished laps. */
  laps: Lap[]
  /** The lap in progress, or what came after the last mark. */
  current: Lap
}

/**
 * Laps and pauses are only marks in time, so a running stopwatch needs no timer: closing the app, restarting the
 * phone or continuing on another device changes nothing. Marks may arrive twice or in any order.
 */
export function life(span: Span, notes: Note[], now: number): Life {
  const end = Math.max(span.start, span.end ?? now)
  const marks = notes
    .filter((n) => n.span === span.id && n.mark && n.at >= span.start && n.at <= end)
    .sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))

  const parts: [number, number][] = []
  let from: number | null = span.start
  for (const m of marks) {
    if (m.mark === 'pause' && from !== null) {
      parts.push([from, m.at])
      from = null
    } else if (m.mark === 'resume' && from === null) from = m.at
  }
  if (from !== null) parts.push([from, end])

  const within = (a: number, b: number) => parts.reduce((sum, [x, y]) => sum + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0)
  const laps: Lap[] = []
  let at = span.start
  for (const m of marks) {
    if (m.mark !== 'lap') continue
    laps.push({ from: at, to: m.at, active: within(at, m.at), note: m })
    at = m.at
  }
  const total = end - span.start
  const active = within(span.start, end)
  return {
    total, active, paused: total - active, isPaused: span.end === undefined && from === null, parts, laps,
    current: { from: at, to: end, active: within(at, end) },
  }
}

/** How far off the length of a finished one may be. Nothing takes less than no time, also after its ends were moved closer together. */
export const giveOfSpan = (span: Span, active: number): true | number | undefined => (span.end === undefined ? undefined : typeof span.about === 'number' ? Math.min(span.about, active) : span.about)

/** The moment it has run for `aim`, if nothing pauses it from here on. Unknown while it is paused before that. */
export function reaches(span: Span, l: Life, aim = span.aim): number | undefined {
  if (aim === undefined) return
  let left = aim
  for (const [a, b] of l.parts) {
    if (b - a >= left) return a + left
    left -= b - a
  }
  return span.end === undefined && !l.isPaused ? l.parts.at(-1)![1] + left : undefined
}

/** How long the next one of a day takes. */
export function lengthOf(aim: Aim | undefined, before: number): number | undefined {
  if (!aim?.ms.length) return
  return aim.long && aim.long.every > 1 && (before + 1) % aim.long.every === 0 ? aim.long.ms : aim.ms[0]
}

/**
 * The id of what a countdown starts by itself. Every device that sees the same zero comes to the same one, so two
 * of them do not make two breaks out of one.
 */
export const followerId = (span: Span, at: number) => at.toString(36).padStart(9, '0') + span.id.slice(-8)

export type Closeness = 'during' | 'before' | 'after'

/**
 * How a note relates to a span: attached to it, written while it ran, or close to it. A dream written down ten
 * minutes after waking belongs to the night even though nobody linked it.
 */
export function closeness(note: Note, span: Span, around = 45 * MIN): Closeness | null {
  if (note.span === span.id) return 'during'
  if (note.span) return null
  if (note.at >= span.start && (span.end === undefined || note.at <= span.end)) return 'during'
  if (note.at < span.start && span.start - note.at <= around) return 'before'
  if (span.end !== undefined && note.at > span.end && note.at - span.end <= around) return 'after'
  return null
}

export interface Gap {
  from: number
  to: number
}

/** Stretches between two moments that no span covers. */
export function gaps(a: number, until: number, spans: Span[], now: number, atLeast = 45 * MIN): Gap[] {
  const b = Math.min(now, until)
  const out: Gap[] = []
  let at = a
  for (const s of [...spans].sort((x, y) => x.start - y.start)) {
    const end = s.end ?? now
    if (end <= a || s.start >= b) continue
    if (s.start - at >= atLeast) out.push({ from: at, to: s.start })
    at = Math.max(at, end)
  }
  if (b - at >= atLeast) out.push({ from: at, to: b })
  return out
}
