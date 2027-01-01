import type { Brought } from '../core/csv'
import { store } from './store.svelte'
import { say } from './toast.svelte'

/** As one step. What came from the same file before is not added again, and trackers that are there stay as they are. */
export function takeTable(b: Brought, name: string) {
  let [fresh, again] = [0, 0]
  const undo = store.step(() => {
    for (const t of b.trackers) if (!store.byTag.has(t.tag)) store.put('tracker', t.tag, { ...t })
    const have = new Set([...store.all('span'), ...store.all('note')].map((x) => x.id))
    for (const { id, ...s } of b.spans) {
      if (have.has(id)) again++
      else store.put('span', id, { ...s, by: 'csv' }), fresh++
    }
    for (const { id, ...n } of b.notes) {
      if (have.has(id)) again += n.span ? 0 : 1
      else store.put('note', id, { ...n, by: 'csv' }), (fresh += n.span ? 0 : 1)
    }
  })
  say([fresh ? `${fresh} brought in from ${name}` : 'Nothing new in it', again && `${again} were here already`].filter(Boolean).join('. '), undo)
}
