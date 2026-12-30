import { spellOut, splitOf, whenOf, lastAt, type World } from '../core/brackets'
import { wordFor } from '../core/stops'
import { readValue, tokens, type Token } from '../core/text'
import { clock as clockText, dayBegins, dayOf, exact, minuteOf } from '../core/time'
import type { Tracker } from '../core/types'
import { amount, neat, unitOf, waysOf } from '../core/units'
import { giveOf, lengthOf, worth } from '../core/worth'
import { loosely } from '../core/about'
import { clock } from './clock.svelte'
import { meaning, rest } from './log'
import { store } from './store.svelte'

export const world: World = {
  tracker: (tag) => store.ix.def(tag),
  // Two or three times are no habit yet.
  usual: (tag) => (store.ix.of(tag).length >= 3 ? store.ix.usual(tag) : undefined),
}
/** As it will be saved. */
export const spelled = (text: string) => spellOut(text, world)

export const whenText = (ms: number) => {
  const time = clockText(minuteOf(ms), store.settings.hour12)
  return dayOf(ms, undefined, 0) === dayOf(clock.now(), undefined, 0) ? `at ${time}` : `yesterday at ${time}`
}

/** The token someone is writing at the caret, even before its bracket is closed. */
export function writing(text: string, caret: number): Token | undefined {
  const at = tokens(text).findLast((t) => t.type !== 'person' && caret > t.from && caret <= t.to && t.raw !== undefined)
  if (at) return at
  const line = text.slice(text.lastIndexOf('\n', caret - 1) + 1, caret)
  const last = tokens(`${line})`).at(-1)
  return last && last.type !== 'person' && last.to > line.length && last.raw !== undefined ? last : undefined
}

/** One value in words, if it means more than what stands there. */
function said(raw: string, t: Tracker): string {
  const v = readValue(raw)
  const n = worth(v, raw, t)
  const about = (v.kind === 'number' || v.kind === 'length') && !!v.about
  const by = about && (v.by === undefined || giveOf(v, raw, t))
  if (t.type === 'timer' && n !== null) return loosely(exact, n, by || undefined)
  if (n === null || (v.kind === 'word' && !['range', 'yesno'].includes(t.type))) return raw
  if (t.type === 'yesno') return n ? 'yes' : 'no'
  const word = t.type === 'range' && wordFor(t, n)
  return `${loosely((x) => amount(neat(x), t.unit), n, by || undefined)}${word ? ` (${word})` : ''}`
}

/** How it compares with the time before, where that is the point of it. */
function since(token: Token, t: Tracker, n: number | null): string | undefined {
  const way = store.ix.wayOf(token.name)
  if (n === null || (way !== 'last' && way !== 'rise')) return
  const last = store.ix.of(token.name).findLast((s) => (s.full ?? s.tag) === token.name && !s.word)?.value
  const say = (x: number) => amount(neat(x), t.unit)
  if (last === undefined) return way === 'rise' ? 'to count from' : undefined
  if (way === 'rise' && n < last) return `less than the ${say(last)} of last time, so it counts from 0 again`
  return n === last ? 'the same as last time' : `${say(Math.abs(n - last))} ${n > last ? 'more' : 'less'} than last time`
}

/**
 * What a bracket is taken for, to show while it is written. Nothing if it says so itself. A mistake can be seen before
 * it is saved, so the reading may be bold.
 */
export function reading(token: Token, t: Tracker): { text: string; ok: boolean } | undefined {
  if (token.raw === undefined) return
  const when = whenOf(token.raw, t)
  const raw = when ? when.rest : token.raw
  const v = readValue(raw)
  const list: string[] = []
  let by: string | undefined
  const s = raw ? splitOf({ ...token, raw, value: v }, world) : undefined
  if (s?.left.length) return { text: `“${s.left.join(' ')}” fits nowhere in it, so it stays as it is`, ok: false }
  if (s?.parts.length) {
    if (s.own !== undefined) list.push(said(s.own, t))
    list.push(...s.parts.map((p) => `${store.tracker(p.tag).label} ${said(p.text, store.tracker(p.tag))}`))
  } else if (raw && waysOf(t.same).length && !when && v.kind === 'number') {
    const all = rest(token)
    return all.length ? { text: `= ${all.slice(0, 5).join(', ')}${all.length > 5 ? ' …' : ''}`, ok: true } : { text: 'is no amount that stands on its packet', ok: false }
  } else if (raw && t.type === 'timer') {
    const ms = lengthOf(v)
    if (ms === null) return { text: 'is no length of time, so it is not counted', ok: false }
    const [own] = tokens(spelled(`#${token.name}(${raw})`))
    // "35m" already says so.
    if ((v.kind === 'number' || v.kind === 'length') && v.about) list.push(said(raw, t))
    else if (!/^[\d.]+\s*[a-z]+(\s*[\d.]+\s*[a-z]+)*$/i.test(raw)) list.push(exact(lengthOf(own.value) ?? ms))
  } else if (raw) {
    const n = worth(v, raw, t)
    if (n === null) return meaning(raw, t) ?? { text: 'cannot be read, so it is not counted', ok: false }
    by = since(token, t, n)
    const same = v.kind === 'number' ? v.n === n && !v.about && !v.times && !/[,/+*]|\d\s*-/.test(raw) && (!v.unit || !t.unit || unitOf(v.unit) === unitOf(t.unit)) : v.kind === 'word' && !['range', 'yesno'].includes(t.type)
    if (!same || when) list.push(said(raw, t))
  }
  if (!list.length && !when && !by) return
  const at = when && whenText(lastAt(when.minute, clock.now(), (x) => dayBegins(dayOf(x, undefined, 0), 0)))
  return { text: [list.length ? `= ${list.join(', ')}` : '', at].filter(Boolean).join(' ') + (by ? `${list.length || at ? ', ' : 'is '}${by}` : ''), ok: true }
}
