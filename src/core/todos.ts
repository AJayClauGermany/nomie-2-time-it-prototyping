import type { Note } from './types'

/**
 * Something to do is a pair of brackets anywhere in a note, as in Nomie: `[] call mum`, `[ ] milk`, `[x] bread`. What
 * follows is what it is about, up to the end of the line or the next one.
 */
export const BOX = /(`[^`\n]*`)|\[([ xX]?)\](?!\()/g

export interface Todo {
  /** Which line, and which one on it. */
  line: number
  nth: number
  done: boolean
  text: string
}

export function todos(text: string): Todo[] {
  if (!text.includes('[')) return []
  const out: Todo[] = []
  let code = false
  for (const [line, l] of text.split('\n').entries()) {
    if (/^```/.test(l)) code = !code
    if (code) continue
    const found = [...l.matchAll(BOX)].filter((m) => m[1] === undefined)
    found.forEach((m, nth) => out.push({ line, nth, done: /x/i.test(m[2]), text: l.slice(m.index + m[0].length, found[nth + 1]?.index).replace(/[\s,;-]+$/, '').trim() }))
  }
  return out
}

/** Ticks or unticks one of them. */
export function check(text: string, line: number, nth = 0): string {
  const lines = text.split('\n')
  let i = 0
  lines[line] = lines[line].replace(BOX, (all, code, x) => (code !== undefined || i++ !== nth ? all : /x/i.test(x) ? '[ ]' : '[x]'))
  return lines.join('\n')
}

/** All of them, the latest note first. */
export const allTodos = (notes: readonly Note[]): (Todo & { note: Note })[] => notes.toReversed().flatMap((note) => todos(note.text).filter((t) => t.text).map((t) => ({ ...t, note })))
