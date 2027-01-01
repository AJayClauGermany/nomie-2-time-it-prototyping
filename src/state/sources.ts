import { FOCUS } from '../core/positivity'
import type { Source } from '../core/source'
import { contextOf, contexts, signOf } from './contexts'
import { nouns } from './nouns'
import { store } from './store.svelte'
import { isName, signFor } from './trackers'

/** What a source is called. */
export function sourceName(of: string): { emoji: string; label: string; picture?: string } {
  if (of === '=good') return { emoji: '💚', label: 'How good it was' }
  const f = FOCUS.find((x) => `=${x.id}` === of)
  return f ? { emoji: f.emoji, label: f.name } : isName(of) || store.byTag.has(of) ? signFor(of) : store.tracker(of)
}
export const textOf = (of: string) => `${sourceName(of).emoji} ${sourceName(of).label}`
/** Whether anyone has said what is good, or what is for the mind. Until then nothing about it is shown. */
export const scored = () => store.trackers.some((t) => t.scores?.length) || store.ix.notes.some((n) => n.score !== undefined)
export const focused = () => store.trackers.some((t) => t.focus?.length)
/** Everything there is something to see about. `words`: also what has no number. */
export function sources(): { of: string; text: string; group: string }[] {
  const out = store.trackers.filter((t) => t.type !== 'form' && (t.formula || store.ix.of(t.tag).length)).map((t) => ({ of: t.tag, text: `${t.emoji} ${t.label}`, group: 'Trackers' }))
  // What was only ever written counts as well.
  for (const tag of store.ix.samples.keys()) if (!store.byTag.has(tag)) out.push({ of: tag, text: textOf(tag), group: 'Only written so far' })
  for (const n of nouns()) if (n.times) out.push({ of: `@${n.noun.name}`, text: textOf(`@${n.noun.name}`), group: 'People, places, things' })
  for (const c of contexts(false)) if (c.times) out.push({ of: `+${c.name}`, text: `${signOf(contextOf(c.name))} ${contextOf(c.name).label}`, group: 'What goes on' })
  if (scored()) out.push({ of: '=good', text: textOf('=good'), group: 'Worked out' })
  if (focused()) for (const f of FOCUS) out.push({ of: `=${f.id}`, text: `${f.emoji} ${f.name}`, group: 'Worked out' })
  return out
}
export type { Source }
/** What a goal can be about: everything that can be counted, also before the first time. */
export function targets(): { of: string; text: string; group: string }[] {
  const known = sources().filter((s) => s.of !== '=good')
  const more = store.trackers.filter((t) => !['form', 'text'].includes(t.type) && !known.some((s) => s.of === t.tag)).map((t) => ({ of: t.tag, text: `${t.emoji} ${t.label}`, group: 'Trackers' }))
  return [...known, ...more].sort((a, b) => Number(b.group === 'Trackers') - Number(a.group === 'Trackers'))
}
