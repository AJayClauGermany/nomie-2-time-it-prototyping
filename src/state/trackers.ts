import type { Pack } from '../core/library'
import type { Board, Tile, Tracker } from '../core/types'
import { store } from './store.svelte'
import { say } from './toast.svelte'

export const board = (id = 'main'): Board => store.get('board', id) ?? { id: 'main', name: 'Now', order: 0, tiles: [] }

export function place(tag: string, size: 0 | 1 | 2, id = 'main') {
  const b = board(id)
  const rest = b.tiles.filter((t) => t.tag !== tag)
  const at = b.tiles.findIndex((t) => t.tag === tag)
  const tiles: Tile[] = size === 0 ? rest : at < 0 ? [...b.tiles, { tag, size }] : b.tiles.map((t) => (t.tag === tag ? { tag, size } : t))
  store.put('board', id, { tiles })
}
export function shiftTile(tag: string, by: number, id = 'main') {
  const tiles = [...board(id).tiles]
  const i = tiles.findIndex((t) => t.tag === tag)
  const j = i + by
  if (i < 0 || j < 0 || j >= tiles.length) return
  ;[tiles[i], tiles[j]] = [tiles[j], tiles[i]]
  store.put('board', id, { tiles })
}

export function addPack(pack: Pack) {
  const undo = store.step(() => {
    // What someone has already set up stays as they left it.
    for (const t of pack.trackers) if (!store.byTag.has(t.tag)) store.put('tracker', t.tag, { ...t })
    const have = new Set(board().tiles.map((t) => t.tag))
    store.put('board', 'main', { tiles: [...board().tiles, ...pack.tiles.filter((t) => !have.has(t.tag))] })
  })
  say(`${pack.name} added`, undo)
}

/** Removes the tracker, not what was logged with it: the values are in the notes. */
export function removeTracker(t: Tracker) {
  const undo = store.step(() => {
    for (const b of store.boards) if (b.tiles.some((x) => x.tag === t.tag)) store.put('board', b.id, { tiles: b.tiles.filter((x) => x.tag !== t.tag) })
    store.remove('tracker', t.tag)
  })
  say(`${t.label} removed. What you logged stays.`, undo)
}
