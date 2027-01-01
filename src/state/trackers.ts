import { newId } from '../core/id'
import { packs, type Pack } from '../core/library'
import { closure } from '../core/share'
import { heir } from '../core/tree'
import type { Board, Group, Tile, Tracker } from '../core/types'
import { contextOf, contexts, signOf } from './contexts'
import { faceOf, nounOf, nouns } from './nouns'
import { convert, unitOf } from '../core/units'
import { inSystem, other } from '../core/system'
import { rulesOf } from '../core/worth'
import { clock } from './clock.svelte'
import { store } from './store.svelte'
import { tabs } from './tabs.svelte'
import { say } from './toast.svelte'

/** A tab of Now. Without an id, the one that is open. */
export const board = (id = tabs.current.id): Board => store.get('board', id) ?? tabs.current

/** Whether a tile is someone or something that goes on, and no tracker. */
export const isName = (tag: string) => /^[@+]/.test(tag)
/** What a tile is called, whatever it stands for. */
export function signFor(tag: string): { emoji: string; label: string; picture?: string } {
  const name = tag.slice(1)
  if (tag[0] === '@') return { ...nounOf(name), emoji: faceOf(nounOf(name)) }
  if (tag[0] === '+') return { ...contextOf(name), emoji: signOf(contextOf(name)) }
  return store.tracker(tag)
}
/** What is on a tab. Some fill themselves. */
export function tilesOf(b: Board): Tile[] {
  if (b.all === 'trackers') return store.trackers.map((t) => ({ tag: t.tag, size: t.type === 'timer' ? 2 : 1 }))
  if (b.all === 'people') return nouns().map((n) => ({ tag: `@${n.noun.name}`, size: 1 }))
  if (b.all === 'contexts') return contexts().map((c) => ({ tag: `+${c.name}`, size: 1 }))
  return b.tiles
}
export function addAll(all: NonNullable<Board['all']>) {
  const id = newId()
  store.put('board', id, { name: { trackers: 'All', people: 'People', contexts: 'Going on' }[all], order: Math.max(0, ...store.allBoards.map((b) => b.order)) + 1, tiles: [], all })
  tabs.pick(id)
}

export function place(tag: string, size: 0 | 1 | 2, id = tabs.current.id) {
  const b = board(id)
  const rest = b.tiles.filter((t) => t.tag !== tag)
  const at = b.tiles.findIndex((t) => t.tag === tag)
  const tiles: Tile[] = size === 0 ? rest : at < 0 ? [...b.tiles, { tag, size }] : b.tiles.map((t) => (t.tag === tag ? { ...t, size } : t))
  store.put('board', id, { tiles })
}
/** Moves past the next one of the same group, since that is what it stands beside. */
export function shiftTile(tag: string, by: 1 | -1, id = tabs.current.id) {
  const tiles = [...board(id).tiles]
  const i = tiles.findIndex((t) => t.tag === tag)
  if (i < 0) return
  let j = i + by
  while (tiles[j] && tiles[j].group !== tiles[i].group) j += by
  if (!tiles[j]) return
  ;[tiles[i], tiles[j]] = [tiles[j], tiles[i]]
  store.put('board', id, { tiles })
}
export function putInGroup(tag: string, group: string | undefined, id = tabs.current.id) {
  store.put('board', id, { tiles: board(id).tiles.map((t) => (t.tag === tag ? { tag, size: t.size, ...(group ? { group } : {}) } : t)) })
}
export function editGroup(name: string, f: Partial<Group>, id = tabs.current.id) {
  const { groups } = board(id)
  store.put('board', id, { groups: { ...groups, [name]: { ...groups?.[name], ...f } } })
}
export function renameGroup(old: string, name: string, id = tabs.current.id) {
  const b = board(id)
  const { [old]: look, ...rest } = b.groups ?? {}
  store.put('board', id, { tiles: b.tiles.map((t) => (t.group === old ? { ...t, group: name } : t)), groups: { ...rest, [name]: { ...look, ...rest[name] } } })
}

export function addTab(name: string, open = true): string {
  const id = newId()
  store.put('board', id, { name, order: Math.max(0, ...store.allBoards.map((b) => b.order)) + 1, tiles: [] })
  if (open) tabs.pick(id)
  return id
}
export function shiftTab(id: string, by: 1 | -1) {
  const list = store.allBoards.map((b) => b.id)
  const next = store.boards[store.boards.findIndex((b) => b.id === id) + by]
  if (!next) return
  const [i, j] = [list.indexOf(id), list.indexOf(next.id)]
  ;[list[i], list[j]] = [list[j], list[i]]
  store.step(() => list.forEach((x, order) => store.put('board', x, { order })))
}
export function removeTab(b: Board) {
  if (store.boards.length < 2) return
  say(`${b.name} removed. What was on it is still there.`, store.step(() => store.delete('board', b.id)))
}

export function addPack(pack: Pack) {
  const undo = store.step(() => {
    for (const given of pack.trackers) {
      const t = inSystem(given, store.settings.units)
      const old = store.byTag.get(t.tag)
      if (!old) store.put('tracker', t.tag, { ...t })
      else {
        // What someone has already set up stays as they left it. Only what it could not do before is added.
        const more = Object.fromEntries((['parts', 'gives', 'same', 'lasts', 'sizes'] as const).filter((k) => t[k] && !old[k]).map((k) => [k, t[k]]))
        if (old.type === t.type && Object.keys(more).length) store.put('tracker', t.tag, more)
      }
    }
    const { id, tiles } = board()
    const have = new Set(tiles.map((t) => t.tag))
    store.put('board', id, { tiles: [...tiles, ...pack.tiles.filter((t) => !have.has(t.tag))] })
  })
  say(`${pack.name} added`, undo)
}

/** One from the library, on the tab that is open. */
export function addSingle(t: Omit<Tracker, 'id'>) {
  const undo = store.step(() => {
    for (const d of closure([t.tag], (tag) => (tag === t.tag ? t : packs.flatMap((p) => p.trackers).find((x) => x.tag === tag)))) if (!store.byTag.has(d.tag)) store.put('tracker', d.tag, { ...inSystem(d, store.settings.units) })
    place(t.tag, t.type === 'timer' ? 2 : 1)
  })
  say(`${t.label} added`, undo)
}

/** `chips.lays` gets an entry of its own, so that it can have its own face and unit. */
export function setUp(tag: string, f: Partial<Tracker> = {}) {
  const { id: _, ...t } = heir(store.tracker(tag), tag)
  store.put('tracker', tag, { ...t, ...f })
}

/** The same again under another name, beside it on the tab. What was logged stays with the first. */
export function duplicate(t: Tracker): string {
  const base = `${t.tag.replace(/_\d+$/, '')}`
  let n = 2
  while (store.byTag.has(`${base}_${n}`)) n++
  const tag = `${base}_${n}`
  const { id: _i, words: _w, was: _u, sameWas: _s, formulaWas: _f, ...rest } = t
  const undo = store.step(() => {
    store.put('tracker', tag, { ...rest, tag, label: `${t.label} ${n}` })
    const b = board()
    const at = b.tiles.findIndex((x) => x.tag === t.tag)
    if (at >= 0) store.put('board', b.id, { tiles: b.tiles.toSpliced(at + 1, 0, { ...b.tiles[at], tag }) })
  })
  say(`${t.label} ${n} is set up like ${t.label}`, undo)
  return tag
}

/** Numbers without a unit keep meaning what they meant, if the new unit measures the same thing. */
export function changeUnit(t: Tracker, unit: string | undefined) {
  const k = t.unit && unit ? convert(1, t.unit, unit, rulesOf(t)) : null
  if (k === null || unitOf(t.unit!) === unitOf(unit!)) return store.put('tracker', t.tag, { unit })
  const to = (n: number | undefined) => (n === undefined ? undefined : Number(convert(n, t.unit!, unit!, rulesOf(t))!.toPrecision(3)))
  store.put('tracker', t.tag, { unit, min: to(t.min), max: to(t.max), step: to(t.step), was: [...(t.was ?? []), { until: clock.now(), unit: t.unit! }] })
}

/** Removes the tracker, not what was logged with it: the values are in the notes. */
export function removeTracker(t: Tracker) {
  const undo = store.step(() => {
    for (const b of store.allBoards) if (b.tiles.some((x) => x.tag === t.tag)) store.put('board', b.id, { tiles: b.tiles.filter((x) => x.tag !== t.tag) })
    store.delete('tracker', t.tag)
  })
  say(`${t.label} removed. What you logged stays.`, undo)
}

/** What is measured in the other system, and could be shown in this one. */
export const foreign = () => store.trackers.filter((t) => other(t.unit, store.settings.units))
export function changeSystem() {
  const list = foreign()
  const undo = store.step(() => {
    for (const t of list) changeUnit(t, other(t.unit, store.settings.units))
  })
  say(`${list.length} ${list.length === 1 ? 'tracker' : 'trackers'} changed`, undo)
}
