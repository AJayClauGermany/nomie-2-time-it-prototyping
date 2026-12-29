import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { giveOfDay, loosely, reach, through, written } from '../../src/core/about'
import { spellOut, split } from '../../src/core/brackets'
import { readMarkdown, toCsv, toMarkdown } from '../../src/core/export'
import { Gate } from '../../src/core/gate'
import { Index } from '../../src/core/index'
import { showDay } from '../../src/core/insights'
import { readValue } from '../../src/core/text'
import { HOUR, human, MIN } from '../../src/core/time'
import type { Span, Tracker } from '../../src/core/types'
import { giveOf, worth } from '../../src/core/worth'

const NOW = new Date('2026-06-15T18:00').getTime()
const tracker = (tag: string, f: Partial<Tracker> = {}): Tracker => ({ id: tag, tag, label: tag, emoji: '•', colour: 'blue', type: 'value', ...f })
const all = [
  tracker('calories', { unit: 'kcal' }), tracker('coffee', { type: 'tick', parts: ['grounds'], gives: [{ tag: 'caffeine', formula: 'grounds * 10' }] }), tracker('grounds', { unit: 'g' }),
  tracker('caffeine', { unit: 'mg' }), tracker('run', { type: 'timer', ask: { end: ['distance'] } }), tracker('distance', { unit: 'km' }), tracker('pain', { type: 'range', min: 1, max: 5 }), tracker('left', { formula: '2000 - calories', unit: 'kcal' }),
]
const span = (f: Partial<Span> = {}): Span => ({ id: 's', tag: 'run', start: NOW - HOUR, off: 120, end: NOW - 25 * MIN, endOff: 120, ...f })
const index = (texts: string[], spans: Span[] = []) => new Index(texts.map((text, i) => ({ id: `n${i}`, at: NOW - HOUR + i * 1000, off: 120, text })), spans, all, NOW)
const by = (ix: Index, tag: string) => ix.giveOf(tag).get(ix.today)
const world = { tracker: (tag: string) => all.find((t) => t.tag === tag) }

describe('reading', () => {
  it.each([
    ['200-300g', 250, 50], ['200 to 300', 250, 50], ['$10-12', 11, 1], ['0.5–1', 0.75, 0.25], ['-2 to 3', 0.5, 2.5], ['300±50', 300, 50], ['300 ± 50 g', 300, 50], ['300g +/- 50', 300, 50], ['~300', 300, undefined], ['3x2-4', 9, 3],
  ])('%s is %d, give or take %d', (raw, n, by) => {
    const v = readValue(raw)
    expect(v).toMatchObject({ kind: 'number', n, about: true })
    expect('by' in v ? v.by : undefined).toBe(by)
  })
  it.each([['30-40min', 35, 5], ['1-2h', 90, 30], ['1h 10m ± 10m', 70, 10], ['35±5 min', 35, 5]])('%s is %d minutes, give or take %d', (raw, n, by) => expect(readValue(raw)).toEqual({ kind: 'length', ms: n * MIN, about: true, by: by * MIN }))
  it('leaves alone what is exact, and what is a time of day', () => {
    for (const raw of ['35m', '3', '7:10-7:45', '10pm-6am', '12-2', '2026-01-02']) expect(readValue(raw)).not.toHaveProperty('about')
  })
  it('reads what is written for a slider as the same again', () => {
    fc.assert(fc.property(fc.integer({ min: -500, max: 5000 }), fc.integer({ min: 1, max: 900 }), fc.constantFrom('', 'g', 'kcal'), (low, wide, unit) => {
      const [n, half] = [low + wide / 2, wide / 2]
      expect(readValue(written(n, half, unit))).toMatchObject({ n, by: half })
    }))
  })
})

describe('in the unit of its tracker', () => {
  const give = (raw: string, tag: string) => { const v = readValue(raw), t = world.tracker(tag); return [worth(v, raw, t), giveOf(v, raw, t)] }
  it('is converted like the value', () => {
    expect(give('1-2kg', 'grounds')).toEqual([1500, 500])
    expect(give('30-40', 'run')).toEqual([35 * MIN, 5 * MIN])
    // "m" is metres where distances are asked for.
    expect(give('200-300m', 'distance')).toEqual([0.25, 0.05])
    expect(give('~300', 'calories')).toEqual([300, 60])
    expect(give('300', 'calories')).toEqual([300, undefined])
  })
  it('survives being spelled out, also among others in one bracket', () => {
    expect(spellOut('#run(30-40min) #run(~35m) #pain(2-3)', world)).toBe('#run(30-40min) #run(~35m) #pain(2-3)')
    expect(split('4-5km 30-40min', world.tracker('run')!, world)).toEqual({ own: '30-40min', parts: [{ tag: 'distance', text: '4-5km' }], left: [] })
    expect(split('5km 35min±5', world.tracker('run')!, world)).toEqual({ own: '35min±5', parts: [{ tag: 'distance', text: '5km' }], left: [] })
  })
})

describe('a day', () => {
  it('is less far off than all of it in the same direction would be', () => {
    const ix = index(['#calories(400-600)', '#calories(400-600)', '#calories(400-600)', '#calories(100)'])
    expect(ix.daily('calories').get(ix.today)).toBe(1600)
    expect(by(ix, 'calories')).toBeCloseTo(173.2, 1)
    expect(showDay(ix, 'calories', ix.today)).toBe('1430 to 1770 kcal')
  })
  it('that is exact says nothing else', () => {
    const ix = index(['#calories(400)', '#calories(100)'])
    expect(ix.giveOf('calories').size).toBe(0)
    expect(showDay(ix, 'calories', ix.today)).toBe('500 kcal')
  })
  it('carries it on to what is worked out from it', () => {
    const ix = index(['#coffee(#grounds(16-20g))', '#calories(400-600)'])
    expect([ix.of('caffeine')[0].value, ix.of('caffeine')[0].by]).toEqual([180, 20])
    expect([ix.daily('left').get(ix.today), by(ix, 'left')]).toEqual([1500, 100])
  })
  it('has it for stretches of time too, but not while they run', () => {
    expect(by(index([], [span({ about: 5 * MIN })]), 'run')).toBe(5 * MIN)
    expect(by(index([], [span({ about: true })]), 'run')).toBe(7 * MIN)
    // Its ends were moved closer together afterwards.
    expect(by(index([], [span({ about: 3 * HOUR })]), 'run')).toBe(35 * MIN)
    expect(by(index([], [span({ about: true, end: undefined })]), 'run')).toBeUndefined()
  })
  it('of several is put together by how they add up', () => {
    const list = [{ value: 10, by: 3 }, { value: 9, by: 4 }]
    expect((['sum', 'mean', 'last', 'max', 'min'] as const).map((w) => giveOfDay(w, list))).toEqual([5, 2.5, 4, 3, 4])
    expect(giveOfDay('sum', [{ value: 1 }])).toBeUndefined()
  })
  it('works through a formula, wherever something stands in it', () => {
    const work = (get: (n: string) => number | null) => 100 / get('a')! + get('b')!
    expect(through(work, (n) => ({ a: 10, b: 1 })[n]!, () => undefined)).toBeUndefined()
    expect(through(work, (n) => ({ a: 10, b: 1 })[n]!, (n) => ({ b: 2 })[n])).toBe(2)
  })
})

it('is said the way people say it', () => {
  expect([loosely(human, 35 * MIN, undefined), loosely(human, 35 * MIN, true), loosely(human, 35 * MIN, 5 * MIN), loosely(human, 80 * MIN, 10 * MIN)]).toEqual(['35 min', 'about 35 min', '30 to 40 min', '1 h 10 min to 1 h 30 min'])
  expect(reach(1500, 173.2)).toEqual([1330, 1670])
})

describe('leaving the app', () => {
  it('Markdown keeps it, and brings it back', () => {
    for (const about of [true, 5 * MIN, 150_000, undefined] as const) {
      const [[day, md]] = [...toMarkdown(index([], [span({ about })]))]
      expect(readMarkdown(day, md).spans[0].about).toBe(about)
    }
  })
  it('CSV has two more columns, only for what needs them', () => {
    const csv = toCsv(index(['#calories(400-600) #grounds(5)'])).split('\r\n')
    expect(csv.slice(0, 2)).toEqual(['date,calories,calories_low,calories_high,grounds', '2026-06-15,500,400,600,5'])
  })
  it('an assistant can ask for it', () => {
    const ix = index(['#calories(400-600)'], [span({ about: 6 * MIN })])
    const g = new Gate({ who: 'x', reads: ['calories', 'run'], writes: [], words: false, people: false }, () => ix, {} as never)
    expect(g.call('daily_totals', { tag: 'calories' })).toEqual({ '2026-06-15': 500 })
    expect(g.call('daily_ranges', { tag: 'calories' })).toEqual({ '2026-06-15': [400, 600] })
    expect(g.call('time_spans', { tag: 'run' })).toMatchObject([{ hours: 0.58, hours_off: 0.1 }])
  })
})
