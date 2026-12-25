import type { Span } from './types'
import { addDays, DAY, dayBegins, dayOf, HOUR, offsetAt } from './time'

/** A sleep long enough to end a day, with short times awake in between left in. */
export interface Night {
  from: number
  /** When the person got up. */
  to: number
  /** The day it leads into. */
  day: string
}

/** Less than this in total is a nap, and a nap does not end a day. */
const ENOUGH = 3 * HOUR
/** How long after getting up a day lasts at least, if no new night was recorded. */
const AWAKE = 20 * HOUR

/**
 * What a day is. Either the hours from a fixed time to the same time tomorrow, or everything from one night to the
 * next: whoever goes to bed at half past one is still in yesterday until then. The night belongs to the day it leads
 * into, so a day starts with the sleep that made it.
 *
 * Nights that were not recorded are filled in with the fixed time. Then a day still lasts 20 hours after getting up
 * at least, so a late morning does not cut an evening off.
 */
export class Days {
  readonly nights: Night[]
  constructor(
    readonly hour = 4,
    sleeps?: Span[],
    now = Infinity,
  ) {
    this.nights = sleeps ? nightsOf(sleeps, now) : []
  }

  /** Index of the last night that had begun by then, or -1. */
  #before(ms: number): number {
    let lo = 0
    let hi = this.nights.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (this.nights[mid].from <= ms) lo = mid + 1
      else hi = mid
    }
    return lo - 1
  }

  of(ms: number, off = offsetAt(ms)): string {
    let day = dayOf(ms, off, this.hour)
    if (!this.nights.length) return day
    const i = this.#before(ms)
    const last = this.nights[i]
    const next = this.nights[i + 1]
    if (last && (day < last.day || ms < last.to + AWAKE)) day = last.day
    if (next) {
      const most = addDays(next.day, -1)
      if (day > most) day = most
    }
    return day
  }

  begins(day: string): number {
    const fixed = dayBegins(day, this.hour)
    if (!this.nights.length) return fixed
    let i = this.nights.findIndex((n) => n.day >= day)
    if (i < 0) i = this.nights.length
    const next = this.nights[i]
    if (next?.day === day) return next.from
    const last = this.nights[i - 1]
    const at = last && addDays(last.day, 1) === day ? Math.max(fixed, last.to + AWAKE) : fixed
    return next ? Math.min(at, next.from) : at
  }
  ends(day: string): number {
    return this.begins(addDays(day, 1))
  }
  night(day: string): Night | undefined {
    return this.nights.find((n) => n.day === day)
  }
}

function nightsOf(sleeps: Span[], now: number): Night[] {
  const out: Night[] = []
  let at: { from: number; to: number; off: number; total: number } | undefined
  const close = () => {
    if (!at || at.total < ENOUGH) return
    // Getting up after eight in the evening is the start of tomorrow.
    const day = dayOf(at.to, at.off, -4)
    // A second long sleep on the same day is a very long nap.
    if (!out.length || day > out.at(-1)!.day) out.push({ from: at.from, to: at.to, day })
  }
  for (const s of sleeps.toSorted((a, b) => a.start - b.start)) {
    // One that still runs counts up to now, but not for ever if it was forgotten.
    const to = s.end ?? Math.min(now, s.start + DAY / 2)
    if (to <= s.start) continue
    const gap = at ? s.start - at.to : 0
    // Lying awake for a while is part of a night. An evening nap is not: the time after it is longer than the nap.
    if (at && gap < ENOUGH && gap <= at.total) {
      at.total += Math.max(0, to - Math.max(at.to, s.start))
      if (to > at.to) Object.assign(at, { to, off: s.endOff ?? s.off })
    } else {
      close()
      at = { from: s.start, to, off: s.endOff ?? s.off, total: to - s.start }
    }
  }
  close()
  return out
}
