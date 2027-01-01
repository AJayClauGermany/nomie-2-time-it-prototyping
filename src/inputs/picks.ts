import { contextOf, signOf } from '../state/contexts'
import { nounText } from '../state/nouns'
import { store } from '../state/store.svelte'

/** A line of a list that ends with a colon is the heading of those below it. */
export function grouped(picks: string[], query = ''): { name: string; picks: string[] }[] {
  const out: { name: string; picks: string[] }[] = []
  const q = query.trim().toLowerCase()
  for (const p of picks) {
    if (p.endsWith(':')) out.push({ name: p.slice(0, -1).trim(), picks: [] })
    else if (!q || pickText(p).toLowerCase().includes(q)) {
      if (!out.length) out.push({ name: '', picks: [] })
      out.at(-1)!.picks.push(p)
    }
  }
  return out.filter((g) => g.picks.length)
}
/** `#run`, `@sam` and `+ill` can stand in a list, and are logged themselves when they are chosen. */
export function pickText(p: string): string {
  const name = p.slice(1)
  if (/^#\S+$/.test(p)) return `${store.tracker(name).emoji} ${store.tracker(name).label}`
  if (/^@\S+$/.test(p)) return nounText(name)
  if (/^\+\S+$/.test(p)) return `${signOf(contextOf(name))} ${contextOf(name).label}`
  return p
}
