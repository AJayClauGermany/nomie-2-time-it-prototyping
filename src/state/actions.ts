import { newId } from '../core/id'
import { tokens } from '../core/text'
import { life } from '../core/span'
import { DAY, MIN, offsetAt, dayBegins, dayOf } from '../core/time'
import type { Mark, Note, Span } from '../core/types'
import { clock } from './clock.svelte'
import { store } from './store.svelte'
import { say } from './toast.svelte'

/** Everything a person can do to their data. Each is one step that can be undone. */

const here = (ms: number) => ({ at: ms, off: offsetAt(ms) })

export function runningOf(tag: string): Span | undefined {
  return store.running.find((s) => s.tag === tag)
}

export function start(tag: string, options: { at?: number; by?: string; quiet?: boolean } = {}): string {
  const already = runningOf(tag)
  if (already) return already.id
  const at = options.at ?? clock.now()
  const id = newId(at)
  const lane = store.byTag.get(tag)?.lane
  const stopped: string[] = []
  clock.touch()
  const undo = store.step(() => {
    if (lane) {
      for (const s of store.running) {
        const other = store.byTag.get(s.tag)
        if (other?.lane !== lane || s.start > at) continue
        store.put('span', s.id, { end: at, endOff: offsetAt(at) })
        stopped.push(other.label)
      }
    }
    store.put('span', id, { tag, start: at, off: offsetAt(at), ...(options.by ? { by: options.by } : {}) })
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
 * time; the rest of the text stays with it.
 */
export function write(text: string, more: Partial<Pick<Note, 'span' | 'mark' | 'media' | 'place' | 'by'>> & { at?: number; quiet?: boolean } = {}): string {
  const { at = clock.now(), quiet, ...fields } = more
  let rest = text.trim()
  let first = ''
  const undo = store.step(() => {
    const made: string[] = []
    if (!fields.span) {
      for (const t of tokens(rest).toReversed()) {
        if (t.type !== 'tracker' || store.byTag.get(t.name)?.type !== 'timer') continue
        const v = t.value
        let from: number
        let to = at
        if (v.kind === 'length') from = at - v.ms
        else if (v.kind === 'between') {
          const day = dayBegins(dayOf(at, undefined, 0), 0)
          to = day + v.to * MIN
          if (to > at + 5 * MIN) to -= DAY
          from = dayBegins(dayOf(to, undefined, 0), 0) + v.from * MIN
          if (from > to) from -= DAY
        } else continue
        const id = newId(from)
        store.put('span', id, { tag: t.name, start: from, off: offsetAt(from), end: to, endOff: offsetAt(to), ...(fields.by ? { by: fields.by } : {}) })
        made.push(id)
        rest = (rest.slice(0, t.from) + rest.slice(t.to)).replace(/[ \t]{2,}/g, ' ').trim()
      }
    }
    if (rest || fields.media?.length || fields.place || !made.length) {
      first = newId(at)
      store.put('note', first, { ...here(at), text: rest, ...fields, ...(made.length === 1 ? { span: made[0] } : {}) })
    } else first = made[0]
  })
  if (!quiet) say('Saved', undo)
  return first
}

export function forget(kind: 'note' | 'span', id: string) {
  const undo = store.step(() => {
    if (kind === 'span') for (const n of store.ix.bySpan.get(id) ?? []) store.remove('note', n.id)
    store.remove(kind, id)
  })
  say('Deleted', undo)
}
