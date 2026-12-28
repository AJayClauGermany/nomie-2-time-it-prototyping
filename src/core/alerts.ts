import { tooLong } from './insights'
import type { Index } from './index'
import { followerId, lengthOf, life, reaches } from './span'
import { DAY, dayBegins, dayOf, human, medianMinute, MIN } from './time'
import type { Nudge, Span } from './types'

export type AlertKind = 'aim' | 'long' | 'nudge'

/** Something worth saying at a moment, whether or not anyone is looking at the app then. */
export interface Alert {
  /** The same moment has the same id on every device and in every tab, so that it is said once. */
  id: string
  kind: AlertKind
  at: number
  title: string
  body: string
  /** What it is about, for the buttons on it. */
  span?: string
  nudge?: string
  /** It goes on running after this, so it can still be stopped. */
  runs?: boolean
  /** Meant for someone who sleeps, so it rings until it is touched. */
  wake?: boolean
  /** What can follow, as a tag. */
  next?: string
}

export interface Wanted {
  /** A length is up. */
  aim: boolean
  /** Something runs much longer than it usually does. */
  long: boolean
  /** It is time for something someone wanted to try. */
  nudge: boolean
}

/** Everything to say from now on, soonest first. Nothing that already passed. */
export function upcoming(ix: Index, nudges: Nudge[], want: Wanted, now: number, clockText: (ms: number) => string): Alert[] {
  const out: Alert[] = []
  const running = ix.running()
  const asleep = running.some((s) => s.tag === 'sleep')
  const name = (tag: string) => ix.trackers.get(tag)?.label ?? tag
  const face = (tag: string) => ix.trackers.get(tag)?.emoji ?? '⏱️'

  const aimed = (span: Span, at: number, aim: number, before: number, chained = false) => {
    const plan = ix.trackers.get(span.tag)?.aim
    const next = plan?.next && plan.then !== 'stop' && ix.trackers.has(plan.next) ? plan.next : undefined
    out.push({
      id: `aim.${span.id}.${aim}`, kind: 'aim', at, title: `${face(span.tag)} ${name(span.tag)}: ${human(aim)} are up`, span: span.id, runs: (plan?.then ?? 'on') === 'on', ...(next ? { next } : {}),
      body: plan?.then === 'stop' ? 'Stopped.' : plan?.then === 'next' && next ? `${name(next)} has started.` : `Still counting since ${clockText(span.start)}.`,
    })
    // What it starts by itself has an end too, which may come while nobody looks.
    if (plan?.then !== 'next' || !next || chained) return
    const length = lengthOf(ix.trackers.get(next)?.aim, before)
    if (length) aimed({ id: followerId(span, at), tag: next, start: at, off: span.off }, at + length, length, 0, true)
  }

  for (const s of running) {
    const l = life(s, ix.bySpan.get(s.id) ?? [], now)
    const at = reaches(s, l)
    // An alarm someone set before going to bed is not a matter of taste.
    if (s.tag === 'sleep' && s.aim && at !== undefined) out.push({ id: `aim.${s.id}.${s.aim}`, kind: 'aim', at, title: `Time to get up, it is ${clockText(at)}`, body: `${human(s.aim)} since you went to bed.`, span: s.id, runs: true, wake: true })
    else if (want.aim && s.aim && at !== undefined) {
      const next = ix.trackers.get(s.tag)?.aim?.next
      aimed(s, at, s.aim, next ? ix.of(next).filter((x) => x.span && x.day === ix.today).length : 0)
    }
    if (want.long) out.push({ id: `long.${s.id}`, kind: 'long', at: s.start + tooLong(ix, s.tag), title: `${face(s.tag)} ${name(s.tag)} is still running`, body: `Since ${clockText(s.start)}. Did you forget to stop it?`, span: s.id, runs: true })
  }

  // Nobody wants to be told to put the phone away in the middle of the night.
  if (want.nudge && !asleep) {
    for (const n of nudges) {
      if (n.off) continue
      const minute = n.when.kind === 'clock' ? n.when.minute : n.when.kind === 'before' ? usualStart(ix, n.when.tag, n.when.minutes ?? 45) : undefined
      if (minute === undefined) continue
      const today = dayOf(now, undefined, 0)
      let at = dayBegins(today, 0) + minute * MIN
      if (at <= now) at = dayBegins(dayOf(at + DAY, undefined, 0), 0) + minute * MIN
      else if (n.log[ix.today]) continue
      // On holiday nobody wants to hear of it. The first day after that is the next.
      for (let i = 0; i < 60 && ix.quietAt(at, n.tag); i++) at = dayBegins(dayOf(at + DAY, undefined, 0), 0) + minute * MIN
      if (ix.quietAt(at, n.tag)) continue
      out.push({ id: `nudge.${n.id}.${dayOf(at, undefined, 0)}`, kind: 'nudge', at, title: n.text, body: 'Something you wanted to try.', nudge: n.id })
    }
  }
  return out.filter((a) => a.at > now).sort((a, b) => a.at - b.at)
}

function usualStart(ix: Index, tag: string, minutes: number): number | undefined {
  const starts = [...ix.clockTimes(tag, 'start').values()].slice(-14)
  return starts.length < 3 ? undefined : (Math.round(medianMinute(starts)) - minutes + 1440) % 1440
}
