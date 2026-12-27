import { newIn } from '../core/contexts'
import { FACES, guess, surely } from '../core/nouns'
import { toTag } from '../core/text'
import { labelOf } from '../core/tree'
import type { Noun } from '../core/types'
import { store } from './store.svelte'

/** The card behind an @, or what one would look like. */
export function nounOf(name: string): Noun {
  return store.get('noun', name) ?? { id: name, name, label: labelOf(name), what: guess(name, (store.ix.people.get(name) ?? []).slice(-20).map((s) => s.note!.text)) }
}
export const faceOf = (n: Noun) => n.emoji || FACES[n.what]
export function editNoun(name: string, f: Partial<Omit<Noun, 'id'>>) {
  const { id: _, ...now } = nounOf(name)
  store.put('noun', name, store.get('noun', name) ? f : { ...now, ...f })
}
export const nounText = (name: string) => `${faceOf(nounOf(name))} ${nounOf(name).label}`
/** The name of someone or somewhere that was mentioned before, from what people call it. */
export function knownNoun(text: string): string | undefined {
  const tag = toTag(text)
  if (store.get('noun', tag) || store.ix.people.has(tag)) return tag
  return store.nouns.find((n) => n.label.toLowerCase() === text.toLowerCase())?.name
}
/** Keeps what someone new is called, as it was typed, before the text only has a tag for it. */
export function meet(text: string, day: string) {
  for (const n of newIn(text, day, knownNoun)) {
    if (!store.get('noun', n.name) && !store.ix.people.has(n.name)) editNoun(n.name, { label: n.label.replace(/^./, (c) => c.toUpperCase()), what: surely(n.name) ?? (n.place ? 'place' : 'person') })
  }
}
/** Everyone and everything that was ever mentioned, or has a card. The latest first. */
export function nouns(): { noun: Noun; times: number; last: number }[] {
  const names = new Set([...store.all('noun').map((n) => n.name), ...store.ix.people.keys()])
  return [...names].map((name) => {
    const list = store.ix.people.get(name) ?? []
    return { noun: nounOf(name), times: list.length, last: list.at(-1)?.at ?? 0 }
  }).sort((a, b) => b.last - a.last)
}
