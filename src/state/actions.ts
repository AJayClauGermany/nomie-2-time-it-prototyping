import { newId } from '../core/id'
import { lastAt, spellOut, whenOf } from '../core/brackets'
import { settleContexts } from '../core/contexts'
import { insideOf, token, tokens } from '../core/text'
import { giveOf, lengthOf } from '../core/worth'
import { followerId, lengthOf as aimOf, life, reaches } from '../core/span'
import { DAY, MIN, offsetAt, dayBegins, dayOf } from '../core/time'
import type { Kind, Mark, Note, Span } from '../core/types'
import { clock } from './clock.svelte'
import { tellNote } from './heard'
import { knownNoun, meet } from './nouns'
import { store } from './store.svelte'
import { whenText, world } from './reading'
import { say } from './toast.svelte'

/** Everything a person can do to their data. Each is one step that can be undone. */

const here = (ms: number) => ({ at: ms, off: offsetAt(ms) })

export function runningOf(tag: string): Span | undefined {
  return store.running.find((s) => s.tag === tag)
}

/** How long the next one is, if this timer counts down. */
export const usualAim = (tag: string) => aimOf(store.ix.def(tag)?.aim, store.ix.of(tag).filter((s) => s.span && s.day === store.today).length)

export function start(tag: string, options: { at?: number; by?: string; quiet?: boolean; aim?: number; id?: string } = {}): string {
  const already = runningOf(tag)
  if (already) return already.id
  const at = options.at ?? clock.now()
  const id = options.id ?? newId(at)
  const aim = options.aim ?? usualAim(tag)
  const lane = store.ix.def(tag)?.lane
  const stopped: string[] = []
  clock.touch()
  const undo = store.step(() => {
    if (lane) {
      for (const s of store.running) {
        const other = store.ix.def(s.tag)
        if (other?.lane !== lane || s.start > at) continue
        store.put('span', s.id, { end: at, endOff: offsetAt(at) })
        stopped.push(other.label)
      }
    }
    store.put('span', id, { tag, start: at, off: offsetAt(at), ...(aim ? { aim } : {}), ...(options.by ? { by: options.by } : {}) })
  })
  if (!options.quiet) say(stopped.length ? `${store.tracker(tag).label} started, ${stopped.join(' and ')} stopped` : `${store.tracker(tag).label} started`, undo)
  return id
}

export function stop(id: string, options: { at?: number; quiet?: boolean } = {}) {
  const s = store.get('span', id)
  if (!s || s.end !== undefined) return
  const at = Math.max(s.start, options.at ?? clock.now())
  clock.touch()
  const undo = store.step(() => store.put('span', id, { end: at, endOff: offsetAt(at) }))
  if (!options.quiet) say(`${store.tracker(s.tag).label} stopped`, undo)
}

/** Works for one that was deleted a moment ago, too. */
export const lifeOf = (id: string) => {
  const s = store.get('span', id)
  return s ? lifeNow(s) : life({ id, tag: '', start: 0, off: 0, end: 0 }, [], 0)
}
const lifeNow = (s: Span) => life(s, store.ix.bySpan.get(s.id) ?? [], clock.now())
export const zeroOf = (s: Span) => reaches(s, lifeNow(s))
/** Says when in this many minutes from now. Counted without pauses, like everything else about it. */
export const aimIn = (s: Span, ms: number) => store.put('span', s.id, { aim: Math.round(lifeNow(s).active + ms) })

/**
 * Does what countdowns do at zero. The moment is worked out, not waited for: if the app was closed, it happened then
 * all the same. But only the first step. What someone did after a break nobody saw the end of is not ours to invent.
 */
export function settle(): { span: Span; at: number; next?: string }[] {
  const done: { span: Span; at: number; next?: string }[] = []
  for (const s of store.running) {
    const aim = store.ix.def(s.tag)?.aim
    if (!s.aim || !aim || aim.then === 'on') continue
    const at = zeroOf(s)
    if (at === undefined || at > clock.now()) continue
    store.put('span', s.id, { end: at, endOff: offsetAt(at) })
    clock.touch()
    const next = aim.then === 'next' && aim.next && store.byTag.has(aim.next) ? aim.next : undefined
    const ms = next && usualAim(next)
    const goes = next && (!ms || at + ms > clock.now())
    if (goes) start(next, { at, ...(ms ? { aim: ms } : {}), id: followerId(s, at), quiet: true })
    done.push({ span: s, at, ...(goes ? { next } : {}) })
  }
  return done
}

export function mark(id: string, kind: Mark, text = '', at = clock.now()): string {
  const s = store.get('span', id)
  if (!s) return ''
  const note = newId(at)
  clock.touch()
  store.put('note', note, { ...here(at), text, span: id, mark: kind })
  return note
}

export function togglePause(id: string) {
  const s = store.get('span', id)
  if (!s) return
  const l = life(s, store.ix.bySpan.get(id) ?? [], clock.now())
  mark(id, l.isPaused ? 'resume' : 'pause')
}

/**
 * Saves what someone wrote. A length for a stopwatch, `#run(35m)` or `#run(7:10-7:45)`, becomes a real stretch of
 * time; the rest of the text stays with it. `#meds(8am)` is put where it belongs in the day.
 */
export function write(text: string, more: Partial<Pick<Note, 'span' | 'mark' | 'media' | 'place' | 'by' | 'more'>> & { at?: number; quiet?: boolean; /** Offers to say more about it afterwards. */ details?: (note: string) => void } = {}): string {
  const { at: given, quiet, details, ...fields } = more
  // A plugin may write only what it was allowed to by name, so nothing is added to what it wrote.
  let at = given ?? clock.now()
  let rest = fields.by ? text.trim() : settleContexts(spellOut(text.trim(), world), store.ix.dayOf(at), knownNoun)
  let first = ''
  let moved = false
  const undo = store.step(() => {
    if (!fields.by) meet(text, store.ix.dayOf(at))
    const made: string[] = []
    const apart: string[] = []
    if (!fields.mark && !fields.more) {
      const all = tokens(rest).filter((t) => t.type === 'tracker')
      const timed = all.flatMap((t) => {
        const when = t.raw === undefined ? undefined : whenOf(t.raw, store.tracker(t.name))
        const ms = when && lastAt(when.minute, at, (x) => dayBegins(dayOf(x, undefined, 0), 0))
        // In the diary of a stopwatch, only what happened while it ran can be put somewhere else.
        return ms === undefined || (fields.span && ms < (store.get('span', fields.span)?.start ?? 0)) ? [] : [{ t, ms, text: token(t.name, when!.rest, insideOf(rest, t)) }]
      })
      const together = timed.length === all.length && new Set(timed.map((x) => x.ms)).size === 1
      if (together) [at, moved] = [timed[0].ms, true]
      for (const x of timed.toReversed()) {
        rest = rest.slice(0, x.t.from) + (together ? x.text : '') + rest.slice(x.t.to)
        if (together) continue
        const id = newId(x.ms)
        store.put('note', id, { ...here(x.ms), text: x.text, ...(fields.span ? { span: fields.span } : {}), ...(fields.by ? { by: fields.by } : {}) })
        apart.push(id)
      }
      if (apart.length) rest = rest.replace(/[ \t]{2,}/g, ' ').trim()
    }
    let answers = false
    if (!fields.span) {
      for (const t of tokens(rest).toReversed()) {
        const def = t.type === 'tracker' ? store.ix.def(t.name) : undefined
        if (def?.type !== 'timer') continue
        const v = t.value
        let from: number
        let to = at
        const ms = v.kind === 'between' ? null : lengthOf(v)
        if (ms && ms > 0) from = at - ms
        else if (v.kind === 'between') {
          const day = dayBegins(dayOf(at, undefined, 0), 0)
          to = day + v.to * MIN
          if (to > at + 5 * MIN) to -= DAY
          from = dayBegins(dayOf(to, undefined, 0), 0) + v.from * MIN
          if (from > to) from -= DAY
        } else continue
        const id = newId(from)
        const about = (v.kind === 'number' || v.kind === 'length') && v.about && (v.by === undefined || giveOf(v, t.raw, def))
        store.put('span', id, { tag: t.name, start: from, off: offsetAt(from), end: to, endOff: offsetAt(to), ...(about ? { about } : {}), ...(fields.by ? { by: fields.by } : {}) })
        made.push(id)
        // What else was in its brackets, such as how far, is said about this one.
        const inside = insideOf(rest, t)
        answers ||= !!t.parts?.some((p) => def.ask?.end?.includes(p.name))
        rest = (rest.slice(0, t.from) + inside + rest.slice(t.to)).replace(/[ \t]{2,}/g, ' ').trim()
      }
    }
    if (rest || fields.media?.length || fields.place || !(made.length || apart.length)) {
      const span = made.length === 1 ? store.get('span', made[0]) : undefined
      // With the answers in it, nobody has to be asked again.
      const end = answers && span?.end
      first = newId(end || at)
      store.put('note', first, { ...here(end || at), text: rest, ...fields, ...(span ? { span: span.id, ...(end ? { mark: 'end' as const } : {}) } : {}) })
    } else first = made[0] ?? apart[0]
  })
  if (!fields.by) tellNote(text)
  if (!quiet) say(moved ? `Saved ${whenText(at)}` : 'Saved', undo, details && { name: 'Add details', run: () => details(first) })
  return first
}

/** `note:abc` as the store wants it. */
export const rowOf = (key: string) => ({ kind: key.slice(0, key.indexOf(':')) as Kind, id: key.slice(key.indexOf(':') + 1) })

export function forget(kind: 'note' | 'span', id: string) {
  const from = store.get(kind, id)?.said
  const undo = store.step(() => {
    if (kind === 'span') for (const n of store.ix.bySpan.get(id) ?? []) store.delete('note', n.id)
    store.delete(kind, id)
    // What was said goes with the last thing that was made from it, so nothing deleted stays behind unseen.
    const said = from && store.get('said', from)
    if (said && !said.made?.some((k) => store.get(rowOf(k).kind, rowOf(k).id))) store.delete('said', said.id)
  })
  say(store.keptElsewhere(kind, id) ? 'Deleted here. Your other devices keep it.' : 'Deleted', undo)
}
