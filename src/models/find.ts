import type { Hint } from '../core/sort'
import type { Tracker } from '../core/types'
import { isCommon } from '../core/words'
import type { Meanings } from './meanings'
import type { Things } from './things'

/** Whoever did not get a word right may still be right about the note. Measured on `tests/said/own*.txt`. */
const ALONE = { meanings: 0.4, things: 0.5 }
const TOGETHER = 0.62

/** What a model is asked for: trackers that no list of words covers. For the others it only adds mistakes. */
export const asked = (trackers: Tracker[]) => trackers.filter((t) => t.type !== 'form' && t.type !== 'choice' && !t.formula && !t.tag.includes('.') && !isCommon(t)).map(({ tag, label }) => ({ tag, label: label.toLowerCase() }))

/**
 * Two small models that are wrong about different things. One only knows which words are related, the other only sees
 * how they are used in the sentence, so what both half believe is worth more than what one is sure of.
 */
export async function find(text: string, list: { tag: string; label: string }[], models: { meanings?: Meanings; things?: Things }): Promise<(Hint & { sure: number })[]> {
  if (!list.length) return []
  const labels = list.map((t) => t.label)
  const near = models.meanings?.closest(text, labels)
  const named = (await models.things?.find(text, labels)) ?? []
  return list.flatMap(({ tag }, i) => {
    const a = near?.[i]
    const c = named.filter((n) => n.label === i).sort((x, y) => y.sure - x.sure)[0]
    const sure = near && models.things ? (a?.sure ?? 0) + 0.5 * (c?.sure ?? 0) : (a?.sure ?? c?.sure ?? 0)
    if (sure <= (near && models.things ? TOGETHER : near ? ALONE.meanings : ALONE.things)) return []
    // The words come from whoever is surer of itself.
    const from = c && c.sure > 0.5 ? c : a?.sure ? a : c
    return from ? [{ tag, from: from.from, to: from.to, sure }] : []
  })
}
