import type { IconName } from '../ui/Icon.svelte'
import { ui } from '../ui/ui.svelte'
import { write } from './actions'
import { contextOf, contexts, signOf } from './contexts'
import { follow } from './links'
import { lock } from './lock.svelte'
import { faceOf, nouns } from './nouns'
import { extras, PARTS } from './parts'
import { go } from './route.svelte'
import { sources } from './sources'
import { store } from './store.svelte'

/** Everything one can go to or do, for those who would rather type than look for it. */
export interface Command {
  id: string
  name: string
  about?: string
  icon?: IconName
  emoji?: string
  words?: string
  run: () => void
}
export function commands(): Command[] {
  const to = (path: string) => () => go(path)
  const places: Command[] = [
    ...([['now', 'Now', 'now', 'home today'], ['days', 'Days', 'days', 'timeline calendar history'], ['insights', 'Insights', 'insights', 'statistics'], ['theme', 'Theme', 'theme', 'question prompt'], ['look', 'Look back on one thing', 'insights', 'charts graph statistics'], ['search', 'Search', 'search', 'find'], ['back', 'On this day', 'clock', 'years ago memories'], ['places', 'Places', 'pin', 'map where'], ['lab', 'Lab', 'lab', 'experiments']] as [string, string, IconName, string][]).map(([id, name, icon, words]) => ({ id: `go-${id}`, name, icon, words, run: to(id) })),
    ...extras().map(([id, name, about, icon]) => ({ id: `go-${id}`, name, about, icon, run: to(id) })),
    ...PARTS.map((p) => ({ id: `go-${p.id}`, name: p.name, about: p.about, icon: p.icon, words: p.words, run: to(`more/${p.id}`) })),
  ]
  const seen = new Set(sources().map((s) => s.of))
  const trackers = store.trackers.flatMap((t): Command[] => {
    const words = `${t.tag} ${(t.words ?? []).join(' ')}`
    const runs = store.running.some((s) => s.tag === t.tag)
    return [
      ...(t.formula ? [] : [{ id: `do-${t.tag}`, name: t.type !== 'timer' ? `Log ${t.label}` : runs ? `Stop ${t.label}` : `Start ${t.label}`, emoji: t.emoji, words, run: () => follow(['do', t.type === 'timer' ? 'toggle' : 'log', t.tag], new URLSearchParams()) }]),
      ...(seen.has(t.tag) ? [{ id: `look-${t.tag}`, name: `Look back on ${t.label}`, emoji: t.emoji, words, run: to(`look/${encodeURIComponent(t.tag)}`) }] : []),
      { id: `set-${t.tag}`, name: `Change ${t.label}`, emoji: t.emoji, words: `${words} edit set up`, run: () => ui.show({ kind: 'tracker', tag: t.tag }) },
    ]
  })
  return [
    ...trackers, ...places,
    ...store.all('plugin').filter((p) => p.on).map((p): Command => ({ id: `plugin-${p.id}`, name: p.name, about: 'Plugin', icon: 'plus', run: () => ui.show({ kind: 'plugin', id: p.id }) })),
    { id: 'new', name: 'Add something to track', icon: 'plus', words: 'new tracker library create', run: () => ui.show({ kind: 'library' }) },
    { id: 'arrange', name: 'Arrange Now', icon: 'more', words: 'tabs boards groups sizes', run: () => ui.show({ kind: 'tabs' }) },
    ...(lock.on ? [{ id: 'lock', name: 'Lock now', icon: 'lock' as const, run: () => (ui.close(), lock.now()) }] : []),
    ...nouns().map(({ noun }): Command => ({ id: `@${noun.name}`, name: noun.label, emoji: faceOf(noun), about: noun.what, words: `@${noun.name}`, run: () => ui.show({ kind: 'noun', name: noun.name }) })),
    ...contexts().map((c): Command => ({ id: `+${c.name}`, name: contextOf(c.name).label, emoji: signOf(contextOf(c.name)), about: 'What goes on', words: `+${c.name}`, run: () => ui.show({ kind: 'context', name: c.name }) })),
  ]
}
/** Every word has to be somewhere. What begins with it comes before what only has it inside. */
export function match(all: Command[], text: string): Command[] {
  const list = text.toLowerCase().split(/\s+/).filter(Boolean)
  const score = (c: Command) => {
    const [name, rest] = [c.name.toLowerCase(), `${c.about ?? ''} ${c.words ?? ''}`.toLowerCase()]
    let sum = 0
    for (const w of list) {
      const s = name.startsWith(w) ? 4 : name.split(/\s+/).some((x) => x.startsWith(w)) ? 3 : rest.split(/\s+/).some((x) => x.startsWith(w)) ? 2 : name.includes(w) ? 1 : 0
      if (!s) return 0
      sum += s
    }
    return sum
  }
  return all.map((c, i) => ({ c, i, s: score(c) })).filter((x) => x.s).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.c)
}
/** What can be done with the words themselves. */
export const withText = (text: string): Command[] => [
  { id: 'search', name: `Search for “${text}”`, icon: 'search', run: () => go(`search?q=${encodeURIComponent(text)}`) },
  { id: 'write', name: `Write down “${text}”`, icon: 'pen', run: () => (write(text), ui.close()) },
]
