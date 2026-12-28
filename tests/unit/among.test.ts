import { describe, expect, it } from 'vitest'
import { Index } from '../../src/core/index'
import { insights, series } from '../../src/core/insights'
import { among, differing, LIMIT, staysOf } from '../../src/core/among'
import { seeded } from '../../src/core/stats'
import { addDays, dayBegins } from '../../src/core/time'
import type { Context, Note, Noun, Span } from '../../src/core/types'
import { demoIndex, NOW, trackers } from './made-up'

let id = 0
const note = (day: string, text: string, hour = 12): Note => ({ id: `p${id++}`, at: dayBegins(day, hour), off: 120, text })
const places = ['paris', 'rome', 'oslo'].map((name) => ({ name, label: name[0].toUpperCase() + name.slice(1), what: 'place' }) as Pick<Noun, 'name' | 'what' | 'label'>)
const index = (notes: Note[], spans: Span[] = [], cards: Pick<Context, 'name' | 'label' | 'apart'>[] = []) => new Index(notes, spans, trackers, NOW, 4, false, { nouns: places, cards })
const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i))
const of = (ix: Index, tag: string) => series(ix, false, true).find((s) => s.id === tag)!
const at = (ix: Index, tag: string, kind: 'place' | 'person' = 'place', name?: string) => among(ix, of(ix, tag), staysOf(ix, kind, name))
const find = (ix: Index, kind: 'place' | 'person' = 'place') => differing(ix, series(ix, false, true).map((s) => among(ix, s, staysOf(ix, kind))))
/** Sixty days with a mood each. */
const moods = (f: (day: string) => number) => days('2026-04-17', 60).map((d) => note(d, `#mood(${f(d)})`, 21))

describe('place by place', () => {
  const trip = [note('2026-05-04', '+travel(6 days to @paris)'), note('2026-05-20', '+holiday(6 days in @rome)')]
  const inRome = (d: string) => d >= '2026-05-20' && d <= '2026-05-25'
  it('keeps each place, and the days without any, apart', () => {
    const ix = index([...trip, ...moods((d) => (inRome(d) ? 5 : 2 + (Number(d.slice(8)) % 2)))])
    const x = at(ix, 'mood')
    expect(x.list.map((p) => [p.name, p.days.length, p.times])).toEqual([['paris', 6, 1], ['rome', 6, 1]])
    expect(x.list[1].days.every(([, v]) => v === 5)).toBe(true)
    expect(x.otherwise).toHaveLength(48)
    expect(staysOf(ix, 'place', 'travel').at.map((x) => x.names)).toEqual([['paris']])
  })
  it('does not take days away without a place for any other day', () => {
    const ix = index([...trip, note('2026-06-01', '+travel(4 days)'), ...moods(() => 3), note('2026-06-02', '#mood(1)')])
    expect(at(ix, 'mood').otherwise).toHaveLength(44)
  })
  it('counts a night for where it began, not for where it was woken up from', () => {
    const spans = days('2026-04-17', 60).map((d, i): Span => ({ id: `s${i}`, tag: 'sleep', start: dayBegins(d, 0) - (inRome(addDays(d, -1)) ? 1 : 2) * 3_600_000, off: 120, end: dayBegins(d, 7), endOff: 120 }))
    const ix = index([note('2026-05-14', '+travel(start to @paris)'), note('2026-05-20', '+travel(to @rome)'), note('2026-05-25', '+travel(end)', 22)], spans)
    const stays = at(ix, 'sleep').list
    expect(stays.map((p) => [p.name, p.days[0][0].slice(5), p.days.at(-1)![0].slice(5)])).toEqual([['paris', '05-15', '05-20'], ['rome', '05-21', '05-25']])
    expect(new Set(stays[1].days.map(([, v]) => v / 3_600_000))).toEqual(new Set([8]))
    expect(new Set(stays[0].days.map(([, v]) => v / 3_600_000))).toEqual(new Set([9]))
  })
  it('leaves out days ill in bed, but not a holiday that is like no other', () => {
    const notes = [...trip, note('2026-05-21', '+sick(2 days)'), ...moods(() => 3), note('2026-06-02', '#mood(1)')]
    const count = (cards: Pick<Context, 'name' | 'label' | 'apart'>[]) => { const ix = index(notes, [], cards); return at(ix, 'mood').list.map((p) => p.days.length) }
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
    expect(find(index([trip[0], ...moods((d) => (Number(d.slice(8)) % 5) + 1)]))).toEqual([])
    const ix = index([note('2026-05-04', '+travel(6 days to @paris)'), note('2026-05-20', '+travel(3 days to @rome)'), ...moods((d) => (inRome(d) ? 5 : 2))])
    expect(find(ix)).toEqual([])
  })
})

describe('person by person', () => {
  const on = (list: number[], text: string) => list.map((n) => note(addDays('2026-04-17', n), text, 19))
  const maya = [1, 8, 13, 20, 27, 33, 41, 48]
  const bob = [3, 9, 16, 22, 30, 37, 44, 50]
  const good = new Set(maya.map((n) => addDays('2026-04-17', n)))
  const mood = moods((d) => (good.has(d) ? 5 : 2 + (Number(d.slice(8)) % 2)))
  it('counts being mentioned, and being there for days', () => {
    const ix = index([...on(maya, 'Dinner with @maya'), ...on(bob, '@bob'), note('2026-06-05', '+visitors(3 days with @bob)'), ...mood])
    const x = at(ix, 'mood', 'person')
    // Bob was there anyway on one of those days.
    expect(x.list.map((o) => [o.name, o.days.length, o.times])).toEqual([['bob', 10, 8], ['maya', 8, 8]])
    expect(x.otherwise).toHaveLength(42)
    expect(at(ix, 'mood', 'person', 'visitors').list.map((o) => [o.name, o.days.length])).toEqual([['bob', 3]])
  })
  it('says with whom it was different', () => {
    const [i, ...rest] = insights(index([...on(maya, 'Dinner with @maya'), ...on(bob, 'Lunch with @bob'), ...mood])).filter((x) => x.id.startsWith('person:'))
    expect(rest).toEqual([])
    expect(i.text).toMatch(/^On days with (Maya|Bob), mood averages [\d.]+ rather than [\d.]+ with (Bob|Maya)\.$/)
    expect(i.basis).toBe('8 days, against 8. That does not say why')
  })
  it('takes those always seen together for one', () => {
    const ix = index([...on(maya, 'Dinner with @maya and @leo'), ...on(bob, 'Lunch with @bob'), ...mood])
    expect(at(ix, 'mood', 'person').list.map((o) => o.names)).toEqual([['maya', 'leo'], ['bob']])
    expect(insights(ix).find((x) => x.id.startsWith('person:'))?.text).toContain('Maya and Leo')
  })
  it('does not mix up places and people', () => {
    const ix = index([...on(maya, 'Lunch in @paris with @maya'), ...on(bob, '@bob'), ...mood])
    expect(at(ix, 'mood', 'person').list.map((o) => o.name)).toEqual(['maya', 'bob'])
    expect(at(ix, 'mood').list).toEqual([])
  })
  it('finds nothing in what was written in one go, but does in what was rated', () => {
    const tags = (text: string) => find(index([...on(maya, text), ...on(bob, 'Lunch with @bob'), ...on([5, 12, 25], '#run'), ...mood]), 'person').map((x) => `${x.one.name} ${x.series.id}`)
    expect(tags('#run with @maya')).not.toContain('maya run')
    expect(tags('Out with @maya')).toEqual(expect.arrayContaining(['maya mood']))
  })
  it('says so if someone was only there on holiday', () => {
    const away = days('2026-05-20', 7)
    const ix = index([note('2026-05-20', '+holiday(7 days with @maya)'), ...on([1, 8, 13, 20, 27, 41, 48, 50], 'Lunch with @bob'), ...moods((d) => (away.includes(d) ? 5 : 2 + (Number(d.slice(8)) % 2)))])
    const i = insights(ix).find((x) => x.id.startsWith('person:'))!
    expect([i.sure, i.basis.includes('nearly all with “Holiday”') || i.id.includes('bob')]).toEqual(['early', true])
  })
  it('counts the night after', () => {
    const spans = days('2026-04-17', 60).map((d, i): Span => ({ id: `s${i}`, tag: 'sleep', start: dayBegins(d, 0) - (good.has(addDays(d, -1)) ? 0 : 2) * 3_600_000, off: 120, end: dayBegins(d, 7), endOff: 120 }))
    const ix = index([...on(maya, 'Dinner with @maya'), ...on(bob, '@bob')], spans)
    const x = at(ix, 'sleep', 'person')
    expect(x.night).toBe(true)
    expect(x.list.map((o) => new Set(o.days.map(([, v]) => v / 3_600_000)))).toEqual([new Set([7]), new Set([9])])
    expect(insights(ix).some((i) => /^After a day with (Maya|Bob), sleep typically comes to/.test(i.text))).toBe(true)
  })
})

describe('in made-up months', () => {
  const seeds = Array.from({ length: 12 }, (_, i) => i + 1)
  // Long enough for two visits to each. After one, even twice as much coffee may have been that week.
  const index = seeds.map((s) => demoIndex(165, s))
  const said = index.map((ix) => insights(ix))
  const all = said.map((l) => l.filter((i) => i.id.startsWith('place:')))
  it('finds the coffee in Rome, in most histories', () => {
    expect(all.filter((l) => l.some((i) => i.id.endsWith(':coffee'))).length / seeds.length).toBeGreaterThan(0.6)
  })
  it('hardly ever says anything about strangers', () => {
    const claimed = seeds.filter((s) => {
      const random = seeded(s + 99)
      const own = index[s - 1]
      const met = own.days.filter(() => random() < 0.6).map((d) => note(d, `Lunch with @person_${Math.floor(random() ** 2 * 8)}`, 15))
      return find(new Index([...own.notes.map((n) => ({ ...n, text: n.text.replace(/@\w+/g, 'someone') })), ...met], own.spans, trackers, NOW), 'person').some((x) => x.q < LIMIT.person)
    })
    expect(claimed.length).toBeLessThanOrEqual(2)
  })
  it('does not say that someone walks more on days of walks with them', () => {
    expect(said.flat().filter((i) => i.id === 'person:sam:walked')).toEqual([])
  })
  it('hardly ever finds what is not there', () => {
    expect(all.filter((l) => l.some((i) => !/coffee/.test(i.id))).length).toBeLessThanOrEqual(1)
  })
})
