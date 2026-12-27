import { describe, expect, it } from 'vitest'
import { Index } from '../../src/core/index'
import { insights, series } from '../../src/core/insights'
import { byPlace, findPlaces, staysOf } from '../../src/core/places'
import { addDays, dayBegins } from '../../src/core/time'
import type { Context, Note, Noun, Span } from '../../src/core/types'
import { demoIndex, NOW, trackers } from './made-up'

let id = 0
const note = (day: string, text: string, hour = 12): Note => ({ id: `p${id++}`, at: dayBegins(day, hour), off: 120, text })
const places = ['paris', 'rome', 'oslo'].map((name) => ({ name, label: name[0].toUpperCase() + name.slice(1), what: 'place' }) as Pick<Noun, 'name' | 'what' | 'label'>)
const index = (notes: Note[], spans: Span[] = [], cards: Pick<Context, 'name' | 'label' | 'apart'>[] = []) => new Index(notes, spans, trackers, NOW, 4, false, { nouns: places, cards })
const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i))
const of = (ix: Index, tag: string) => series(ix, false, true).find((s) => s.id === tag)!
/** Sixty days with a mood each. */
const moods = (f: (day: string) => number) => days('2026-04-17', 60).map((d) => note(d, `#mood(${f(d)})`, 21))

describe('place by place', () => {
  const trip = [note('2026-05-04', '+travel(6 days to @paris)'), note('2026-05-20', '+holiday(6 days in @rome)')]
  const inRome = (d: string) => d >= '2026-05-20' && d <= '2026-05-25'
  it('keeps each place, and the days without any, apart', () => {
    const ix = index([...trip, ...moods((d) => (inRome(d) ? 5 : 2 + (Number(d.slice(8)) % 2)))])
    const x = byPlace(ix, of(ix, 'mood'))
    expect(x.places.map((p) => [p.name, p.days.length, p.times])).toEqual([['paris', 6, 1], ['rome', 6, 1]])
    expect(x.places[1].days.every(([, v]) => v === 5)).toBe(true)
    expect(x.otherwise).toHaveLength(48)
    expect([...staysOf(ix, 'travel').at.keys()]).toEqual(['paris'])
  })
  it('does not take days away without a place for any other day', () => {
    const ix = index([...trip, note('2026-06-01', '+travel(4 days)'), ...moods(() => 3), note('2026-06-02', '#mood(1)')])
    expect(byPlace(ix, of(ix, 'mood')).otherwise).toHaveLength(44)
  })
  it('counts a night for where it began, not for where it was woken up from', () => {
    const spans = days('2026-04-17', 60).map((d, i): Span => ({ id: `s${i}`, tag: 'sleep', start: dayBegins(d, 0) - (inRome(addDays(d, -1)) ? 1 : 2) * 3_600_000, off: 120, end: dayBegins(d, 7), endOff: 120 }))
    const ix = index([note('2026-05-14', '+travel(start to @paris)'), note('2026-05-20', '+travel(to @rome)'), note('2026-05-25', '+travel(end)', 22)], spans)
    const at = byPlace(ix, of(ix, 'sleep')).places
    expect(at.map((p) => [p.name, p.days[0][0].slice(5), p.days.at(-1)![0].slice(5)])).toEqual([['paris', '05-15', '05-20'], ['rome', '05-21', '05-25']])
    expect(new Set(at[1].days.map(([, v]) => v / 3_600_000))).toEqual(new Set([8]))
    expect(new Set(at[0].days.map(([, v]) => v / 3_600_000))).toEqual(new Set([9]))
  })
  it('leaves out days ill in bed, but not a holiday that is like no other', () => {
    const notes = [...trip, note('2026-05-21', '+sick(2 days)'), ...moods(() => 3), note('2026-06-02', '#mood(1)')]
    const count = (cards: Pick<Context, 'name' | 'label' | 'apart'>[]) => { const ix = index(notes, [], cards); return byPlace(ix, of(ix, 'mood')).places.map((p) => p.days.length) }
    expect(count([{ name: 'sick', label: 'Sick', apart: true }])).toEqual([6, 4])
    expect(count([{ name: 'holiday', label: 'Holiday', apart: true }])).toEqual([6, 6])
  })
  it('says what was different, and that one visit is only one', () => {
    const ix = index([...trip, ...moods((d) => (inRome(d) ? 5 : 2 + (Number(d.slice(8)) % 2)))])
    const [i, ...rest] = insights(ix).filter((x) => x.id.startsWith('place:'))
    expect(rest).toEqual([])
    expect(i.text).toMatch(/^In (Rome|Paris), mood averages [\d.]+ rather than [\d.]+ in (Paris|Rome)\.$/)
    expect([i.sure, i.basis]).toEqual(['early', '6 days there, so far only one visit, against 6. That does not say why'])
  })
  it('says nothing about a single place, or a few days', () => {
    expect(findPlaces(index([trip[0], ...moods((d) => (Number(d.slice(8)) % 5) + 1)]), [])).toEqual([])
    const ix = index([note('2026-05-04', '+travel(6 days to @paris)'), note('2026-05-20', '+travel(3 days to @rome)'), ...moods((d) => (inRome(d) ? 5 : 2))])
    expect(findPlaces(ix, series(ix, false, true))).toEqual([])
  })
})

describe('in made-up months', () => {
  const seeds = Array.from({ length: 12 }, (_, i) => i + 1)
  // Long enough for two visits to each. After one, even twice as much coffee may have been that week.
  const all = seeds.map((s) => insights(demoIndex(165, s)).filter((i) => i.id.startsWith('place:')))
  it('finds the coffee in Rome, in most histories', () => {
    expect(all.filter((l) => l.some((i) => i.id.endsWith(':coffee'))).length / seeds.length).toBeGreaterThan(0.6)
  })
  it('hardly ever finds what is not there', () => {
    expect(all.filter((l) => l.some((i) => !/coffee/.test(i.id))).length).toBeLessThanOrEqual(1)
  })
})
