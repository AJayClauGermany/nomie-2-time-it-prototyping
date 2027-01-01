import type { Kind, Note, Said, Span } from './types'

/** Something deleted, and everything that went with it: the laps of a run, the picture of a note. */
export interface Bundle<T> {
  first: T
  with: T[]
}
interface One {
  kind: Kind
  id: string
  at: number
  value: unknown
}

/** What was deleted in one go belongs together, and nobody wants a picture back without its note. */
export function bundles<T extends One>(list: T[]): Bundle<T>[] {
  const by = new Map(list.map((x) => [`${x.kind}:${x.id}`, x]))
  const over = new Map<T, T>()
  for (const x of list) {
    const part = (key: string) => {
      const p = by.get(key)
      // Deleted another day, it is a thing of its own.
      if (p && p !== x && !over.has(p) && Math.abs(p.at - x.at) < 5000) over.set(p, x)
    }
    if (x.kind === 'note' || x.kind === 'said') for (const m of (x.value as Note).media ?? []) part(`media:${m}`)
    if (x.kind === 'note' || x.kind === 'span') part(`said:${(x.value as Note | Span).said}`)
  }
  for (const x of list) {
    const span = x.kind === 'note' ? by.get(`span:${(x.value as Note).span}`) : undefined
    if (span && Math.abs(span.at - x.at) < 5000) over.set(x, span)
  }
  const top = (x: T): T => (over.has(x) ? top(over.get(x)!) : x)
  const out = new Map<T, Bundle<T>>()
  for (const x of list) if (!over.has(x) && x.kind !== 'media') out.set(x, { first: x, with: [] })
  for (const x of list) if (over.has(x)) out.get(top(x))?.with.push(x)
  return [...out.values()]
}

/** A few words that say which one it was. */
export function wordsOf({ kind, value, id }: One): string {
  const v = value as Record<string, unknown>
  const text = kind === 'note' || kind === 'said' || kind === 'nudge' ? (v as unknown as Said).text : (v.label ?? v.name ?? v.of)
  return typeof text === 'string' ? text.trim() : id
}
