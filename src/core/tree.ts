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
  if (!tag.includes('.')) return own
  const line = lineOf(tag).slice(1).flatMap((up) => byTag.get(up) ?? [])
  const t = own ?? (line[0] && heir(line[0], tag))
  // All cookies are like the one packet that was typed in, until one of them has its own.
  let { same, sameWas = [] } = t ?? {}
  for (const x of line) {
    if (same) break
    if (!x.same && !x.sameWas) continue
    same = x.same
    // What it had itself counts for as long as it had it.
    const own = sameWas.at(-1)?.until ?? -Infinity
    sameWas = [...sameWas, ...(x.sameWas ?? []).filter((w) => w.until > own)]
  }
  return t && same !== t.same || t && sameWas.length !== (t.sameWas?.length ?? 0) ? { ...t, same, sameWas } : t
}
/** Its own thing, but asked, counted and coloured the same. What only makes sense once stays with the original. */
export function heir(t: Tracker, tag: string): Tracker {
  const { words: _w, formula: _f, formulaWas: _e, gives: _g, same: _s, sameWas: _b, ...rest } = t
  return { ...rest, id: tag, tag, label: labelOf(tag) }
}

/** The next names below one, whether they were set up or only ever written. */
export function below(top: string, tags: Iterable<string>): string[] {
  const out = new Set<string>()
  for (const t of tags) if (isUnder(t, top)) out.add(`${top}.${t.slice(top.length + 1).split('.')[0]}`)
  return [...out]
}
