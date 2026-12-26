import { demo } from '../../src/core/demo'
import { Index } from '../../src/core/index'
import { packs, RESTED, SLEEP } from '../../src/core/library'
import { seeded } from '../../src/core/stats'
import type { Note, Span, Tracker } from '../../src/core/types'

export const NOW = new Date('2026-06-15T21:50').getTime()
/** In two packs, the first one counts, as when someone adds them one after the other. */
export const trackers: Tracker[] = [SLEEP, RESTED, ...packs.flatMap((p) => p.trackers)].map((t) => ({ ...t, id: t.tag })).filter((t, i, all) => all.findIndex((x) => x.tag === t.tag) === i)
export function demoIndex(days: number, seed: number, now = NOW, shuffle = false) {
  const d = demo(days, now, seed)
  const notes: Note[] = d.notes.map((n, i) => ({ ...n, id: `n${i}` }))
  const spans: Span[] = d.spans.map(({ notes: own, ...s }, i) => {
    own.forEach((n, k) => notes.push({ ...n, id: `s${i}n${k}`, span: `s${i}` }))
    return { ...s, id: `s${i}` }
  })
  if (shuffle) {
    // Every evening's answers move to another evening, which breaks every real connection to them.
    const random = seeded(seed + 1000)
    const evening = notes.filter((n) => n.text.startsWith('#mood'))
    const texts = evening.map((n) => n.text)
    for (let i = texts.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[texts[i], texts[j]] = [texts[j], texts[i]]
    }
    evening.forEach((n, i) => (n.text = texts[i]))
  }
  return new Index(notes, spans, trackers, now)
}
