import type { Colour, Compare, Dashboard, Goal, Note, Prompt, Score, Span, Template, Tracker, TrackerType, Widget } from './types'
import { boardsOf, hash, nomieTokens, pretty, type Backup, type Definition, type Log, type NomieToken } from './nomie'
import type { Index } from './index'
import { scoreBy } from './positivity'
import { median } from './stats'
import { readValue, token, tokens, toTag, type Value } from './text'
import { DAY, hms, HOUR, MIN } from './time'

/**
 * Turns what people kept in Nomie into what Time It has for it. Nomie has no stretches of time and hardly any forms,
 * so people found their own ways: a number that means minutes, one tag for getting up and one for going to bed, ten
 * trackers tapped one after the other every evening. `study` looks for those and proposes something for each. The
 * person has the last word, and `migrate` does what the plan says.
 *
 * Every value is counted twice, the way Nomie counts it and the way Time It does. Where the two differ, there is a
 * reason that can be read. A difference without one is a mistake in here.
 */
export type Unit = 's' | 'm' | 'h'
const UNIT: Record<Unit, number> = { s: 1000, m: MIN, h: HOUR }

export type Role =
  | { as: 'keep' }
  /** Its values say how long something took. `ended`: they were logged when it was over, not some time later. */
  | { as: 'time'; unit: Unit; ended: boolean }
  /** Logged when it began, and it went on until the next one of these. */
  | { as: 'next' }

/** One tag says that something began, another that it ended. */
export interface Pair {
  on: boolean
  tag: string
  label: string
  start: string
  stop: string
  /** The value is the time of day it happened. */
  clock: boolean
  /** Beginnings with an end, and those of either kind without the other. */
  found: number
  alone: number
}
export interface Card {
  on: boolean
  tag: string
  label: string
  items: string[]
  times: number
  /** A combination someone made in Nomie, or something they did by hand. */
  made: boolean
  /** Leave out scales at 1, which is what Nomie writes for one that nobody touched. */
  skipOnes: boolean
}
export interface Plan {
  roles: Record<string, Role>
  pairs: Pair[]
  cards: Card[]
  /** The tag that is their night's sleep, by its name in Nomie. */
  sleep: string
  /** Lengths without seconds were estimates, as some people write them. */
  rough?: boolean
}

/** What is known about one tag in Nomie. */
export interface Seen {
  tag: string
  label: string
  emoji: string
  type: string
  uom: string
  n: number
  first: number
  last: number
  /** Logs without any other tracker in them. */
  alone: number
  /** Lengths that no person would type, such as 27,913 seconds. Those were measured. */
  measured: number
  /** Written without a value. */
  bare: number
  units: Record<Unit | 'clock' | 'between', number>
  typical: number
  /** How often it is exactly 1 in a survey, and how often it is in one at all. */
  ones: number
  asked: number
  /** Why this role was proposed, for people. */
  why: string
  sure: boolean
}
export interface Study {
  backup: Backup
  read: NomieToken[][]
  seen: Map<string, Seen>
  plan: Plan
}

/** Where the person was, not where this device is now. */
const midnight = (ms: number, off: number) => Math.floor((ms + off * MIN) / DAY) * DAY - off * MIN

const TIME_UOM: Record<string, Unit> = { sec: 's', min: 'm', hour: 'h' }
const START = new Set(['start', 'started', 'begin', 'began', 'in', 'on', 'arrive', 'arrived', 'enter'])
const STOP = new Set(['stop', 'stopped', 'end', 'ended', 'finish', 'finished', 'done', 'out', 'off', 'leave', 'left', 'exit'])
const BED = /^((went_|go_|going_)?to_(bed|sleep)|(in_)?bed(time)?|goodnight|good_night|asleep|fell_asleep|lights_out|sleep_(start|begin))$/
const UP = /^(wake|waking|woke|wake_?up|woke_?up|awake|up|(got|get|getting)_up|good_?morning|out_of_bed|wake_?up_time|sleep_(end|stop))$/
const clockLike = (t: NomieToken) => {
  const v = readValue(t.raw, true)
  return v.kind === 'length' && v.ms < DAY && t.raw!.includes(':') ? v.ms : undefined
}
/** `work_start` and `start_work` both begin `work`. */
function side(name: string): { stem: string; start: boolean } | undefined {
  if (name.includes('|')) return { stem: name.split('|')[0], start: name.endsWith('|start') }
  const parts = name.split(/[_-]/)
  if (parts.length < 2) {
    const m = /^(.{3,}?)(start|begin|stop|end|finish)$/.exec(name) ?? /^(start|begin|stop|end|finish)(.{3,})$/.exec(name)?.toSpliced(1, 2, name.replace(/^(start|begin|stop|end|finish)/, ''), /^(start|begin|stop|end|finish)/.exec(name)![0])
    return m ? { stem: m[1], start: /start|begin/.test(m[2]) } : undefined
  }
  for (const [word, rest] of [[parts.at(-1)!, parts.slice(0, -1)], [parts[0], parts.slice(1)]] as const) {
    if (START.has(word)) return { stem: rest.join('_'), start: true }
    if (STOP.has(word)) return { stem: rest.join('_'), start: false }
  }
}

interface Event {
  log: number
  /** Position in the log's tokens. */
  token: number
  at: number
}
/** `#work start` and `#work +stop` count as tags of their own. */
function eventsOf(logs: Log[], read: NomieToken[][]): Map<string, Event[]> {
  const out = new Map<string, Event[]>()
  read.forEach((list, log) => list.forEach((t, k) => {
    if (t.type !== '#') return
    const e = { log, token: k, at: logs[log].at }
    const word = t.raw === undefined && list[k + 1] && list[k + 1].type !== '#' && list[k + 1].type !== '@' ? list[k + 1].name.toLowerCase() : ''
    const key = START.has(word) && word !== 'in' && word !== 'on' ? `${t.name}|start` : STOP.has(word) && word !== 'out' && word !== 'off' ? `${t.name}|stop` : t.name
    const have = out.get(key)
    if (have) have.push(e)
    else out.set(key, [e])
  }))
  return out
}

/** Puts beginnings and ends together. Of two beginnings in a row, the first one was forgotten. */
function match(pair: Pick<Pair, 'start' | 'stop' | 'clock'>, events: Map<string, Event[]>, logs: Log[], read: NomieToken[][]): { from: Event; to: Event }[] {
  const real = (list: Event[]) => list.map((e) => {
    const day = pair.clock ? clockLike(read[e.log][e.token]) : undefined
    if (day === undefined) return e
    const { at, off } = logs[e.log]
    const t = midnight(at, off) + day
    return { ...e, at: t > at + 5 * MIN ? t - DAY : t }
  })
  const all = [...real(events.get(pair.start) ?? []).map((e) => ({ e, start: true })), ...real(events.get(pair.stop) ?? []).map((e) => ({ e, start: false }))]
    // In one log, something ends before the next begins, unless both are times of day.
    .sort((a, b) => a.e.at - b.e.at || Number(a.start) - Number(b.start))
  const out: { from: Event; to: Event }[] = []
  let open: Event | undefined
  for (const { e, start } of all) {
    if (start) open = e
    else if (open && e.at > open.at && e.at - open.at < 20 * HOUR) {
      out.push({ from: open, to: e })
      open = undefined
    } else open = undefined
  }
  return out
}

export function study(backup: Backup): Study {
  const read = backup.logs.map((l) => nomieTokens(l.text))
  const seen = new Map<string, Seen>()
  const values = new Map<string, number[]>()
  const combos = new Set([...backup.trackers.values()].filter((t) => t.type === 'note').map((t) => t.tag))
  const of = (tag: string): Seen => {
    let s = seen.get(tag)
    if (!s) {
      const d = backup.trackers.get(tag)
      seen.set(tag, (s = {
        tag, label: d?.label ?? pretty(tag), emoji: d?.emoji ?? '•', type: d?.type ?? '', uom: d?.uom ?? '', n: 0, first: Infinity, last: 0, alone: 0, measured: 0, bare: 0,
        units: { s: 0, m: 0, h: 0, clock: 0, between: 0 }, typical: NaN, ones: 0, asked: 0, why: '', sure: true,
      }))
      values.set(tag, [])
    }
    return s
  }
  for (const tag of backup.trackers.keys()) of(tag)
  read.forEach((list, i) => {
    const { at } = backup.logs[i]
    const mine = list.filter((t) => t.type === '#')
    const asked = mine.some((t) => combos.has(t.name))
    for (const t of mine) {
      const s = of(t.name)
      s.n++
      s.first = Math.min(s.first, at)
      s.last = Math.max(s.last, at)
      if (new Set(mine.map((x) => x.name)).size === 1) s.alone++
      if (asked) {
        s.asked++
        if (t.value === 1) s.ones++
      }
      if (t.raw === undefined) {
        s.bare++
        continue
      }
      // A 1 in a survey is mostly Nomie's, and would make every night look short.
      if (Number.isFinite(t.value) && !(asked && t.value === 1)) values.get(t.name)!.push(t.value)
      const v = readValue(t.raw, true)
      if (v.kind === 'between') s.units.between++
      else if (v.kind === 'length') s.units[t.raw.includes(':') ? 'clock' : /h/i.test(t.raw) ? 'h' : /m/i.test(t.raw) ? 'm' : 's']++
      if ((v.kind === 'length' ? v.ms / 1000 : v.kind === 'number' && s.type === 'timer' ? v.n : 0) % 60) s.measured++
    }
  })
  const roles: Record<string, Role> = {}
  for (const s of seen.values()) {
    s.typical = median(values.get(s.tag)!)
    roles[s.tag] = guess(s)
  }

  const events = eventsOf(backup.logs, read)
  const pairs = findPairs(events, backup, read, seen)
  for (const p of pairs) if (p.on) for (const tag of [p.start, p.stop]) if (!tag.includes('|')) roles[tag] = { as: 'keep' }
  const cards = findCards(backup, read, seen)
  return { backup, read, seen, plan: { roles, pairs, cards, sleep: findSleep(seen, roles, pairs) } }
}

function guess(s: Seen): Role {
  const valued = s.n - s.bare
  const timed = s.units.h + s.units.clock + s.units.between + s.units.s
  const time = (unit: Unit, why: string, sure = true): Role => {
    s.why = why
    s.sure = sure
    // On its own, a length is mostly logged when it is over. In a survey, it is about something earlier.
    return { as: 'time', unit, ended: (valued > 0 && s.measured >= valued / 2) || s.alone >= s.n * 0.7 }
  }
  if (s.type === 'timer') return time('s', 'A timer in Nomie')
  if (TIME_UOM[s.uom]) return time(TIME_UOM[s.uom], `Counted in ${{ s: 'seconds', m: 'minutes', h: 'hours' }[TIME_UOM[s.uom]]} in Nomie`)
  if (s.uom || s.type === 'range' || s.type === 'picker' || s.type === 'note' || valued < 1) return { as: 'keep' }
  if (timed >= valued / 2) return time('s', s.units.between ? 'Most have a beginning and an end' : 'Most are written as a length of time')
  if (timed + s.units.m >= valued / 2) return time('m', 'Most are written like 35m. If those are metres, choose “Keep as it is”', false)
  const m = /(^|_)(min|mins|minutes?|minuten?)($|_)/.test(s.tag)
  const h = /(^|_)(hrs?|hours?|std|stunden?)($|_)/.test(s.tag)
  if (m || h) return time(m ? 'm' : 'h', 'Its name says so', false)
  if (/sle(ep|pt)|schlaf/.test(s.tag) && s.typical >= 2 && s.typical <= 14 && valued >= s.n / 2) return time('h', `Mostly around ${Math.round(s.typical * 10) / 10}, which looks like hours of sleep`, false)
  // The CSV does not say what a tracker was.
  if (/sle(ep|pt)|schlaf/.test(s.tag) && !s.type && s.typical >= 1800 && s.typical <= 57_600) return time('s', `Mostly around ${Math.round(s.typical)}, which looks like seconds of sleep`, false)
  if (/duration|dauer|time_spent/.test(s.tag)) return time('m', 'Its name says so', false)
  return { as: 'keep' }
}

function findPairs(events: Map<string, Event[]>, backup: Backup, read: NomieToken[][], seen: Map<string, Seen>): Pair[] {
  const sides = new Map<string, { start: string[]; stop: string[] }>()
  const add = (stem: string, start: boolean, key: string) => {
    const s = sides.get(stem) ?? { start: [], stop: [] }
    s[start ? 'start' : 'stop'].push(key)
    sides.set(stem, s)
  }
  for (const key of events.keys()) {
    const s = BED.test(key) ? { stem: 'sleep', start: true } : UP.test(key) ? { stem: 'sleep', start: false } : side(key)
    if (s?.stem) add(s.stem, s.start, key)
  }
  const most = (keys: string[]) => keys.toSorted((a, b) => events.get(b)!.length - events.get(a)!.length)[0]
  const out: Pair[] = []
  for (const [stem, s] of sides) {
    if (!s.start.length || !s.stop.length) continue
    const [start, stop] = [most(s.start), most(s.stop)]
    const list = [...events.get(start)!, ...events.get(stop)!].map((e) => read[e.log][e.token])
    const clock = list.filter((t) => clockLike(t) !== undefined).length > list.length / 2
    // A number besides the moment would be lost.
    if (!clock && list.filter((t) => t.raw !== undefined && t.value !== 1).length > list.length / 10) continue
    const found = match({ start, stop, clock }, events, backup.logs, read).length
    const alone = list.length - 2 * found
    if (!found) continue
    // Someone who also has a timer for it would get everything twice.
    const timed = (seen.get(stem)?.n ?? 0) > found && !start.includes('|') && guess({ ...seen.get(stem)! }).as === 'time'
    const known = [backup.trackers.get(stem), seen.get(stem)].find((x) => x)
    out.push({ on: found >= 3 && found * 2 >= list.length * 0.6 && !timed, tag: stem, label: known?.label ?? pretty(stem), start, stop, clock, found, alone })
  }
  return out.sort((a, b) => b.found - a.found)
}

/** Things that are nearly always logged together, whether in one note or tapped one after the other. */
function findCards(backup: Backup, read: NomieToken[][], seen: Map<string, Seen>): Card[] {
  const out: Card[] = []
  for (const d of backup.trackers.values()) {
    if (d.type !== 'note') continue
    const items = [...new Set(nomieTokens(d.note).filter((t) => t.type === '#' && t.name !== d.tag && backup.trackers.get(t.name)?.type !== 'note').map((t) => t.name))]
    if (items.length) out.push({ on: true, tag: d.tag, label: d.label, items, times: seen.get(d.tag)?.n ?? 0, made: true, skipOnes: false })
  }
  const sittings: Set<string>[] = []
  let last = -Infinity
  read.forEach((list, i) => {
    const { at } = backup.logs[i]
    if (at - last > 3 * MIN) sittings.push(new Set())
    last = at
    for (const t of list) if (t.type === '#' && backup.trackers.get(t.name)?.type !== 'note') sittings.at(-1)!.add(t.name)
  })
  const n = new Map<string, number>()
  const both = new Map<string, number>()
  for (const s of sittings) {
    const tags = [...s].sort()
    for (const t of tags) n.set(t, (n.get(t) ?? 0) + 1)
    if (tags.length < 3 || tags.length > 40) continue
    tags.forEach((a, i) => tags.slice(i + 1).forEach((b) => both.set(`${a} ${b}`, (both.get(`${a} ${b}`) ?? 0) + 1)))
  }
  const near = new Map<string, Set<string>>()
  for (const [key, k] of both) {
    const [a, b] = key.split(' ')
    if (k < 8 || k < 0.6 * Math.max(n.get(a)!, n.get(b)!)) continue
    // Added by Nomie, not by a person.
    if ([[a, b], [b, a]].some(([x, y]) => nomieTokens(backup.trackers.get(x)?.include ?? '').some((t) => t.name === y))) continue
    for (const [x, y] of [[a, b], [b, a]]) near.set(x, (near.get(x) ?? new Set()).add(y))
  }
  const done = new Set<string>()
  for (const tag of near.keys()) {
    if (done.has(tag)) continue
    const group = [tag]
    for (const t of group) {
      done.add(t)
      for (const x of near.get(t)!) if (!group.includes(x)) group.push(x)
    }
    if (group.length < 3) continue
    if (out.some((c) => c.made && group.filter((t) => c.items.includes(t)).length >= group.length * 0.6)) continue
    // In the order they are usually given.
    const place = (t: string) => median(read.flatMap((l) => l.findIndex((x) => x.name === t && x.type === '#')).filter((i) => i >= 0))
    const items = group.map((t) => [t, place(t)] as const).sort((a, b) => a[1] - b[1]).map(([t]) => t)
    const times = sittings.filter((s) => items.filter((t) => s.has(t)).length >= items.length * 0.6).length
    const k = out.filter((c) => !c.made).length
    out.push({ on: true, tag: `checkin${k ? `_${k + 1}` : ''}`, label: k ? `Check-in ${k + 1}` : 'Check-in', items, times, made: false, skipOnes: false })
  }
  return out
}

function findSleep(seen: Map<string, Seen>, roles: Record<string, Role>, pairs: Pair[]): string {
  if (pairs.some((p) => p.on && p.tag === 'sleep')) return ''
  if (roles.sleep?.as === 'time' && seen.get('sleep')!.n) return 'sleep'
  const like = [...seen.values()].filter((s) => roles[s.tag].as === 'time' && /sle(ep|pt)|schlaf|^nights?$/.test(s.tag) && !/nap|deep|rem|light/.test(s.tag) && s.n)
  return like.sort((a, b) => b.n - a.n)[0]?.tag ?? (roles.sleep?.as === 'time' ? 'sleep' : '')
}

/** Why Nomie's count and ours differ. */
export type Reason =
  /** Asked in a survey but not answered. */
  | 'untouched'
  /** A timer's name without a length. */
  | 'bare'
  /** A beginning or an end that became part of a stretch. */
  | 'joined'
  /** The stretch itself. */
  | 'made'
  /** Several words chosen at once. */
  | 'picks'
  /** Nomie does not see tags in brackets or behind a quotation mark. */
  | 'extra'
  /** Nomie read another number than what is written there. */
  | 'read'
export interface Tally {
  tag: string
  /** Counts, and for things that are measured in time, milliseconds. */
  nomie: { n: number; sum: number }
  here: { n: number; sum: number }
  /** How often, and by how much it changes the count. */
  why: Partial<Record<Reason, { n: number; count: number; example?: string }>>
  time: boolean
}
export interface Result {
  notes: Note[]
  spans: Span[]
  trackers: Omit<Tracker, 'id'>[]
  /** The tabs. The first goes with the one that is here already. */
  boards: { id: string; name: string; tiles: string[] }[]
  goals: Goal[]
  dashboards: Dashboard[]
  templates: Template[]
  searches: string[]
  prompts: Prompt[]
  /** What they used, which is off for everybody else. */
  uses: { goals: boolean; dashboards: boolean; streaks: boolean }
  /** What Nomie knew about people, places and contexts. */
  nouns: Backup['nouns']
  contexts: Backup['contexts']
  tallies: Tally[]
  /** Tags that have another name now. */
  renamed: [string, string][]
  /** Times that stayed in their notes, because only their length is known. */
  lengths: number
  /** For the position of a log in the backup: the times it has a part in. */
  became: Map<number, Set<string>>
}

const TYPES: Record<string, TrackerType> = { tick: 'tick', value: 'value', range: 'range', picker: 'choice', timer: 'timer', note: 'form' }
const SYMBOL: Record<string, string> = { dollars: '$', euro: '€', cpound: '£', yen: '¥', percent: '%', celsius: '°C', fahrenheit: '°F', gram: 'g', liter: 'l', milliliter: 'ml', meter: 'm', mile: 'mi', pound: 'lb', degrees: '°', foot: 'ft', inch: 'in', calorie: 'cal', cup: 'cups', day: 'days' }
const pick = (p: string) => p.replace(/[()\n]/g, ' ').replace(/\s+/g, ' ').trim()
const words = (d?: Definition) => (d?.type === 'picker' ? d.picks.map((p) => p.trim().replace(/\s+/g, ' ')).filter(Boolean) : [])
/** Those that Nomie writes as plain words. A heading is none, and `#run` in a list is logged as a run. */
const picksOf = (d?: Definition) => words(d).filter((p) => !/^[#@+]|:$/.test(p))

/** Names for everything, since Time It is stricter: a tag begins with a letter and has no other signs in it. */
export function naming(s: Study, plan: Plan): (tag: string) => string {
  const known = new Map<string, string>()
  const used = new Set<string>()
  const clean = (tag: string) => {
    const [t, ...more] = tokens(`#${tag}`)
    return t?.name === tag && t.to === tag.length + 1 && !more.length ? tag : toTag(tag) || `t${hash(tag).slice(0, 6)}`
  }
  for (const tag of [...s.backup.trackers.keys(), ...s.seen.keys()]) {
    if (known.has(tag)) continue
    // `sleep` is more than a name here: it moves the days. A rating of it needs another one.
    const sleeps = plan.pairs.some((p) => p.on && p.tag === 'sleep')
    let name = tag === plan.sleep ? 'sleep' : tag === 'sleep' && !sleeps && plan.roles.sleep?.as === 'time' ? 'sleep_time' : tag === 'sleep' && plan.roles.sleep?.as !== 'time' ? (s.seen.get(tag)?.type === 'range' ? 'sleep_quality' : 'sleep_log') : clean(tag)
    if (used.has(name) && s.backup.trackers.has(tag)) for (let i = 2; used.has(name); i++) name = `${clean(tag)}_${i}`
    known.set(tag, name)
    used.add(name)
  }
  return (tag) => known.get(tag) ?? clean(tag)
}

/** A tag that only differs by signs Time It does not have, like `ran;`, goes with the real one. */
const twin = (s: Study, plan: Plan, name: (tag: string) => string, tag: string) => (name(tag) !== tag && tag !== plan.sleep && !s.backup.trackers.has(tag) && s.seen.has(name(tag)) ? name(tag) : undefined)

export function migrate(s: Study, plan: Plan): Result {
  const { backup, read } = s
  const { logs } = backup
  const name = naming(s, plan)
  const roleOf = (tag: string): Role => plan.roles[twin(s, plan, name, tag) ?? tag] ?? { as: 'keep' }
  const tallies = new Map<string, Tally>()
  const tally = (tag: string): Tally => {
    let t = tallies.get(tag)
    if (!t) tallies.set(tag, (t = { tag, nomie: { n: 0, sum: 0 }, here: { n: 0, sum: 0 }, why: {}, time: false }))
    return t
  }
  const because = (t: Tally, r: Reason, count: number, example?: string) => {
    const w = (t.why[r] ??= { n: 0, count: 0, example })
    w.n++
    w.count += count
  }
  const spans: Span[] = []
  const notes: Note[] = []
  const became = new Map<number, Set<string>>()
  const part = (log: number, span: Span) => void (became.get(log) ?? became.set(log, new Set()).get(log)!).add(span.id)
  let lengths = 0
  const stretch = (id: string, tag: string, from: number, to: number, off: number): Span => {
    const span: Span = { id, tag, start: Math.round(from), off, end: Math.round(to), endOff: off, by: 'nomie' }
    spans.push(span)
    const t = tally(tag)
    t.time = true
    t.here.n++
    t.here.sum += span.end! - span.start
    return span
  }

  // First what spans several logs: which tokens are used up by it, and where the rest of those logs belongs.
  const used = new Map<number, Map<number, { span: Span; mark: 'start' | 'end' }>>()
  const use = (e: Event, span: Span, mark: 'start' | 'end') => {
    used.set(e.log, (used.get(e.log) ?? new Map()).set(e.token, { span, mark }))
    part(e.log, span)
  }
  const events = eventsOf(logs, read)
  for (const p of plan.pairs) {
    if (!p.on) continue
    for (const { from, to } of match(p, events, logs, read)) {
      const span = stretch(`${logs[from.log].id}-${p.tag}-${from.token}`, p.tag, from.at, to.at, logs[from.log].off)
      span.endOff = logs[to.log].off
      because(tally(p.tag), 'made', 1)
      use(from, span, 'start')
      use(to, span, 'end')
    }
  }
  const nexts = Object.keys(plan.roles).filter((tag) => roleOf(tag).as === 'next').flatMap((tag) => (events.get(tag) ?? []).map((e) => ({ ...e, tag }))).sort((a, b) => a.at - b.at || a.token - b.token)
  nexts.forEach((e, i) => {
    const next = nexts.slice(i + 1, i + 9).find((x) => x.at > e.at)
    if (!next || next.at - e.at > 16 * HOUR) return
    use(e, stretch(`${logs[e.log].id}-${name(e.tag)}-${e.token}`, name(e.tag), e.at, next.at, logs[e.log].off), 'start')
    because(tally(name(e.tag)), 'made', 1)
  })

  const trackers = definitions(s, plan, name)
  const timers = new Set(trackers.filter((t) => t.type === 'timer').map((t) => t.tag))
  /** Things like cups, where a tag on its own meant one of them. One kilogram was never meant. */
  const counted = new Set(trackers.filter((t) => t.type === 'value' && t.math === 'sum' && !t.unit).map((t) => t.tag))
  const combos = new Map(plan.cards.filter((c) => c.made).map((c) => [c.tag, c]))
  const picks = new Map([...backup.trackers.values()].filter((d) => d.type === 'picker').map((d) => [d.tag, picksOf(d).sort((a, b) => b.length - a.length)]))
  const newest = new Map<string, number>()
  /** Nomie writes what the trackers say into its score as well. Only another one was chosen by someone. */
  const more = (log: Log, list: NomieToken[]): Partial<Note> => {
    const { score, pinned } = log
    const said = score && list.reduce((a, t) => a + ((t.type === '#' && scoreBy(backup.trackers.get(t.name)?.scores, { value: t.value, at: log.at, off: log.off })) || 0), 0)
    return { ...(pinned ? { pinned } : {}), ...(score && score !== said ? { score: Math.max(-2, Math.min(2, Math.round(score))) } : {}) }
  }

  logs.forEach((log, i) => {
    const list = read[i]
    if (!list.some((t) => t.type) && !log.text.includes('#')) return void notes.push({ id: log.id, at: log.at, off: log.off, text: log.text.trim(), by: 'nomie', ...(log.place ? { place: log.place } : {}), ...more(log, list) })
    const ours = new Map(tokens(log.text).map((t) => [t.from, t]))
    const combo = list.flatMap((t) => (t.type === '#' && combos.get(t.name)) || [])[0]
    const mine: { span: Span; mark: 'start' | 'end' }[] = []
    let out = ''
    let at = 0
    let cut = false
    const replace = (from: number, to: number, by: string) => {
      out += log.text.slice(at, from) + by
      at = to
      for (const k of ours.keys()) if (k >= from && k < to) ours.delete(k)
      if (!by) cut = true
    }
    list.forEach((t, k) => {
      if (!t.type || t.from < at) return
      const at0 = ours.get(t.from)
      ours.delete(t.from)
      // `#it's(4)` is four of `it` in Nomie, and here a mention with something behind it.
      const own = at0 && !(t.raw !== undefined && at0.raw === undefined && t.raw.trim()) ? at0 : undefined
      const tag = t.type === '#' ? name(t.name) : t.name
      const end = own && own.name === t.name ? own.to : t.raw === undefined ? t.from + log.text.slice(t.from, t.to).replace(/(['’]s)?[\s,.!?:;]*$/, '').length : t.from + log.text.slice(t.from, t.to).lastIndexOf(')') + 1 || t.to
      const raw = own && own.name === t.name ? own.raw : t.raw
      if (t.type !== '#') {
        const clean = tokens(t.type + t.name)[0]
        const good = clean?.name === t.name && clean.to === t.name.length + 1 ? t.name : toTag(t.name)
        const x = tally(t.type + (good || t.name))
        x.nomie.n++
        x.here.n++
        if (!good) because(x, 'read', -1, log.text.slice(t.from, t.to)), x.here.n--
        else if (own?.name !== good) replace(t.from, end, t.type + good + (raw ? `(${raw})` : ''))
        return
      }
      const x = tally(tag)
      const chosen = roleOf(t.name)
      // What is left of something that was put together, such as a beginning without an end, is about time all the same.
      const role: Role = chosen.as !== 'time' && timers.has(tag) ? { as: 'time', unit: 's', ended: false } : chosen
      const unit = role.as === 'time' ? UNIT[role.unit] : 1
      x.nomie.n++
      if (Number.isFinite(t.value)) x.nomie.sum += t.value * (role.as === 'time' && t.unit === 'timer' ? 1000 : unit)

      const gone = used.get(i)?.get(k)
      if (gone) {
        mine.push(gone)
        because(x, 'joined', -1)
        // `#work start`: the second word was only there to say so.
        const word = chosen.as !== 'next' && list[k + 1] && (START.has(list[k + 1].name.toLowerCase()) || STOP.has(list[k + 1].name.toLowerCase())) && !START.has(t.name) && plan.pairs.some((p) => p.on && p.start.startsWith(`${t.name}|`)) ? list[k + 1] : undefined
        return replace(t.from, word ? word.to : end, '')
      }
      const untouched = combo && t.name !== combo.tag && t.value === 1
      const v = readValue(raw, true)
      if (role.as === 'time') {
        x.time = true
        const ms = v.kind === 'length' ? v.ms : v.kind === 'number' && !v.unit ? v.n * unit : 0
        if (v.kind === 'between') {
          let to = midnight(log.at, log.off) + v.to * MIN
          if (to > log.at + 5 * MIN) to -= DAY
          const from = to - ((v.to - v.from + 1440) % 1440) * MIN
          because(x, 'read', 0, log.text.slice(t.from, end))
          mine.push({ span: stretch(`${log.id}-${tag}-${t.from}`, tag, from, to, log.off), mark: 'end' })
          return replace(t.from, end, '')
        }
        if (raw === undefined || ms <= 1000 || ms > 60 * DAY) {
          if (untouched || ms > 0) {
            because(x, 'untouched', -1)
            return replace(t.from, end, '')
          }
          because(x, 'bare', -1, log.text.slice(t.from, end))
          return tag === t.name && own && !own.raw ? undefined : replace(t.from, end, `#${tag}`)
        }
        if (Math.abs(ms - t.value * (t.unit === 'timer' ? 1000 : unit)) > 1) because(x, 'read', 0, log.text.slice(t.from, end))
        const from = log.at - ms
        // What was measured, ended just before it was saved. It cannot have begun before the last one was over.
        const exact = ((role.unit === 's' && ms % MIN !== 0) || role.ended) && from >= (newest.get(tag) ?? 0) - MIN && ms <= DAY
        if (exact) {
          newest.set(tag, log.at)
          const span = stretch(`${log.id}-${tag}-${t.from}`, tag, from, log.at, log.off)
          if (plan.rough && ms % MIN === 0) span.about = true
          mine.push({ span, mark: 'end' })
          return replace(t.from, end, '')
        }
        // Someone wrote down in the evening that they slept 7:45. That says how long, not when, so it stays in the note.
        lengths++
        x.here.n++
        x.here.sum += Math.round(ms / 1000) * 1000
        return replace(t.from, end, token(tag, (plan.rough && ms % MIN === 0 ? '~' : '') + hms(ms, true)))
      }

      const choices = role.as === 'keep' ? picks.get(t.name) : undefined
      if (choices) {
        const found: string[] = []
        let k2 = k + 1
        for (;;) {
          const rest: string[] = []
          for (let j = k2; j < list.length && !list[j].type && !log.text.slice(list[j - 1].to, list[j].from).includes('\n'); j++) rest.push(list[j].name)
          const line = rest.join(' ')
          const hit = choices.find((p) => line === p || line.startsWith(`${p} `))
          if (!hit) break
          found.push(hit)
          k2 += hit.split(' ').length
        }
        if (found.length) {
          x.here.n += found.length
          x.here.sum += found.length
          if (found.length > 1) because(x, 'picks', found.length - 1)
          if (t.value !== 1) because(x, 'read', 0, log.text.slice(t.from, end))
          return replace(t.from, list[k2 - 1].to, found.map((p) => token(tag, pick(p))).join(' '))
        }
      }
      if (untouched && (choices || (combo.skipOnes && s.seen.get(t.name)?.type === 'range'))) {
        because(x, 'untouched', -1)
        return replace(t.from, end, '')
      }

      // What is a number here after all, such as `1,5` and `3x8`, stays as it was written. So does a date.
      const now = readValue(raw)
      // Nomie counts a tag without a value as 1, and here it has no amount. Where things are counted up, the 1 is written down.
      const one = raw === undefined && !choices && counted.has(tag)
      const value = one ? 1 : now.kind === 'number' ? now.n : now.kind === 'word' && v.kind === 'number' ? now.word : now.kind === 'length' && v.kind === 'word' ? now.ms / 1000 : plain(v, t, raw)
      x.here.n++
      const counts = typeof value === 'number' && !choices
      x.here.sum += counts ? value : 1
      if (choices && t.value !== 1) because(x, 'read', 0, log.text.slice(t.from, end))
      if (!choices && value !== undefined && value !== t.value) because(x, 'read', 0, log.text.slice(t.from, end))
      // Left as it is wherever Time It reads the same from it.
      const same = own?.name === tag && !(one && value === 1) && (now.kind === 'none' || now.kind === 'word' ? value === undefined || value === (now.kind === 'word' ? now.word : undefined) : now.kind === 'number' && now.n === value)
      if (!same) replace(t.from, end, token(tag, value))
    })
    out += log.text.slice(at)
    for (const t of ours.values()) {
      const x = tally(t.type === 'tracker' ? t.name : (t.type === 'person' ? '@' : '+') + t.name)
      x.here.n++
      x.here.sum += t.value.kind === 'number' ? t.value.n : 1
      because(x, 'extra', 1, log.text.slice(t.from, t.to))
    }
    for (const m of mine) part(i, m.span)
    let text = out.replace(/[ \t]+\n/g, '\n').trim()
    if (cut) text = text.replace(/[ \t]{2,}/g, ' ').replace(/ +([.,!?])/g, '$1').replace(/^[\s.,;:!?)]+(?=\s|$)/, '').trim()
    if (!text && !log.place && !log.pinned) return
    const alone = mine.length === 1 && !combo ? mine[0] : undefined
    notes.push({ id: log.id, at: log.at, off: log.off, text, by: 'nomie', ...(log.place ? { place: log.place } : {}), ...more(log, list), ...(alone ? { span: alone.span.id, mark: alone.mark } : {}) })
  })

  const have = new Map(trackers.map((t) => [t.tag, t]))
  // Where the tracker for the beginning stood, there is now the one for all of it.
  const pairOf = new Map(plan.pairs.flatMap((p) => (p.on ? [[p.start, p.tag], [p.stop, p.tag]] : [])))
  const boards = backup.boards.map((b) => ({ ...b, tiles: [...new Set(b.tiles.map((t) => (/^[@+]/.test(t) ? t : (pairOf.get(t) ?? name(t)))))].filter((t) => /^[@+]/.test(t) || have.has(t)) }))
  const found = [...plan.pairs.filter((p) => p.on).map((p) => p.tag), ...plan.cards.filter((c) => c.on && !c.made).map((c) => c.tag)].filter((t) => have.has(t) && !boards.some((b) => b.tiles.includes(t)))
  if (found.length && !boards.length) boards.push({ id: 'main', name: 'Main', tiles: [] })
  boards[0]?.tiles.unshift(...found)
  return {
    notes, spans, trackers, nouns: backup.nouns, contexts: backup.contexts, boards, ...besides(s, plan, name, have), tallies: [...tallies.values()].sort((a, b) => b.nomie.n - a.nomie.n || b.here.n - a.here.n),
    renamed: [...s.seen.keys()].filter((t) => name(t) !== t).map((t) => [t, name(t)]), lengths, became,
  }
}

/** The value to write for something that is not time, or nothing if none was given. */
function plain(v: Value, t: NomieToken, raw?: string): number | string | undefined {
  if (raw === undefined || v.kind === 'none') return undefined
  if (v.kind === 'number') return v.n
  if (v.kind === 'length') return Number.isFinite(t.value) ? t.value : v.ms / 1000
  if (v.kind === 'between') return raw
  const comma = /^(\d+),(\d{1,2})$/.exec(raw.trim())
  return comma ? Number(`${comma[1]}.${comma[2]}`) : v.kind === 'word' ? v.word : raw
}

function definitions(s: Study, plan: Plan, name: (tag: string) => string): Omit<Tracker, 'id'>[] {
  const out = new Map<string, Omit<Tracker, 'id'>>()
  for (const d of s.backup.trackers.values()) {
    const tag = name(d.tag)
    const role = plan.roles[d.tag] ?? { as: 'keep' }
    const type: TrackerType = role.as !== 'keep' ? 'timer' : d.type === 'timer' ? 'value' : (TYPES[d.type] ?? 'tick')
    const t: Omit<Tracker, 'id'> = { tag, type, label: d.label, emoji: d.emoji, colour: nearestColour(d.color), math: d.mean ? 'mean' : 'sum' }
    if (role.as === 'next') t.lane = 'nomie'
    if (d.uom && role.as === 'keep') t.unit = SYMBOL[d.uom] ?? d.uom
    if (type === 'range') {
      Object.assign(t, { min: d.min ?? 1, max: d.max ?? 10, step: d.step || 1 })
      if (d.minLabel) t.minLabel = d.minLabel
      if (d.maxLabel) t.maxLabel = d.maxLabel
    }
    // Nomie lets people choose several words of a list at once.
    if (type === 'choice') Object.assign(t, { picks: words(d).map((p) => (/^#/.test(p) ? `#${name(p.slice(1).toLowerCase())}` : /:$/.test(p) ? p.replace(/[()\n]/g, ' ') : pick(p))), many: true })
    if (type === 'form') t.items = (plan.cards.find((c) => c.tag === d.tag)?.items ?? []).map(name)
    const k = timesOf(plan, d, type)
    if (d.preset !== undefined && type !== 'timer' && type !== 'tick') t.preset = d.preset
    if (d.tap) t.tap = true
    if (d.skipZeros) t.skipZeros = true
    if (d.picture) t.picture = d.picture
    if (d.focus.length) t.focus = d.focus
    if (d.scores.length) t.scores = d.scores.map((x): Score => (x.if === 'value' ? { ...x, than: x.than! * k } : x))
    if (d.include) {
      const own = d.include.includes('{value}') ? d.include : d.include.replace('*', '{value}')
      t.adds = nomieTokens(own).filter((x) => x.type === '#').reduceRight((a, x) => `${a.slice(0, x.from)}#${name(x.name)}${a.slice(x.from + 1 + x.name.length)}`, own)
    }
    if (type !== 'form' || plan.cards.some((c) => c.tag === d.tag && c.on)) out.set(tag, t)
  }
  // Tags that were only ever typed need no entry, unless they are more than a count.
  for (const [tag, role] of Object.entries(plan.roles)) {
    if (!out.has(name(tag)) && !twin(s, plan, name, tag) && s.seen.get(tag)!.n && (role.as !== 'keep' || name(tag) !== tag)) {
      out.set(name(tag), { tag: name(tag), type: role.as === 'keep' ? 'tick' : 'timer', label: pretty(tag), emoji: role.as === 'keep' ? '•' : '⏱️', colour: 'blue', math: 'sum', ...(role.as === 'next' ? { lane: 'nomie' } : {}) })
    }
  }
  for (const p of plan.pairs) if (p.on) out.set(p.tag, { colour: 'blue', ...out.get(p.tag), emoji: out.get(p.tag)?.emoji ?? (p.tag === 'sleep' ? '😴' : '⏱️'), tag: p.tag, label: p.label, type: 'timer', math: 'sum' })
  for (const c of plan.cards) if (c.on && !c.made) out.set(c.tag, { tag: c.tag, label: c.label, emoji: '📝', colour: 'aqua', type: 'form', math: 'sum', items: c.items.map(name) })
  return [...out.values()]
}

/** What a value of Nomie is multiplied with to become one here. A timer counts in seconds there. */
function timesOf(plan: Plan, d: Definition, type?: TrackerType): number {
  const role = plan.roles[d.tag]
  return type !== 'timer' ? 1 : role?.as === 'time' ? UNIT[role.unit] : 1000
}

/** Goals, dashboards and the rest, under the new names and in the new units. */
function besides(s: Study, plan: Plan, name: (tag: string) => string, have: Map<string, Omit<Tracker, 'id'>>): Pick<Result, 'goals' | 'dashboards' | 'templates' | 'searches' | 'prompts' | 'uses'> {
  const { extras, trackers } = s.backup
  const own = (of: string) => (of[0] === '#' ? name(of.slice(1).toLowerCase()) : of.toLowerCase())
  const k = (of: string) => {
    const d = of[0] === '#' ? trackers.get(of.slice(1).toLowerCase()) : undefined
    return d ? timesOf(plan, d, have.get(name(d.tag))?.type) : 1
  }
  const goals = extras.goals.map(({ id, of, is, target, per }, order): Goal => {
    const role = of[0] === '#' ? plan.roles[of.slice(1).toLowerCase()] : undefined
    // Of getting up, and of people, there are only so many. Of time, there is an amount.
    const times = of[0] !== '#' || (have.get(own(of))?.type === 'timer' && role?.as === 'next')
    return { id: `nomie-${id}`, of: own(of), what: times ? 'times' : 'total', is: is as Compare, target: times ? target : target * k(of), per, order }
  })
  const dashboards = extras.dashboards.map((d, order): Dashboard => ({
    id: `nomie-${d.id}`, name: d.name, order,
    widgets: d.widgets.filter((w) => w.type !== 'plugin').map((w): Widget => ({
      id: w.id, type: w.type, ...(w.of ? { of: own(w.of) } : {}), ...(w.range ? { range: w.range } : {}), ...(w.wide ? { wide: true } : {}), ...(w.text ? { text: w.text } : {}), ...(w.usual ? { usual: true } : {}),
      ...(w.at !== undefined && (w.above || w.below) ? { line: { at: w.at * k(w.of ?? ''), ...(w.above ? { above: nearestColour(w.above) } : {}), ...(w.below ? { below: nearestColour(w.below) } : {}) } } : {}),
    })),
  }))
  return {
    goals, dashboards, searches: extras.searches, prompts: extras.prompts,
    templates: extras.templates.flatMap((t, i) => { const x = templateFrom(t); return x ? [{ id: `nomie-${typeof t.id === 'string' ? t.id : i}`, ...x }] : [] }),
    uses: { goals: goals.length > 0, dashboards: dashboards.length > 0, streaks: extras.streaks },
  }
}

/** A template of Nomie: a small backup without logs. Nomie 5 keeps its trackers by name, Nomie 6 in a list. */
export function templateFrom(raw: Record<string, unknown>): Omit<Template, 'id'> | undefined {
  const backup = boardsOf(raw)
  if (!backup.trackers.size && !backup.boards.length && !backup.extras.goals.length && !backup.extras.dashboards.length) return
  const s = study(backup)
  for (const d of backup.trackers.values()) {
    const unit = ({ timer: 's', min: 'm', minute: 'm', hour: 'h', sec: 's', second: 's' } as const)[d.type === 'timer' ? 'timer' : d.uom]
    if (unit) s.plan.roles[d.tag] = { as: 'time', unit, ended: true }
  }
  const { trackers, boards, goals, dashboards } = migrate(s, s.plan)
  const str = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : undefined)
  const [about, author] = [str(raw.description), str(raw.author)]
  return {
    name: str(raw.name) ?? str(raw.label) ?? 'Template', ...(about ? { about } : {}), ...(author ? { author } : {}), trackers,
    boards: boards.map(({ name, tiles }) => ({ name, tiles: tiles.map((tag) => ({ tag, size: trackers.some((t) => t.tag === tag && t.type === 'timer') ? 2 : 1 })) })),
    goals: goals.map(({ id: _i, order: _o, ...g }) => g), dashboards: dashboards.map(({ id: _i, order: _o, ...d }) => d),
  }
}

const COLOURS: [Colour, number][] = [['red', 0], ['orange', 25], ['yellow', 45], ['green', 120], ['aqua', 170], ['blue', 212], ['violet', 255], ['magenta', 325]]
/** The nearest of our eight, since those are chosen to work in light and dark and for colour-blind people. */
export function nearestColour(hex: string): Colour {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) return 'blue'
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16) / 255)
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  if (d < 0.05) return 'blue'
  const h = ((max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360
  const far = (x: number) => Math.min(Math.abs(x - h), 360 - Math.abs(x - h))
  return COLOURS.toSorted((x, y) => far(x[1]) - far(y[1]))[0][0]
}

export interface Difference extends Tally {
  /** Found in the finished data, by the same code that all views use. */
  found: { n: number; sum: number }
  ok: boolean
}
/**
 * Counts everything again in the finished data. `ok` means that every value Nomie knows is there, or that there is a
 * reason why not.
 */
export function check(r: Result, ix: Index): Difference[] {
  return r.tallies.map((t) => {
    const list = t.tag[0] === '@' ? ix.people.get(t.tag.slice(1)) : t.tag[0] === '+' ? ix.contexts.get(t.tag.slice(1)) : ix.samples.get(t.tag)
    const found = { n: list?.length ?? 0, sum: (list ?? []).reduce((a, s) => a + s.value, 0) }
    const reasons = Object.values(t.why)
    const n = t.nomie.n + reasons.reduce((a, w) => a + w.count, 0)
    const people = /^[@+]/.test(t.tag)
    const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, t.here.n) * (t.time ? 1000 : 1e-6) + Math.abs(a) * 1e-9
    return { ...t, found, ok: n === t.here.n && found.n === t.here.n && (people || (near(found.sum, t.here.sum) && (reasons.length > 0 || near(t.nomie.sum, t.here.sum)))) }
  })
}
