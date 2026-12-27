import { dayName } from '../charts/charts'
import { COMMON, isOf, isOn, readWhen, rewrite, rhythmOf, type Episode, type When } from '../core/contexts'
import type { Token } from '../core/text'
import { addDays, clock as clockText, daysBetween, human, minuteOf } from '../core/time'
import { labelOf } from '../core/tree'
import type { Context } from '../core/types'
import { write } from './actions'
import { store } from './store.svelte'
import { say } from './toast.svelte'

/** The card behind a +, or what one would look like. */
export function contextOf(name: string): Context {
  const own = store.get('context', name)
  if (own) return own
  const known = COMMON.find((c) => c.name === name)
  return { id: name, name, label: known?.label ?? labelOf(name), ...(known ? { emoji: known.emoji } : {}) }
}
export const signOf = (c: Context) => c.emoji || '🗓️'
export const titleOf = (name: string) => `${signOf(contextOf(name))} ${contextOf(name).label}`
export function editContext(name: string, f: Partial<Omit<Context, 'id'>>) {
  const { id: _, ...now } = contextOf(name)
  store.put('context', name, store.get('context', name) ? f : { ...now, ...f })
}
/** All that were ever used, or have a card, the latest first. Then the common ones. */
export function contexts(common = true): { name: string; times: number }[] {
  const used = store.ix.contexts
  const names = [...new Set([...used.keys(), ...store.contexts.map((c) => c.name)])]
  const last = (n: string) => used.get(n)?.at(-1)?.at ?? 0
  return [...new Set([...names.sort((a, b) => last(b) - last(a)), ...(common ? COMMON.map((c) => c.name) : [])])].map((name) => ({ name, times: used.get(name)?.length ?? 0 }))
}

export const going = () => store.ix.episodes.filter((e) => isOn(e, store.ix.now))
export const goingOf = (name: string) => going().find((e) => isOf(e, name))
export const habit = (name: string) => rhythmOf(store.ix.during(name), goingOf(name) && store.today)

/** "day 3", "day 3 of 5", "until 17:00". */
export function where(e: Episode, day = store.today): string {
  const n = daysBetween(e.first, day) + 1
  if (e.last === undefined) return `day ${n}`
  if (e.first === e.last) return e.to !== undefined && e.to < store.ix.calendar.ends(e.last) ? `until ${clockText(minuteOf(e.to), store.settings.hour12)}` : 'today'
  return `day ${n} of ${daysBetween(e.first, e.last) + 1}`
}
export const daysText = (n: number) => (n === 1 ? '1 day' : `${n} days`)
const day = (d: string) => (d === store.today ? 'today' : d === addDays(store.today, 1) ? 'tomorrow' : d === addDays(store.today, -1) ? 'yesterday' : dayName(d))
export const rangeText = (first: string, last?: string) => (last === undefined ? `since ${day(first)}` : first === last ? day(first) : `${day(first)} to ${day(last)}`)

const minute = (m: number) => clockText(m, store.settings.hour12)
/** What stands in the brackets, short enough to read in a note. */
export function whenWords(raw: string | undefined): string {
  if (!raw) return ''
  const w = readWhen(raw, store.today)
  if (w.kind === 'end') return 'over'
  if (w.kind === 'not') return 'no'
  if (w.kind === 'length') return human(w.ms)
  if (w.kind !== 'days') return raw
  if (w.days) return daysText(w.days)
  const iso = raw.match(/\d{4}-\d{2}-\d{2}/g)
  if (iso) return iso.length > 1 ? `${dayName(iso[0])} to ${dayName(iso[1])}` : raw.replace(iso[0], dayName(iso[0]))
  return w.last === undefined && w.first === store.today ? 'starts' : raw
}
/** What it is taken for, to show while someone writes it. */
export function readingOf(t: Token): { text: string; ok: boolean } | undefined {
  const w: When = readWhen(t.raw, store.today)
  const { label } = contextOf(t.name)
  if (w.kind === 'day') return
  if (w.kind === 'end') return goingOf(t.name) ? { text: `${label} is over`, ok: true } : { text: `${label} is not going on, so there is nothing to end`, ok: false }
  if (w.kind === 'not') return { text: `Not ${label.toLowerCase()}`, ok: true }
  if (w.kind === 'word') return { text: `${label}: “${w.word}” says nothing about how long, so it is about today`, ok: true }
  if (w.kind === 'length') return { text: `${label} for the next ${human(w.ms)}`, ok: true }
  if (w.kind === 'hours') return { text: `${label} ${w.from === undefined ? 'until' : `from ${minute(w.from)} to`} ${minute(w.to)}`, ok: true }
  if (w.last === undefined) return { text: `${label} ${w.first === store.today ? 'from today' : `since ${day(w.first)}`}, until you say it is over`, ok: true }
  return { text: `${label}: ${rangeText(w.first, w.last)}, ${daysText(daysBetween(w.first, w.last) + 1)}`, ok: true }
}

/** What can be said about how long with one tap. */
export function lengths(name: string): { name: string; raw: string }[] {
  const on = goingOf(name)
  const usual = habit(name).length
  const some = [...new Set([...(usual && usual > 1 ? [usual] : []), 3, 7])].slice(0, 3).map((n) => ({ name: n === usual ? `${daysText(n)}, as usual` : daysText(n), raw: daysText(n) }))
  return on ? [{ name: 'It is over', raw: 'end' }, { name: 'Still going on', raw: '' }, { name: 'Until tomorrow', raw: 'until tomorrow' }] : [{ name: 'Today', raw: '' }, { name: 'Until I say it is over', raw: 'start' }, ...some]
}

/** Saves a context on its own, with a tap. */
export function note(name: string, raw: string) {
  const undo = store.step(() => write(raw ? `+${name}(${raw})` : `+${name}`, { quiet: true }))
  const { label } = contextOf(name)
  const w = readWhen(raw, store.today)
  if (w.kind === 'end') say(`${label} is over`, undo)
  else if (w.kind === 'days' && w.last === undefined && w.first === store.today) say(`${label} from now on`, undo)
  else say(`${label}: ${w.kind === 'days' ? rangeText(w.first, w.last) : 'today'}`, undo)
}
/** Other days, in the notes it was written in. Without any, it never was. */
export function setDays(e: Episode, days?: { first: string; last?: string }) {
  const undo = store.step(() => {
    for (const { note, text } of rewrite(e, days, (n) => store.ix.dayOf(n.at, n.off), store.ix.mentions)) {
      // A note that said nothing else has nothing left to say.
      if (!text && !note.media?.length && !note.mark && !note.place) store.remove('note', note.id)
      else store.put('note', note.id, { text })
    }
  })
  say(days ? `${contextOf(e.name).label}: ${rangeText(days.first, days.last)}` : 'Removed', undo)
}
