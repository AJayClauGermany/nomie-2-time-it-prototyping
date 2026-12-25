import { readMarkdown, toCsv, toMarkdown } from '../core/export'
import type { demo } from '../core/demo'
import { newId } from '../core/id'
import type { Note, Span } from '../core/types'
import { store } from '../state/store.svelte'
import { shareFile } from './device.svelte'

type Loose = ReturnType<typeof demo>

/** Adds notes and spans that have no ids yet. Large imports are one step, so one undo. */
export function bring(data: Loose, by: string): () => void {
  return store.step(() => {
    for (const { notes, ...span } of data.spans) {
      const id = newId(span.start)
      store.put('span', id, { ...span, by } as Partial<Omit<Span, 'id'>>)
      for (const n of notes) store.put('note', newId(n.at), { ...n, span: id, by })
    }
    for (const n of data.notes) store.put('note', newId(n.at), { ...n, by } as Partial<Omit<Note, 'id'>>)
  })
}

export function importMarkdown(files: { name: string; text: string }[]): { undo: () => void; text: string } {
  const all: Loose = { notes: [], spans: [] }
  let days = 0
  for (const f of files) {
    // One file can hold many days, each starting with its own header.
    for (const part of f.text.split(/(?=^---\ndate: )/m)) {
      const day = /^date: (\d{4}-\d\d-\d\d)$/m.exec(part)?.[1] ?? /(\d{4}-\d\d-\d\d)/.exec(f.name)?.[1]
      if (!day || !part.trim()) continue
      const r = readMarkdown(day, part)
      all.notes.push(...r.notes)
      all.spans.push(...(r.spans as Loose['spans']))
      days++
    }
  }
  return { undo: bring(all, 'import'), text: `${days} days` }
}

export async function exportMarkdown() {
  const files = toMarkdown(store.ix)
  await shareFile(new File([[...files.values()].join('\n')], 'time-it.md', { type: 'text/markdown' }))
  return files.size
}
export const exportCsv = () => shareFile(new File([toCsv(store.ix)], 'time-it.csv', { type: 'text/csv' }))
