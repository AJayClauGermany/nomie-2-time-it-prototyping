import { newId } from '../core/id'
import { closure, namesOf, readShared, toLink, writeShared, type Shared } from '../core/share'
import { inSystem } from '../core/system'
import type { Template, Tracker } from '../core/types'
import { shareFile } from '../platform/device.svelte'
import { clock } from './clock.svelte'
import { store } from './store.svelte'
import { tabs } from './tabs.svelte'
import { say } from './toast.svelte'
import { board } from './trackers'

/** Sets of trackers, tabs, dashboards and goals, to give to others or to keep. */
export const templates = (): Template[] => store.all('template').sort((a, b) => a.name.localeCompare(b.name))

const nameOf = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'template'
export const sendFile = (t: Shared) => shareFile(new File([writeShared(t)], `${nameOf(t.name)}.time-it.json`, { type: 'application/json' }), new File([writeShared(t)], `${nameOf(t.name)}.txt`, { type: 'text/plain' }))
/** Hands it to another app, or puts it on the clipboard. Too much for a link goes as a file. */
export async function sendLink(t: Shared) {
  const link = await toLink(t, location.origin + location.pathname)
  if (!link) {
    say('Too much for a link, so here it is as a file')
    return void (await sendFile(t))
  }
  try {
    if (navigator.share) return void (await navigator.share({ title: t.name, url: link }))
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return
  }
  await navigator.clipboard.writeText(link)
  say(t.trackers.some((x) => x.picture) ? 'Link copied. Pictures are not in it' : 'Link copied')
}

const bare = <T extends { id: string }>({ id: _, ...x }: T) => x
/** One tracker, with everything it asks for or is made of. */
export const ofTracker = (t: Tracker): Shared => ({ name: t.label, trackers: closure([t.tag], (x) => store.byTag.get(x)), boards: [], dashboards: [], goals: [] })
export interface Chosen {
  name: string
  about?: string
  trackers: string[]
  boards: string[]
  dashboards: string[]
  goals: string[]
}
/** People stay out of it: a tab with someone on it goes without them. */
export function compose(c: Chosen): Shared {
  const boards = store.boards.filter((b) => c.boards.includes(b.id)).map(({ order: _, ...b }) => ({ ...bare(b), tiles: b.tiles.filter((t) => t.tag[0] !== '@') }))
  const dashboards = store.all('dashboard').filter((d) => c.dashboards.includes(d.id)).map(({ order: _, ...d }) => ({ ...bare(d), widgets: d.widgets.filter((w) => w.of?.[0] !== '@' && w.type !== 'plugin') }))
  const goals = store.all('goal').filter((g) => c.goals.includes(g.id)).map(({ order: _, ...g }) => bare(g)).filter((g) => g.of[0] !== '@')
  const wanted = [...c.trackers, ...boards.flatMap((b) => b.tiles.map((t) => t.tag)), ...dashboards.flatMap((d) => d.widgets.flatMap((w) => w.of ?? [])), ...goals.map((g) => g.of)]
  return { name: c.name.trim() || 'Template', ...(c.about?.trim() ? { about: c.about.trim() } : {}), trackers: closure([...new Set(wanted)], (x) => store.byTag.get(x)), boards, dashboards, goals }
}
export const keep = (t: Shared) => store.put('template', newId(clock.now()), { ...t })

/**
 * Adds what was chosen of it. What someone has already set up stays as it is, and nothing is added a second time, so
 * the same template can be opened again after it grew.
 */
export function add(t: Shared, want: { trackers: ReadonlySet<string>; goals: boolean; dashboards: boolean; boards: boolean }) {
  const undo = store.step(() => {
    for (const d of closure([...want.trackers], (tag) => t.trackers.find((x) => x.tag === tag))) if (!store.byTag.has(d.tag)) store.put('tracker', d.tag, { ...inSystem(d, store.settings.units) })
    const there = (tag: string) => /^[@+]/.test(tag) || store.byTag.has(tag)
    const last = <T extends { order: number }>(list: T[]) => Math.max(0, ...list.map((x) => x.order)) + 1
    if (want.boards) for (const b of t.boards) {
      const old = store.allBoards.find((x) => x.name.toLowerCase() === b.name.toLowerCase() && !x.all)
      const tiles = b.tiles.filter((x) => there(x.tag) && !old?.tiles.some((y) => y.tag === x.tag))
      if (old) {
        store.carry(old.id, true)
        store.put('board', old.id, { tiles: [...old.tiles, ...tiles], groups: { ...b.groups, ...old.groups } })
      }
      else if (tiles.length || b.all) {
        const id = newId()
        store.put('board', id, { ...b, tiles, order: last(store.allBoards) })
        tabs.pick(id)
      }
    }
    // Otherwise nobody would find them again. What others ask for is found there.
    if (!want.boards || !t.boards.length) {
      const { id, tiles } = board()
      const inside = new Set(t.trackers.filter((d) => want.trackers.has(d.tag)).flatMap(namesOf))
      const fresh = t.trackers.filter((d) => want.trackers.has(d.tag) && !inside.has(d.tag) && !store.boards.some((b) => b.tiles.some((x) => x.tag === d.tag)))
      if (fresh.length) store.put('board', id, { tiles: [...tiles, ...fresh.map((d) => ({ tag: d.tag, size: d.type === 'timer' ? (2 as const) : (1 as const) }))] })
    }
    if (want.dashboards && t.dashboards.length) {
      store.set('dashboards', true)
      for (const d of t.dashboards) if (!store.all('dashboard').some((x) => x.name === d.name)) store.put('dashboard', newId(), { ...d, order: last(store.all('dashboard')) })
    }
    if (want.goals && t.goals.length) {
      store.set('goals', true)
      for (const g of t.goals) if (there(g.of) && !store.all('goal').some((x) => x.of === g.of && x.what === g.what && x.is === g.is && x.per === g.per)) store.put('goal', newId(), { ...g, order: last(store.all('goal')) })
    }
  })
  say(`${t.name} added`, undo)
}
export async function readFile(f: File): Promise<Shared | undefined> {
  try {
    return readShared(JSON.parse(await f.text()))
  } catch {
    return
  }
}
