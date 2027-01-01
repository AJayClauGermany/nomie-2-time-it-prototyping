import { fromBase64, text, toBase64, unzip, utf8, zip } from './crypto'
import { namesIn, parse } from './formula'
import { templateFrom } from './migrate'
import { count, either, flag, like, list, named, one, shape, words } from './shape'
import type { Aim, Board, Dashboard, Give, Goal, Group, Score, Stop, Template, Tile, Tracker, Widget, Zen } from './types'
import type { Same, Size } from './units'

/** How something is tracked, for others or for another day. What was logged is never in it. */
type Def = Omit<Tracker, 'id'>
export type Shared = Omit<Template, 'id'>

const tag = like(/^[\p{L}\p{N}_]+(\.[\p{L}\p{N}_]+)*$/u)
const of = like(/^[@+]?[\p{L}\p{N}_]+(\.[\p{L}\p{N}_]+)*$/u)
const colour = one('blue', 'orange', 'aqua', 'yellow', 'magenta', 'green', 'violet', 'red')
const compare = one('lt', 'lte', 'eq', 'gte', 'gt')
const word = words(80)
const tags = list(tag, 60)

const tracker = shape<Def>({
  tag, label: word, emoji: words(16), colour, type: one('timer', 'tick', 'value', 'range', 'choice', 'yesno', 'text', 'form'),
  math: one('sum', 'mean', 'last', 'max', 'min', 'rise'), unit: words(20), min: count, max: count, step: count, minLabel: word, maxLabel: word, picks: list(word), many: flag, input: words(20),
  items: tags, ask: shape<NonNullable<Tracker['ask']>>({ start: tags, lap: tags, end: tags }),
  aim: shape<Aim>({ ms: (x) => { const l = list(count, 20)(x)?.filter((n) => n > 0); return l?.length ? l : undefined }, then: one('on', 'stop', 'next'), next: tag, up: flag, long: shape<NonNullable<Aim['long']>>({ every: count, ms: count }, ['every', 'ms']) }, ['ms', 'then']),
  lane: word, formula: words(300), good: one('up', 'down'), words: list(word), stops: list(shape<Stop>({ at: count, pct: flag, label: word }, ['at', 'label'])),
  sizes: list(shape<Size>({ name: word, n: count, unit: words(20) }, ['name', 'n', 'unit'])), density: count, parts: tags, apart: flag, gives: list(shape<Give>({ tag, formula: words(300), from: count, until: count }, ['tag', 'formula'])),
  same: list(shape<Same>({ n: count, unit: words(20), tag }, ['n'])), lasts: count,
  zen: shape<Zen>({ show: list(one('name', 'laps', 'length', 'clock', 'stop', 'lap', 'pause')), tap: one('lap', 'pause'), look: one('dark', 'colour'), open: flag }, ['show']),
  preset: either<number, string>(count, word), tap: flag, adds: words(500), skipZeros: flag, picture: like(/^data:image\/(png|jpe?g|webp|gif);base64,[\w+/=]{1,200000}$/),
  scores: list(shape<Score>({ score: count, if: one('value', 'hour', 'day'), is: compare, than: count }, ['score'])), focus: list(one('mind', 'body', 'spirit')),
  // What was so until some moment says something about the past of one person, and nothing to others.
  formulaWas: () => undefined, was: () => undefined, sameWas: () => undefined,
}, ['tag', 'label', 'type'])
const board = shape<Omit<Board, 'id' | 'order'>>({
  name: word, tiles: list(shape<Tile>({ tag: of, size: one(1, 2), group: word }, ['tag', 'size'])), groups: named(shape<Group>({ small: flag, closed: flag })), all: one('trackers', 'people', 'contexts'),
  hours: shape<NonNullable<Board['hours']>>({ from: count, until: count, days: list(count, 7), open: flag }, ['from', 'until']),
}, ['name', 'tiles'])
const goal = shape<Omit<Goal, 'id' | 'order'>>({ of, what: one('total', 'times', 'start', 'end'), is: compare, target: count, per: one('day', 'week', 'month'), name: word }, ['of', 'what', 'is', 'target', 'per'])
const range = one('today', 'yesterday', 'last-7', 'last-30', 'last-90', 'last-365', 'this-week', 'last-week', 'this-month', 'last-month', 'this-year')
const dashboard = shape<Omit<Dashboard, 'id' | 'order'>>({
  name: word,
  widgets: list(shape<Widget>({
    id: words(60), type: one('value', 'note', 'bar', 'line', 'minmax', 'map', 'todos', 'focus', 'positivity', 'last', 'text', 'plugin', 'goals', 'day'), of, range, wide: flag, text: words(2000), usual: flag, plugin: words(60),
    line: shape<NonNullable<Widget['line']>>({ at: count, above: colour, below: colour }, ['at']),
  }, ['id', 'type'])),
}, ['name', 'widgets'])
const whole = shape<Shared>({ name: word, about: words(500), author: word, trackers: list(tracker, 500), boards: list(board, 50), dashboards: list(dashboard, 50), goals: list(goal, 200) }, ['name'])

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
/** One of ours, one of Nomie, or nothing. */
export function readShared(x: unknown): Shared | undefined {
  if (!isRecord(x)) return
  const t = whole(isRecord(x.template) ? x.template : isRecord(x.trackables) || Array.isArray(x.trackables) ? templateFrom(x) : undefined)
  if (!t) return
  const full: Shared = { ...t, trackers: (t.trackers ?? []).map((d) => ({ ...d, emoji: d.emoji || '•', colour: d.colour ?? 'blue' })), boards: t.boards ?? [], dashboards: t.dashboards ?? [], goals: t.goals ?? [] }
  return full.trackers.length || full.boards.length || full.dashboards.length || full.goals.length ? full : undefined
}
export const VERSION = 1
export const writeShared = (t: Shared) => JSON.stringify({ timeit: VERSION, template: whole(t) })

/** Everything that one names, so that it works for someone who has none of it. */
export function namesOf(t: Partial<Def>): string[] {
  const formula = t.formula ? parse(t.formula) : null
  return [
    ...(t.parts ?? []), ...(t.items ?? []), ...(t.ask?.start ?? []), ...(t.ask?.lap ?? []), ...(t.ask?.end ?? []), ...(t.aim?.next ? [t.aim.next] : []),
    ...(t.gives ?? []).map((g) => g.tag), ...(t.same ?? []).flatMap((s) => (s.tag ? [s.tag] : [])), ...(formula === null ? [] : namesIn(formula)),
    ...(t.picks ?? []).flatMap((p) => /^#([\p{L}\p{N}_.]+)/u.exec(p)?.[1] ?? []),
  ]
}
/** With everything they need, in this order. */
export function closure(wanted: string[], find: (tag: string) => Def | undefined): Def[] {
  const out = new Map<string, Def>()
  const queue = [...wanted]
  for (let tag = queue.shift(); tag !== undefined; tag = queue.shift()) {
    const t = find(tag)
    if (out.has(tag) || !t) continue
    const { id: _, ...def } = t as Tracker
    out.set(tag, def)
    queue.push(...namesOf(t))
  }
  return [...out.values()]
}

/** What a link can carry. Longer ones get cut off on their way by some apps. */
export const LONGEST = 8000
/** The whole of it, packed into the part of a link that browsers never send anywhere. */
export async function toLink(t: Shared, base: string): Promise<string | undefined> {
  const bare = { ...t, trackers: t.trackers.map(({ picture: _, ...d }) => d) }
  const data = toBase64(await zip(utf8(writeShared(bare)))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  const link = `${base}#/add/${data}`
  return link.length > LONGEST ? undefined : link
}
export async function fromLink(data: string): Promise<Shared | undefined> {
  try {
    return data.length > LONGEST * 2 ? undefined : readShared(JSON.parse(text(await unzip(fromBase64(data.replaceAll('-', '+').replaceAll('_', '/'))))))
  } catch {
    return
  }
}
