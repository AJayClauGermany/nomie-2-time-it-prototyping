import { store } from './store.svelte'

/** What can be first when the app is opened. A tab of Now counts as a place of its own. */
export function places(): [string, string][] {
  const { goals, dashboards, streaks } = store.settings
  const tabs = store.boards.length > 1 ? store.boards.map((b): [string, string] => [`now?board=${b.id}`, `Now: ${b.name}`]) : []
  return [
    ['now', 'Now'], ...tabs, ['days', 'Days'], ['insights', 'Insights'], ['theme', 'Theme'], ['search', 'Search'],
    ...(goals ? [['goals', 'Goals'] as [string, string]] : []),
    ...(dashboards ? [['dashboards', 'Dashboards'] as [string, string], ...store.all('dashboard').map((d): [string, string] => [`dashboards/${d.id}`, `Dashboard: ${d.name}`])] : []),
    ...(streaks ? [['streaks', 'Streaks and awards'] as [string, string]] : []),
  ]
}
export function startAt() {
  const { opens } = store.settings
  // What was removed or turned off since is not opened.
  if (opens === 'now' || !places().some(([id]) => id === opens)) return
  history.replaceState(null, '', `#/${opens}`)
  dispatchEvent(new HashChangeEvent('hashchange'))
}
