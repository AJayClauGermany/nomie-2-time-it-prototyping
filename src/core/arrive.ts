import type { Result } from './migrate'
import type { Kind, Note, Rows, Span, Tile, Tracker } from './types'
import { flat, tokens } from './text'

/** What is here before something is brought in. */
export interface There {
  notes: Note[]
  spans: Span[]
  trackers: Tracker[]
  tiles: Tile[]
  /** Whether there was ever something under this name, even if it was deleted since. */
  has: (kind: Kind, id: string) => boolean
}
export type Change = { [K in Kind]: { kind: K; id: string; fields: Partial<Omit<Rows[K], 'id'>> } }[Kind]

/**
 * What to write so that everything from Nomie is here, next to what the person has already done.
 *
 * Doing it again with a newer backup only adds what is new: what was changed or deleted here since stays that way.
 */
export function arrive(r: Result, there: There): { write: Change[]; drop: { kind: Kind; id: string }[] } {
  const again = [there.notes, there.spans].some((l) => l.some((x) => x.by === 'nomie'))
  const own = new Set(there.spans.filter((s) => s.by !== 'nomie').map((s) => s.tag))
  for (const n of there.notes) if (n.by !== 'nomie') for (const t of flat(tokens(n.text))) if (t.type === 'tracker') own.add(t.name)
  const known = new Map(there.trackers.map((t) => [t.tag, t]))
  const fresh = (kind: 'note' | 'span') => (x: { id: string }) => !again || !there.has(kind, x.id)

  const trackers = r.trackers.flatMap((t): Change[] => {
    const old = known.get(t.tag)
    if (old && again) return []
    let fields: Partial<Omit<Tracker, 'id'>> = t
    // Nothing was logged with it, so it is only what the app came with. What Nomie says about it fits the data.
    if (old && !own.has(t.tag)) fields = { ...old, min: undefined, max: undefined, step: undefined, minLabel: undefined, maxLabel: undefined, picks: undefined, unit: undefined, stops: undefined, input: undefined, ...t }
    else if (old) {
      fields = { type: t.type === 'timer' ? 'timer' : old.type }
      if (old.type === 'range' && t.type === 'range') Object.assign(fields, { min: Math.min(old.min ?? 1, t.min ?? 1), max: Math.max(old.max ?? 10, t.max ?? 10) })
      if (old.type === 'choice' && t.type === 'choice') Object.assign(fields, { picks: [...new Set([...(old.picks ?? []), ...(t.picks ?? [])])], many: true })
      if (old.type === 'form' && t.type === 'form') fields.items = [...new Set([...(old.items ?? []), ...(t.items ?? [])])]
    }
    delete (fields as { id?: string }).id
    return [{ kind: 'tracker', id: t.tag, fields }]
  })
  // An early version of this app stored trackers from Nomie under names that nothing else could find.
  const drop = there.trackers.filter((t) => t.id.startsWith('tracker:')).map((t) => ({ kind: 'tracker' as const, id: t.id }))

  const placed = new Set(there.tiles.map((t) => t.tag))
  const timers = new Set(r.trackers.filter((t) => t.type === 'timer').map((t) => t.tag))
  const tiles = again ? [] : r.tiles.filter((t) => !placed.has(t)).map((tag): Tile => ({ tag, size: timers.has(tag) ? 2 : 1 }))
  // A card that is here already is the person's own.
  const cards = (['noun', 'context'] as const).flatMap((kind) => r[`${kind}s`].filter((c) => !there.has(kind, c.name)).map((fields) => ({ kind, id: fields.name, fields }) as Change))
  const write: Change[] = [
    ...trackers,
    ...cards,
    ...r.notes.filter(fresh('note')).map(({ id, ...fields }): Change => ({ kind: 'note', id, fields })),
    ...r.spans.filter(fresh('span')).map(({ id, ...fields }): Change => ({ kind: 'span', id, fields })),
  ]
  if (tiles.length) write.push({ kind: 'board', id: 'main', fields: { tiles: [...there.tiles, ...tiles] } })
  return { write, drop }
}
