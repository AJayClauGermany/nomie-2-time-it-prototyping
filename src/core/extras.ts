import type { Compare, Focus, Prompt, Range, Score, WidgetType } from './types'

/**
 * What Nomie keeps besides logs, trackers and boards, as it stands in its files. What becomes of it is decided in
 * `migrate.ts`, which knows the new names of trackers and the units of their values.
 */
export interface Extras {
  goals: { id: string; of: string; is: Compare; target: number; per: 'day' | 'week' | 'month' }[]
  dashboards: { id: string; name: string; widgets: NomieWidget[] }[]
  searches: string[]
  prompts: Prompt[]
  /** As they are. Each is read like a small backup of its own. */
  templates: Record<string, unknown>[]
  /** They kept a streak, and were told so. */
  streaks: boolean
}
export interface NomieWidget {
  id: string
  type: WidgetType
  of?: string
  range?: Range
  wide: boolean
  text: string
  at?: number
  above: string
  below: string
  usual: boolean
}

export const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
export const text = (x: unknown) => (typeof x === 'string' ? x : typeof x === 'number' ? String(x) : '')
export const num = (x: unknown) => (x === '' || x === null || x === undefined || Number.isNaN(Number(x)) ? undefined : Number(x))
export const listOf = (x: unknown) => (Array.isArray(x) ? x : isRecord(x) ? Object.values(x) : []).filter(isRecord)

const COMPARE: Record<string, Compare> = { lt: 'lt', lte: 'lte', eq: 'eq', gt: 'gt', gte: 'gte' }
const WIDGETS: Record<string, WidgetType> = {
  value: 'value', note: 'note', barchart: 'bar', linechart: 'line', 'min-max': 'minmax', map: 'map', todos: 'todos', focus: 'focus', positivity: 'positivity', 'last-used': 'last', text: 'text', plugin: 'plugin',
}
const RANGES = new Set<string>(['today', 'yesterday', 'last-7', 'last-30', 'last-90', 'last-365', 'this-week', 'last-week', 'this-month', 'last-month', 'this-year'])
const FOCUS = new Set<string>(['mind', 'body', 'spirit'])

/** A picture that is in the file itself. One that is only an address is never fetched. */
export const pictureOf = (x: unknown) => (/^data:image\/(png|jpe?g|webp|gif);base64,[\w+/=]+$/.test(text(x)) ? text(x) : undefined)
export const focusOf = (x: unknown) => (Array.isArray(x) ? x : [x]).map(text).filter((f) => FOCUS.has(f)) as Focus[]

/** The rules of a tracker, or its one score for everything. */
export function scoresOf(score: unknown, rules: unknown): Score[] {
  const list = listOf(rules).flatMap((r): Score[] => {
    const [s, than, is] = [num(r.sc), num(r.v), COMPARE[text(r.is)]]
    const when = ({ value: 'value', hour: 'hour', month: 'day' } as const)[text(r.if)]
    return s === undefined || than === undefined || !is || !when ? [] : [{ score: s, if: when, is, than }]
  })
  const always = Math.trunc(num(score) ?? 0)
  return list.length || !always ? list : [{ score: always }]
}

/** `#mood`, `@mum` or `+ill`, however it was stored. */
function nameIn(x: unknown, tag?: unknown): string | undefined {
  if (!isRecord(x)) return text(tag) ? (/^[#@+]/.test(text(tag)) ? text(tag) : `#${text(tag)}`) : undefined
  const name = text(x.id) || text(x.tag)
  if (!name) return
  const sign = text(x.prefix) || { tracker: '#', person: '@', context: '+' }[text(x.type)] || ''
  return /^[#@+]/.test(name) ? name : `${sign || '#'}${name}`
}

export function readExtras(data: Record<string, unknown>): Extras {
  const goals = listOf(data.goals).flatMap((g): Extras['goals'] => {
    const [of, is, target] = [nameIn(undefined, g.tag) ?? nameIn(g.trackable), COMPARE[text(g.comparison)], num(g.target)]
    const per = text(g.duration)
    return of && is && target !== undefined ? [{ id: text(g.id) || of, of, is, target, per: per === 'week' || per === 'month' ? per : 'day' }] : []
  })
  const dashboards = listOf(data.dashboards).map((d, i) => ({
    id: text(d.id) || String(i), name: text(d.label).trim() || 'Dashboard',
    widgets: listOf(d.widgets).flatMap((w, k): NomieWidget[] => {
      const type = WIDGETS[text(w.type)]
      const range = isRecord(w.timeRange) ? text(w.timeRange.id) : text(w.timeRange)
      return !type ? [] : [{
        id: text(w.id) || String(k), type, of: nameIn(w.token) ?? nameIn(w.element), ...(RANGES.has(range) ? { range: range as Range } : {}), wide: w.size === 'lg', text: text(w.description).trim(),
        at: num(w.compareValue), above: text(w.compareOverColor), below: text(w.compareUnderColor), usual: w.includeAvg === true,
      }]
    }),
  }))
  const searches = (Array.isArray(data.searches) ? data.searches : []).map((s) => (isRecord(s) ? text(s.term) || text(s.text) : text(s)).trim()).filter(Boolean)
  const prompts = listOf(data['writing-prompts']).flatMap((p): Prompt[] => {
    const [words, at] = [text(p.text).trim(), text(p.time)]
    return words ? [{ text: words, ...(['morning', 'afternoon', 'evening', 'night'].includes(at) ? { at: at as Prompt['at'] } : {}) }] : []
  })
  return { goals, dashboards, searches: [...new Set(searches)], prompts, templates: listOf(data.templates), streaks: listOf(data.awards).some((a) => /streak/.test(text(a.id))) }
}
