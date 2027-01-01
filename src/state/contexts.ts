import { low } from '../lang/lang'
import { dayName } from '../charts/charts'
import { changeNoun, COMMON, contextToken, inWords, isOf, isOn, isWhere, newIn, readWhen, rewrite, rhythmOf, timeIn, withOn, type Episode, type When } from '../core/contexts'
import { goingOn, type Going } from '../core/going'
import { FACES, surely } from '../core/nouns'
import { toTag, tokens, type Token } from '../core/text'
import { addDays, clock as clockText, daysBetween, human, minuteOf } from '../core/time'
import { labelOf } from '../core/tree'
import type { Context, Noun } from '../core/types'
import { load, save } from '../platform/local'
import { write } from './actions'
import { editNoun, knownNoun, nounOf, nouns, nounText } from './nouns'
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
  const found = inWords(t, store.today, knownNoun)
  const w: When = readWhen(found ? found.time : timeIn(t), store.today)
  const { label } = contextOf(t.name)
  const names = found?.nouns.map((n) => n.name) ?? (t.parts ?? []).filter((p) => p.type === 'person').map((p) => p.name)
  const is = lasting(w, label)
  if (!names.length) return is
  const fresh = newIn(tokenText(t), store.today, knownNoun)
  const face = (name: string) => {
    if (store.get('noun', name) || store.ix.people.has(name)) return nounText(name)
    const n = fresh.find((x) => x.name === name)
    const what = surely(name) ?? ((n ? n.place : isWhere(t.name)) ? 'place' : 'person')
    return `${FACES[what]} ${n?.label.replace(/^./, (c) => c.toUpperCase()) ?? labelOf(name)}`
  }
  return { text: `${is?.text ?? `${label}: today`} · ${names.map(face).join(' · ')}`, ok: is?.ok ?? true }
}
const tokenText = (t: Token) => (t.parts ? '' : contextToken(t.name, t.raw))
function lasting(w: When, label: string): { text: string; ok: boolean } | undefined {
  if (w.kind === 'day') return
  if (w.kind === 'end') return going().some((e) => contextOf(e.name).label === label) ? { text: `${label} is over`, ok: true } : { text: `${label} is not going on, so there is nothing to end`, ok: false }
  if (w.kind === 'not') return { text: `Not ${low(label)}`, ok: true }
  if (w.kind === 'word') return { text: `${label}: “${w.word}” says nothing about how long, so it is about today`, ok: true }
  if (w.kind === 'length') return { text: `${label} for the next ${human(w.ms)}`, ok: true }
  if (w.kind === 'hours') return { text: `${label} ${w.from === undefined ? `until ${minute(w.to)}` : `from ${minute(w.from)} to ${minute(w.to)}`}`, ok: true }
  if (w.last === undefined) return { text: `${label} ${w.first === store.today ? 'from today' : `since ${day(w.first)}`}, until you say it is over`, ok: true }
  return { text: `${label}: ${rangeText(w.first, w.last)}, ${daysText(daysBetween(w.first, w.last) + 1)}`, ok: true }
}

const keyOf = (token: string) => { const [t] = tokens(token); return [t.name, ...(t.parts ?? []).map((p) => p.name)].join(' ') }
/** What goes on for days, found in someone's own words. What was refused before is not asked about again: they may just live there. */
export function heard(text: string, at: number): Going[] {
  const written = new Set(tokens(text).filter((t) => t.type === 'context').map((t) => t.name))
  const no = new Set(load<string[]>('not going', []))
  const day = store.ix.dayOf(at)
  return goingOn(text, {
    today: day,
    on: store.ix.episodes.filter((e) => isOn(e, at)).map((e) => ({ name: e.name, with: withOn(e, day) })),
    names: nouns().map(({ noun }) => ({ label: noun.label, name: noun.name, what: noun.what })),
    own: contexts(false).map(({ name }) => ({ name, label: contextOf(name).label })),
  }).filter((g) => !written.has(g.name) && (g.sure || !no.has([g.name, ...g.nouns.map((n) => n.name)].join(' '))) &&
    // Whoever has a tracker of that name counts it there.
    (!store.byTag.has(g.name) || store.ix.contexts.has(g.name)))
}
export const refuse = (token: string) => save('not going', [...new Set([...load<string[]>('not going', []), keyOf(token)])].slice(-300))
/** A card for everyone and everywhere new, as they were called. */
export function meetAll(list: { name: string; label: string; what: Noun['what'] }[]) {
  for (const { name, label, what } of list) if (!store.get('noun', name) && !store.ix.people.has(name)) editNoun(name, { label: label.replace(/^./, (c) => c.toUpperCase()), what })
}
type Named = { name: string; label: string; what: Noun['what'] }
const calling = (n: Named) => (store.get('noun', n.name) || store.ix.people.has(n.name) ? nounOf(n.name).label : n.label.replace(/^./, (c) => c.toUpperCase()))
/** What was understood: "✈️ Travelling to Rome", and from when to when. */
export function understood(token: string, nouns: Named[]): { what: string; when: string } {
  const [t] = tokens(token)
  const c = contextOf(t.name)
  const some = (what: Noun['what'], lead: string) => { const list = nouns.filter((n) => n.what === what).map(calling); return list.length ? `${lead}${list.join(' and ')}` : '' }
  const w = readWhen(timeIn(t), store.today)
  const when = w.kind === 'end' ? 'over' : w.kind !== 'days' ? 'today' : w.last === undefined ? `${w.first === store.today ? 'from today' : `since ${day(w.first)}`}, until you say it is over` : w.first === store.today ? `until ${day(w.last)}` : rangeText(w.first, w.last)
  return { what: `${signOf(c)} ${c.label}${some('place', c.name.startsWith('travel') ? ' to ' : ' in ')}${some('person', nouns.some((n) => n.what === 'place') || isWhere(c.name) ? ' with ' : ': ')}`, when }
}

/** How long it goes on without saying more. */
export const usualDays = (name: string) => daysText(contextOf(name).days ?? 1)
/** What can be said about how long with one tap. */
export function lengths(name: string): { name: string; raw: string }[] {
  const on = goingOf(name)
  const usual = contextOf(name).days ?? habit(name).length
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
/** Where, or with whom. Somewhere else than until now is noted as something new, from today on. */
export function addNoun(e: Episode, typed: string, what?: Noun['what']) {
  const name = knownNoun(typed.trim()) ?? toTag(typed)
  if (!name || e.with?.some((x) => x.name === name)) return
  const undo = store.step(() => {
    if (!store.get('noun', name) && !store.ix.people.has(name)) editNoun(name, { label: typed.trim(), ...(what ? { what } : {}) })
    const isPlace = (n: string) => nounOf(n).what === 'place'
    if (isOn(e, store.ix.now) && isPlace(name) && store.today > e.first && withOn(e, store.today).some(isPlace)) return void write(`+${e.name}(@${name})`, { quiet: true })
    for (const n of e.notes) {
      const text = changeNoun(n.text, e.name, name, true)
      if (text !== n.text) return void store.put('note', n.id, { text })
    }
  })
  say(`${contextOf(e.name).label}: ${nounText(name)}`, undo)
}
export function dropNoun(e: Episode, name: string) {
  const undo = store.step(() => {
    for (const n of e.notes) {
      const text = changeNoun(n.text, e.name, name, false)
      if (text !== n.text) store.put('note', n.id, { text })
    }
  })
  say(`${nounText(name)} taken out`, undo)
}
/** Who and what was there before, the most often first. */
export function usedIn(name: string): string[] {
  const n = new Map<string, number>()
  for (const e of store.ix.episodes) if (isOf(e, name)) for (const x of e.with ?? []) n.set(x.name, (n.get(x.name) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1]).map(([x]) => x)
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
