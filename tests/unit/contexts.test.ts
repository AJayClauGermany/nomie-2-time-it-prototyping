import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { askAfter, changeNoun, covers, daysOf, episodesOf, isOn, readDay, readWhen, rewrite, nounsOf, rhythmOf, runs, settleContexts, timeIn, withOn, type Episode, type Mention } from '../../src/core/contexts'
import { Days } from '../../src/core/days'
import { Index } from '../../src/core/index'
import { findDuring, insights } from '../../src/core/insights'
import { tokens } from '../../src/core/text'
import { addDays, dayBegins, HOUR, offsetAt } from '../../src/core/time'
import type { Note } from '../../src/core/types'
import { upcoming } from '../../src/core/alerts'
import { isDue } from '../../src/core/nudges'
import { isRow } from '../../src/core/rows'
import { demoIndex, NOW, trackers } from './made-up'

// 2026-06-15 is a Monday.
const TODAY = '2026-06-15'
const at = (day: string, hour = 12) => dayBegins(day, 0) + hour * HOUR
let n = 0
const note = (day: string, text: string, hour = 12): Note => ({ id: `n${n++}`, at: at(day, hour), off: offsetAt(at(day, hour)), text })
const index = (notes: Note[], now = at(TODAY, 20), more = {}) => new Index(notes, [], trackers, now, 4, false, more)
const spans = (notes: Note[]) => index(notes).episodes.map((e) => `${e.name} ${e.first.slice(5)}..${e.last?.slice(5) ?? ''}${e.brief ? ' brief' : ''}`)

describe('what stands in the brackets', () => {
  const when = (raw: string) => {
    const w = readWhen(raw, TODAY)
    return w.kind === 'days' ? `${w.first.slice(2)}..${w.last?.slice(2) ?? ''}` : w.kind
  }
  it.each([
    ['', 'day'], ['3', '26-06-15..26-06-17'], ['1', '26-06-15..26-06-15'], ['3d', '26-06-15..26-06-17'], ['3 days', '26-06-15..26-06-17'], ['2 weeks', '26-06-15..26-06-28'],
    ['10days', '26-06-15..26-06-24'], ['~5 days', '26-06-15..26-06-19'], ['start', '26-06-15..'], ['Started', '26-06-15..'], ['end', 'end'], ['over', 'end'], ['0', 'not'], ['no', 'not'],
    ['until friday', '26-06-15..26-06-19'], ['until monday', '26-06-15..26-06-15'], ['until next monday', '26-06-15..26-06-22'], ['till tomorrow', '26-06-15..26-06-16'], ['until 3 jan', '26-06-15..27-01-03'],
    ['until June 20th', '26-06-15..26-06-20'], ['until 2026-06-20', '26-06-15..26-06-20'], ['since friday', '26-06-12..'], ['since yesterday', '26-06-14..'], ['since 3 days', '26-06-12..'], ['since 2 weeks ago', '26-06-01..'],
    ['since 1 june', '26-06-01..'], ['1 june - 8 june', '26-06-01..26-06-08'], ['1-8 june', '26-06-01..26-06-08'], ['24 dec - 3 jan', '25-12-24..26-01-03'], ['june 1 to june 8', '26-06-01..26-06-08'], ['1 june - 8', '26-06-01..26-06-08'],
    ['2026-06-01 to 2026-06-08', '26-06-01..26-06-08'], ['from friday to sunday', '26-06-19..26-06-21'], ['tomorrow', '26-06-16..26-06-16'], ['yesterday', '26-06-14..26-06-14'], ['weekend', '26-06-20..26-06-21'], ['20 june', '26-06-20..26-06-20'],
    ['5h', 'length'], ['9:00-17:00', 'hours'], ['9-5pm', 'hours'], ['until 18:00', 'hours'], ['until 6pm', 'hours'], ['rain', 'word'], ['31 feb', 'word'], ['until 31 feb', 'word'], ['1500 people', 'word'], ['100000', 'word'], ['work', 'word'],
  ])('%s is %s', (raw, is) => expect(when(raw)).toBe(is))
  it('reads the days of the week in both directions', () => {
    expect(['mon', 'tue', 'sunday', 'last monday', 'next monday'].map((d) => readDay(d, TODAY, 'last'))).toEqual(['2026-06-15', '2026-06-09', '2026-06-14', '2026-06-08', '2026-06-15'])
  })
  it('reads a date the way it is saved', () => expect(when('since 2026-06-12')).toBe('26-06-12..'))
  it('never throws, and never ends before it begins', async () => {
    await fc.assert(fc.property(fc.oneof(fc.string(), fc.stringMatching(/^(until|since|from)? ?[0-9a-z]{0,6} ?(-|to)? ?[0-9a-z]{0,6}$/)), (raw) => {
      const w = readWhen(raw, TODAY)
      if (w.kind === 'days' && w.last !== undefined) expect(w.first <= w.last).toBe(true)
    }))
  })
  it('is saved so that it means the same on any other day', () => {
    expect(settleContexts('Off we go +travel(until friday) +sick(3 days) +exams(since monday) #x(+holiday(24 dec - 3 jan))', TODAY)).toBe('Off we go +travel(until 2026-06-19) +sick(3 days) +exams(start) #x(+holiday(2025-12-24 to 2026-01-03))')
    expect(settleContexts('+weather(rain) +a(start) +b(end) +c(yesterday) +d(today)', TODAY)).toBe('+weather(rain) +a(start) +b(end) +c(2026-06-14 to 2026-06-14) +d')
    const raws = ['until friday', 'since friday', '1 june - 8 june', 'tomorrow', 'weekend', '5 days', 'start']
    for (const raw of raws) {
      const [t] = tokens(settleContexts(`+x(${raw})`, TODAY))
      expect(readWhen(t.raw, TODAY)).toMatchObject({ ...(({ days: _, ...w }) => w)(readWhen(raw, TODAY) as { days?: number }) })
      if (!['5 days', 'start', 'until friday'].includes(raw)) expect(readWhen(t.raw, '2026-09-01')).toEqual(readWhen(t.raw, TODAY))
    }
  })
})

describe('stretches of days', () => {
  it('begin, end, and go on until further notice', () => {
    expect(spans([note('2026-06-01', '+travel(start)'), note('2026-06-05', 'Home +travel(end)', 18), note('2026-06-10', '+sick(start)')])).toEqual(['travel 06-01..06-05', 'sick 06-10..'])
    // In the morning it was over before the day was one.
    expect(spans([note('2026-06-01', '+sick(start)'), note('2026-06-05', '+sick(end)', 8)])).toEqual(['sick 06-01..06-04'])
    // After midnight, it is still the evening before.
    expect(spans([note('2026-06-01', '+party(start)'), note('2026-06-02', '+party(end)', 1)])).toEqual(['party 06-01..06-01'])
    expect(spans([note('2026-06-01', '+sick(end)')])).toEqual([])
  })
  it('take the last word', () => {
    expect(spans([note('2026-06-01', '+holiday(7)'), note('2026-06-03', '+holiday(until 5 june)')])).toEqual(['holiday 06-01..06-05'])
    expect(spans([note('2026-06-01', '+holiday(2)'), note('2026-06-02', '+holiday(7)')])).toEqual(['holiday 06-01..06-08'])
    expect(spans([note('2026-06-01', '+holiday(14)'), note('2026-06-05', '+holiday(end)', 15)])).toEqual(['holiday 06-01..06-05'])
    expect(spans([note('2026-06-01', '+x(start)'), note('2026-06-03', '+x(3)')])).toEqual(['x 06-01..06-05'])
    expect(spans([note('2026-06-01', '+x(3)'), note('2026-06-02', '+x(start)')])).toEqual(['x 06-01..'])
    // Said about earlier days, it ends nothing.
    expect(spans([note('2026-06-05', '+x(start)'), note('2026-06-08', '+x(2026-06-01 to 2026-06-06)')])).toEqual(['x 06-01..'])
  })
  it('do not take a mention for more than it is', () => {
    expect(spans([note('2026-06-01', 'Dinner +friends'), note('2026-06-02', '+friends')])).toEqual(['friends 06-01..06-01 brief', 'friends 06-02..06-02 brief'])
    expect(spans([note('2026-06-01', '+sick'), note('2026-06-01', '+sick(3)', 14), note('2026-06-02', '+sick')])).toEqual(['sick 06-01..06-03'])
  })
  it('end every kind of it, and count for the general name', () => {
    const ix = index([note('2026-06-01', '+travel.work(start)'), note('2026-06-03', '+travel(end)', 20), note('2026-06-08', '+travel(2)')])
    expect([...ix.during('travel')].sort().map((d) => d.slice(8))).toEqual(['01', '02', '03', '08', '09'])
    expect([...ix.during('travel.work')]).toHaveLength(3)
    // Not the other way round.
    expect(spans([note('2026-06-01', '+travel(start)'), note('2026-06-03', '+travel.work(end)')])).toEqual(['travel 06-01..'])
  })
  it('last for hours', () => {
    const [e] = index([note(TODAY, '+fair(9:00-17:00)', 8)]).episodes
    expect([isOn(e, at(TODAY, 8)), isOn(e, at(TODAY, 10)), isOn(e, at(TODAY, 17))]).toEqual([false, true, false])
    const [night] = index([note(TODAY, '+flight(8h)', 22)]).episodes
    expect([night.first, night.last]).toEqual([TODAY, addDays(TODAY, 1)])
  })
  it('count no day that is still to come', () => {
    const ix = index([note(TODAY, '+holiday(10)')])
    expect([...ix.during('holiday')]).toEqual([TODAY])
    expect(ix.contextsOn(addDays(TODAY, 5))).toHaveLength(1)
    expect(ix.contextsOn(addDays(TODAY, 10))).toHaveLength(0)
  })
  it('are the same whether worked out at once or in two parts, also if one began long before', async () => {
    const raws = ['', '(start)', '(end)', '(3)', '(until friday)', '(since monday)', '(0)', '(5h)']
    await fc.assert(fc.property(fc.array(fc.record({ day: fc.integer({ min: 0, max: 60 }), hour: fc.integer({ min: 0, max: 23 }), name: fc.constantFrom('a', 'a.b', 'c'), raw: fc.constantFrom(...raws) }), { maxLength: 14 }), fc.integer({ min: 0, max: 60 }), (list, cut) => {
      const notes = list.map((x) => note(addDays('2026-04-15', x.day), `+${x.name}${x.raw}`, x.hour))
      const edge = at(addDays('2026-04-15', cut))
      const now = at(TODAY, 20)
      const whole = index(notes)
      const calendar = new Days(4, undefined, now)
      const before = index(notes.filter((n) => n.at < edge), now, { calendar })
      const both = index(notes.filter((n) => n.at >= edge), now, { calendar, before })
      expect(both.episodes).toEqual(whole.episodes)
      expect(index(notes.filter((n) => n.at >= edge), now, { mentions: whole.mentions }).episodes).toEqual(whole.episodes)
      for (const e of whole.episodes) {
        expect(e.last === undefined || e.first <= e.last).toBe(true)
        expect((e.to === undefined) === (e.last === undefined)).toBe(true)
      }
    }))
  })
})

describe('changing when it was', () => {
  const calendar = new Days(4)
  const dayOf = (n: Note) => calendar.of(n.at, n.off)
  const again = (notes: Note[], e: Episode, days?: { first: string; last?: string }, all: Mention[] = []) => {
    const changed = new Map(rewrite(e, days, dayOf, all).map((c) => [c.note, c.text]))
    return notes.map((n) => ({ ...n, text: changed.get(n) ?? n.text }))
  }
  it('rewrites every note it came from', () => {
    const notes = [note('2026-06-01', 'Bye +travel(start)'), note('2026-06-03', 'Rain here too +travel'), note('2026-06-05', 'Home again +travel(end)', 18)]
    const [e] = index(notes).episodes
    expect(again(notes, e, { first: '2026-06-01', last: '2026-06-02' }).map((n) => n.text)).toEqual(['Bye +travel(until 2026-06-02)', 'Rain here too', 'Home again'])
    expect(again(notes, e, { first: '2026-05-30' }).map((n) => n.text)).toEqual(['Bye +travel(since 2026-05-30)', 'Rain here too +travel', 'Home again +travel'])
    expect(again(notes, e).map((n) => n.text)).toEqual(['Bye', 'Rain here too', 'Home again'])
  })
  it('comes out as it was asked for', async () => {
    const day = fc.integer({ min: 0, max: 40 }).map((n) => addDays('2026-05-01', n))
    await fc.assert(fc.property(fc.array(fc.record({ d: day, raw: fc.constantFrom('', '(start)', '(end)', '(3)', '(7 days)') }), { minLength: 1, maxLength: 6 }), day, fc.integer({ min: 1, max: 9 }), (list, first, days) => {
      const notes = list.map((x) => note(x.d, `+x${x.raw}`))
      const mentions = notes.map((n) => ({ name: 'x', raw: tokens(n.text)[0].raw, note: n }))
      const all = episodesOf(mentions, calendar)
      fc.pre(all.length === 1)
      const last = addDays(first, days)
      const changed = again(notes, all[0], { first, last }, mentions)
      const now = episodesOf(changed.flatMap((n) => tokens(n.text).map((t) => ({ name: 'x', raw: t.raw, note: n }))), calendar)
      expect(now.map((e) => [e.first, e.last])).toEqual([[first, last]])
    }))
  })
})

it('knows how long it usually lasts, and how often', () => {
  const days = (first: string, n: number) => Array.from({ length: n }, (_, i) => addDays(first, i))
  const all = new Set([...days('2026-03-01', 5), ...days('2026-03-29', 5), ...days('2026-04-27', 4), ...days('2026-05-25', 5)])
  expect(rhythmOf(all)).toEqual({ times: 4, length: 5, every: 28 })
  expect(rhythmOf(new Set(days('2026-03-01', 5)))).toEqual({ times: 1 })
  expect(runs(all)).toHaveLength(4)
})
it('asks whether it still goes on, later each time', () => {
  const e = index([note('2026-06-01', '+sick(start)')]).episodes[0]
  expect(askAfter(e, undefined)).toBe('2026-06-08')
  expect(askAfter(e, 10)).toBe('2026-06-17')
  expect(askAfter(e, undefined, '2026-06-08')).toBe('2026-06-15')
  expect(askAfter(e, undefined, '2026-06-15')).toBe('2026-06-29')
  // What was said about the last time says nothing about this one.
  expect(askAfter(e, undefined, '2026-01-01')).toBe('2026-06-08')
})
it('covers its days', () => {
  const [e] = index([note('2026-06-01', '+x(3)')]).episodes
  expect(['2026-05-31', '2026-06-01', '2026-06-03', '2026-06-04'].map((d) => covers(e, d))).toEqual([false, true, true, false])
  expect(daysOf([e], '2026-06-02').size).toBe(2)
})
it('keeps cards when they come from another device', () => {
  const stamp = '000000001.0000.x'
  expect(isRow({ id: 'context:travel', kind: 'context', f: { label: 'Away' }, t: { label: stamp } })).toBe(true)
})

describe('what was different', () => {
  const seeds = Array.from({ length: 12 }, (_, i) => i + 1)
  const all = seeds.map((s) => demoIndex(90, s))
  it('finds the holiday in the stress, in most histories', () => {
    const found = all.filter((ix) => insights(ix).some((i) => i.id === 'during:holiday:stress'))
    expect(found.length / seeds.length).toBeGreaterThan(0.8)
    expect(insights(all[0]).find((i) => i.id === 'during:holiday:stress')?.text).toMatch(/^On days with “Holiday”, stress averages [\d.]+ rather than [\d.]+\.$/)
  })
  it('hardly ever finds anything about visitors', () => {
    expect(all.filter((ix) => insights(ix).some((i) => i.context === 'visitors')).length).toBeLessThanOrEqual(2)
  })
  it('says nothing about a thing that is only logged together with it', () => {
    const extra = Array.from({ length: 12 }, (_, i) => note(addDays(TODAY, -i * 5), '#plane +flying'))
    const ix = new Index([...all[0].notes, ...extra], all[0].spans, trackers, NOW)
    expect(findDuring(ix).some((x) => x.name === 'flying' && x.series.tag === 'plane')).toBe(false)
  })
  it('leaves out days that are like no others, if asked to, but still compares them', () => {
    const ix = new Index(all[0].notes, all[0].spans, trackers, NOW, 4, false, { cards: [{ name: 'holiday', label: 'Time off', apart: true }] })
    expect(ix.typical('stress').size).toBe(ix.daily('stress').size - [...ix.daily('stress').keys()].filter((d) => ix.during('holiday').has(d)).length)
    expect(ix.daily('stress')).toEqual(all[0].daily('stress'))
    expect(insights(ix).find((i) => i.id === 'during:holiday:stress')?.text).toContain('“Time off”')
  })
})

describe('where, and with whom', () => {
  const known = (name: string) => (name.toLowerCase() === 'disney world' ? 'disney_world' : undefined)
  it.each([
    ['+travel(to niagara falls, 5 days)', '+travel(5 days to @niagara_falls)', '5 days', ['niagara_falls']],
    ['+travel(niagara falls)', '+travel(@niagara_falls)', undefined, ['niagara_falls']],
    ['+travel(new york 5 days)', '+travel(5 days @new_york)', '5 days', ['new_york']],
    ['+fun(disney world 5 days)', '+fun(5 days @disney_world)', '5 days', ['disney_world']],
    ['+visitors(with mom and dad until friday)', '+visitors(until 2026-06-19 with @mom and @dad)', 'until 2026-06-19', ['mom', 'dad']],
    ['+travel(in @paris with @mom, until friday)', '+travel(until 2026-06-19 in @paris with @mom)', 'until 2026-06-19', ['paris', 'mom']],
    ['+holiday(from monday to friday in rome)', '+holiday(until 2026-06-19 in @rome)', 'until 2026-06-19', ['rome']],
    ['+sick(at home)', '+sick(at @home)', undefined, ['home']],
    ['+weather(rain and wind)', '+weather(rain and wind)', 'rain and wind', []],
    ['+travel(in june)', '+travel(in june)', 'in june', []],
    ['+travel(end)', '+travel(end)', 'end', []],
  ])('%s', (text, saved, time, nouns) => {
    const out = settleContexts(text, TODAY, known)
    const list = tokens(out)
    expect([out, timeIn(list[0]), nounsOf(out, list, 0)]).toEqual([saved, time, nouns])
    expect(settleContexts(out, TODAY, known)).toBe(out)
  })
  it('can follow in the sentence', () => {
    const of = (text: string) => nounsOf(text, tokens(text), 0)
    expect([of('+travel to @paris and @rome'), of('+travel(5 days) to the @lake'), of('+friends with @mom, then @bob'), of('+travel. Saw @bob')]).toEqual([['paris', 'rome'], ['lake'], ['mom'], []])
  })
  const stays = (notes: Note[]) => index(notes).episodes.map((e) => `${e.first.slice(5)}..${e.last?.slice(5) ?? ''} ${(e.with ?? []).map((x) => `${x.name} ${x.first.slice(8)}..${x.last?.slice(8) ?? ''}`).join(', ')}`.trim())
  it('is one trip through several places, one at a time', () => {
    const trip = [note('2026-06-01', '+travel(start to @paris)'), note('2026-06-04', '+travel(to @rome)'), note('2026-06-08', '+travel(end)', 20)]
    expect(stays(trip)).toEqual(['06-01..06-08 paris 01..03, rome 04..'])
    const [e] = index(trip).episodes
    expect(['2026-06-03', '2026-06-04', '2026-06-08'].map((d) => withOn(e, d))).toEqual([['paris'], ['rome'], ['rome']])
  })
  it('lets people come and go each by themselves', () => {
    const mom = note('2026-06-01', '+visitors(6 days with @mom)')
    expect(stays([mom, note('2026-06-02', '+visitors(2 days with @bob)')])).toEqual(['06-01..06-06 mom 01.., bob 02..03'])
    expect(stays([mom, note('2026-06-02', '+visitors(start with @bob)'), note('2026-06-04', '+visitors(end with @mom)')])).toEqual(['06-01.. mom 01..04, bob 02..'])
    expect(stays([mom, note('2026-06-03', '+visitors(end)', 18)])).toEqual(['06-01..06-03 mom 01..'])
    // Staying longer than was said at first.
    expect(stays([mom, note('2026-06-05', '+visitors(3 days)')])).toEqual(['06-01..06-07 mom 01..'])
  })
  it('is put in and taken out without touching the rest', () => {
    expect(changeNoun('Off +travel(5 days) and +travel', 'travel', 'rome', true)).toBe('Off +travel(5 days @rome) and +travel')
    expect(changeNoun('Off +travel(5 days to @rome with @mom) now', 'travel', 'rome', false)).toBe('Off +travel(5 days with @mom) now')
    expect(changeNoun('Off +travel to @new_york now', 'travel', 'new_york', false)).toBe('Off +travel to new york now')
  })
  it('keeps them when the days change', () => {
    const notes = [note('2026-06-01', 'Bye +travel(start to @paris)'), note('2026-06-04', '+travel(to @rome)')]
    const [e] = index(notes).episodes
    expect(rewrite(e, { first: '2026-06-01', last: '2026-06-09' }, (n) => index(notes).dayOf(n.at, n.off)).map((x) => x.text)).toEqual(['Bye +travel(until 2026-06-09 to @paris)'])
  })
  it('never has anyone there outside the stretch, whatever was written', async () => {
    const one = fc.tuple(fc.integer({ min: 0, max: 20 }), fc.constantFrom('', 'start', 'end', '3 days', 'yesterday', 'until 2026-06-12'), fc.subarray(['mom', 'office', 'bob', 'home']))
    await fc.assert(fc.property(fc.array(one, { maxLength: 8 }), (list) => {
      const ix = index(list.map(([d, raw, who]) => note(addDays('2026-05-28', d), `+x(${raw} ${who.map((w) => `@${w}`).join(' ')})`)))
      for (const e of ix.episodes) for (const x of e.with ?? []) {
        expect(x.first >= e.first && (x.last ?? x.first) >= x.first && (e.last === undefined || (x.last ?? x.first) <= e.last)).toBe(true)
      }
      // Nor twice on a day.
      for (const e of ix.episodes) for (const d of daysOf([e], TODAY)) expect(withOn(e, d)).toEqual([...new Set(withOn(e, d))])
    }), { numRuns: 400 })
  })
})

describe('what it does to reminders', () => {
  const nudge = { id: 'a', text: 'Go for a run', when: { kind: 'clock' as const, minute: 21 * 60 }, tag: 'run.long', since: 0, log: {} }
  const next = (cards: object[], ...notes: Note[]) => {
    const ix = index(notes, at(TODAY, 20), { cards: cards.map((c) => ({ name: 'holiday', label: 'Holiday', ...c })) })
    return upcoming(ix, [nudge], { aim: true, long: true, nudge: true }, ix.now, String).map((a) => new Date(a.at).toISOString().slice(0, 10))
  }
  it('says nothing until it is over', () => {
    const away = note(TODAY, '+holiday(3 days)')
    expect(next([], away)).toEqual([TODAY])
    expect(next([{ quiet: true }], away)).toEqual(['2026-06-18'])
    expect(next([{ hides: ['run'] }], away)).toEqual(['2026-06-18'])
    expect(next([{ hides: ['coffee'] }], away)).toEqual([TODAY])
    expect(next([{ quiet: true }], note(TODAY, '+holiday(start)'))).toEqual([])
    expect(next([{ quiet: true }], note(TODAY, '+holiday.beach(3 days)'))).toEqual(['2026-06-18'])
  })
  it('also not on Now', () => {
    const due = (cards: object[]) => isDue({ ...nudge, when: { kind: 'clock', minute: 19 * 60 + 30 } }, index([note(TODAY, '+holiday(3 days)')], at(TODAY, 20), { cards: cards.map((c) => ({ name: 'holiday', label: 'Holiday', ...c })) }))
    expect([due([]), due([{ quiet: true }])]).toEqual([true, false])
  })
})
