import { flat, insideOf, readValue, tokens, type Token } from '../core/text'
import { below, isUnder, lineOf } from '../core/tree'
import type { Note, Tracker } from '../core/types'
import { amount, convert, dimensionOf, neat, unitOf } from '../core/units'
import { rulesOf, worth } from '../core/worth'
import { clock } from './clock.svelte'
import { store } from './store.svelte'

/** Everything the sheet that logs one thing needs to know: its kinds, its parts, and whether it goes on. */

export function kindsOf(tag: string): string[] {
  return below(tag, [...store.byTag.keys(), ...store.ix.samples.keys()]).sort((a, b) => store.ix.of(b).length - store.ix.of(a).length || (a < b ? -1 : 1))
}
/** One tap is enough for most things. Those that come in kinds or are made of others get a sheet. */
export const asksMore = (t: Tracker) => !['timer', 'form'].includes(t.type) && !t.formula && (!!t.parts || kindsOf(t.tag).length > 0)

export const partsOf = (tag: string): string[] => {
  for (const t of lineOf(tag)) {
    const own = store.byTag.get(t)?.parts
    if (own) return own
  }
  return []
}

const tokenIn = (n: Note, tag: string): Token | undefined => tokens(n.text).find((t) => t.type === 'tracker' && (t.name === tag || isUnder(t.name, tag)))
/** The last one that can still be gone on with, if this kind of thing lasts. */
export function open(tag: string, before?: Note): Note | undefined {
  const lasts = store.ix.def(tag)?.lasts
  if (!lasts) return
  const now = before?.at ?? clock.now()
  const first = store.ix.of(tag).findLast((s) => s.note && !s.note.more && s.note.id !== before?.id && s.at <= now)?.note
  if (!first) return
  // It lasts from the last time someone went on with it.
  const last = Math.max(first.at, ...follow(first.id).filter((n) => n.at <= now).map((n) => n.at))
  return now - last <= lasts ? first : undefined
}
/** When someone went on with it. */
export const follow = (id: string): Note[] => store.ix.notes.filter((n) => n.more === id)

/** What the last one was made of, to do the same again. */
export function recipe(tag: string): { name: string; inside: string } | undefined {
  for (const s of store.ix.of(tag).toReversed()) {
    const t = s.note && !s.note.more && tokenIn(s.note, tag)
    if (t && t.parts) return { name: t.name, inside: insideOf(s.note!.text, t) }
  }
}

/** Says what a typed amount comes to in the unit of the tracker, or why it does not. */
export function meaning(text: string, t: Tracker): { text: string; ok: boolean } | undefined {
  const v = readValue(text)
  if (v.kind !== 'number' || !v.unit || !t.unit || unitOf(v.unit) === unitOf(t.unit)) return
  const n = worth(v, text, t)
  if (n !== null && convert(v.n, v.unit, t.unit, rulesOf(t)) !== null) return { text: `= ${amount(neat(n), t.unit)}`, ok: true }
  const [a, b] = [dimensionOf(v.unit), dimensionOf(t.unit)]
  if ([a, b].includes('mass') && [a, b].includes('volume')) return { text: `To turn ${v.unit} into ${t.unit}, say in the settings of ${t.label} how much a millilitre weighs`, ok: false }
  if (!a || !b) return { text: `Say in the settings of ${t.label} how much one ${unitOf(a ? t.unit : v.unit)} is`, ok: false }
  return { text: `${v.unit} cannot become ${t.unit}, so it will not be added up`, ok: false }
}

/** How often each part was used with it, so that the usual ones come first. */
export function usedWith(tag: string): string[] {
  const n = new Map<string, number>()
  for (const s of store.ix.of(tag).slice(-60)) {
    const t = s.note && tokenIn(s.note, tag)
    for (const p of flat(t?.parts ?? [])) if (p.type === 'tracker') n.set(p.name, (n.get(p.name) ?? 0) + 1)
  }
  return [...n].sort((a, b) => b[1] - a[1]).map(([x]) => x)
}
