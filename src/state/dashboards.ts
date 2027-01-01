import { newId } from '../core/id'
import type { Dashboard, Widget } from '../core/types'
import { clock } from './clock.svelte'
import { scored } from './sources'
import { store } from './store.svelte'
import { say } from './toast.svelte'

export const dashboards = (): Dashboard[] => (store.settings.dashboards ? store.all('dashboard').sort((a, b) => a.order - b.order) : [])
export const putWidgets = (id: string, widgets: Widget[]) => store.put('dashboard', id, { widgets })
export function addDashboard(name: string, widgets: Widget[] = []): string {
  const id = newId(clock.now())
  store.put('dashboard', id, { name, order: Math.max(0, ...store.all('dashboard').map((d) => d.order)) + 1, widgets })
  return id
}
/** Something to begin with, made of what this person tracks. */
export function suggested(): Widget[] {
  const n = (() => { let i = 0; return () => `w${++i}` })()
  const often = store.trackers.filter((t) => !['form', 'text', 'choice'].includes(t.type) && store.ix.of(t.tag).length > 2).sort((a, b) => store.ix.of(b.tag).length - store.ix.of(a.tag).length).slice(0, 4)
  return [
    { id: n(), type: 'day', range: 'today', wide: true },
    ...(store.settings.goals ? [{ id: n(), type: 'goals', wide: true } as Widget] : []),
    ...often.slice(0, 2).map((t): Widget => ({ id: n(), type: 'value', of: t.tag, range: 'last-7', usual: true })),
    ...often.slice(2).map((t): Widget => ({ id: n(), type: 'last', of: t.tag })),
    ...often.slice(0, 1).map((t): Widget => ({ id: n(), type: 'bar', of: t.tag, range: 'last-7', wide: true })),
    ...(scored() ? [{ id: n(), type: 'positivity', range: 'last-30', wide: true } as Widget] : []),
  ]
}
export function removeDashboard(d: Dashboard) {
  const undo = store.step(() => store.remove('dashboard', d.id))
  say(`${d.name} removed`, undo)
}
export function shiftWidget(d: Dashboard, id: string, by: 1 | -1) {
  const list = [...d.widgets]
  const i = list.findIndex((w) => w.id === id)
  if (!list[i + by]) return
  ;[list[i], list[i + by]] = [list[i + by], list[i]]
  putWidgets(d.id, list)
}
export function removeWidget(d: Dashboard, id: string) {
  const undo = store.step(() => putWidgets(d.id, d.widgets.filter((w) => w.id !== id)))
  say('Removed', undo)
}
