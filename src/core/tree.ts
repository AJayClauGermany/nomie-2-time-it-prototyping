import type { Tracker } from './types'

/**
 * Names with dots go from general to particular, as in Dendron: `chips.lays.cool_ranch`. Something logged under a
 * long name also counts for every shorter one, so the detail can be ignored until it is wanted.
 */
export const parentOf = (tag: string): string | undefined => (tag.includes('.') ? tag.slice(0, tag.lastIndexOf('.')) : undefined)
export const leafOf = (tag: string) => tag.slice(tag.lastIndexOf('.') + 1)
/** `a.b.c` → `a.b.c`, `a.b`, `a`. */
export function lineOf(tag: string): string[] {
  const out = [tag]
  for (let p = parentOf(tag); p; p = parentOf(p)) out.push(p)
  return out
}
export const isUnder = (tag: string, top: string) => tag.startsWith(`${top}.`)
export const related = (a: string, b: string) => a === b || isUnder(a, b) || isUnder(b, a)

export const labelOf = (tag: string) => leafOf(tag).replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase())

/** What is known about a tag. Without an entry of its own, a longer name takes after the nearest shorter one. */
export function takesAfter(byTag: ReadonlyMap<string, Tracker>, tag: string): Tracker | undefined {
  const own = byTag.get(tag)
  if (own || !tag.includes('.')) return own
  for (const up of lineOf(tag).slice(1)) {
    const t = byTag.get(up)
    if (t) return heir(t, tag)
  }
}
/** Its own thing, but asked, counted and coloured the same. What only makes sense once stays with the original. */
export function heir(t: Tracker, tag: string): Tracker {
  const { words: _w, formula: _f, gives: _g, ...rest } = t
  return { ...rest, id: tag, tag, label: labelOf(tag) }
}

/** The next names below one, whether they were set up or only ever written. */
export function below(top: string, tags: Iterable<string>): string[] {
  const out = new Set<string>()
  for (const t of tags) if (isUnder(t, top)) out.add(`${top}.${t.slice(top.length + 1).split('.')[0]}`)
  return [...out]
}
