import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { oneOf, rises, wayOf, type Way } from '../../src/core/adding'
import { Index } from '../../src/core/index'
import { insights, series } from '../../src/core/insights'
import { addDays, dayBegins, HOUR, offsetAt } from '../../src/core/time'
import type { Note, Tracker } from '../../src/core/types'

const TODAY = '2026-06-15'
let n = 0
const note = (day: string, text: string, hour = 12): Note => {
  const at = dayBegins(day, 0) + hour * HOUR
  return { id: `n${n++}`, at, off: offsetAt(at), text }
}
const tracker = (tag: string, f: Partial<Tracker> = {}): Tracker => ({ id: tag, tag, label: tag, emoji: '•', colour: 'blue', type: 'value', ...f })
const index = (notes: Note[], ...trackers: Tracker[]) => new Index(notes, [], trackers, dayBegins(TODAY, 0) + 20 * HOUR)
const days = (ix: Index, tag: string) => Object.fromEntries([...ix.daily(tag)].sort().map(([d, v]) => [d.slice(5), v]))

describe('how several values become one', () => {
  const some = () => [note('2026-06-10', '#x(5)', 8), note('2026-06-10', '#x(9)', 12), note('2026-06-10', '#x(7)', 18), note('2026-06-12', '#x(4)')]
  it.each<[Way, Record<string, number>]>([
    ['sum', { '06-10': 21, '06-12': 4 }], ['mean', { '06-10': 7, '06-12': 4 }], ['last', { '06-10': 7, '06-12': 4 }],
    ['max', { '06-10': 9, '06-12': 4 }], ['min', { '06-10': 5, '06-12': 4 }],
  ])('%s', (math, want) => expect(days(index(some(), tracker('x', { math })), 'x')).toEqual(want))
  it('has a 0 only where things add up', () => {
    const notes = [note('2026-06-10', '#x(5)'), note('2026-06-11', 'Nothing')]
    expect(days(index(notes, tracker('x')), 'x')).toEqual({ '06-10': 5, '06-11': 0 })
    expect(days(index(notes, tracker('x', { math: 'last' })), 'x')).toEqual({ '06-10': 5 })
  })
  it('is known for common things, until someone says otherwise', () => {
    const way = (tag: string, f: Partial<Tracker> = {}) => wayOf(tracker(tag, f))
    expect([way('weight'), way('me.body_weight'), way('bank_balance'), way('odometer'), way('power_meter'), way('pulse'), way('fever'), way('water'), way('pages'), way('kilometer')]).toEqual(['last', 'last', 'last', 'rise', 'rise', 'mean', 'mean', 'sum', 'sum', 'sum'])
    expect([way('x', { unit: '°C' }), way('x', { unit: 'kg' }), way('weight', { math: 'sum' }), way('weight', { type: 'tick' }), way('mood', { type: 'range' })]).toEqual(['mean', 'sum', 'sum', 'sum', 'mean'])
  })
  it('also works for what was never set up', () => {
    const ix = index([note('2026-06-10', '#weight(71.5kg)', 8), note('2026-06-10', '#weight(71kg)', 20), note('2026-06-11', 'A day'), note('2026-06-12', 'Forgot the number #weight')])
    expect(days(ix, 'weight')).toEqual({ '06-10': 71 })
    expect(ix.unit('weight')).toBe('kg')
  })
})

describe('a meter', () => {
  const meter = tracker('odometer', { unit: 'km' })
  it('counts how far it went up, also twice a day', () => {
    const ix = index([note('2026-06-10', '#odometer(1000)'), note('2026-06-11', '#odometer(1030)', 9), note('2026-06-11', '#odometer(1050)', 19), note('2026-06-12', '#odometer(1050)')], meter)
    expect(days(ix, 'odometer')).toEqual({ '06-11': 50, '06-12': 0 })
    expect(ix.usual('odometer')).toBe(1050)
  })
  it('shares out what it did while nobody looked, and compares nothing with those days', () => {
    const ix = index([note('2026-06-08', '#odometer(100)'), note('2026-06-09', '#odometer(110)'), note('2026-06-13', '#odometer(150)')], meter)
    expect(days(ix, 'odometer')).toEqual({ '06-09': 10, '06-10': 10, '06-11': 10, '06-12': 10, '06-13': 10 })
    expect([...ix.spread('odometer')].sort()).toEqual(['2026-06-10', '2026-06-11', '2026-06-12', '2026-06-13'])
    expect([...ix.typical('odometer').keys()]).toEqual(['2026-06-09'])
  })
  it('begins again when it was set back, as step counters are at night', () => {
    const ix = index([note('2026-06-10', '#x(3000)', 9), note('2026-06-10', '#x(8000)', 20), note('2026-06-11', '#x(2000)')], tracker('x', { math: 'rise' }))
    expect(days(ix, 'x')).toEqual({ '06-10': 5000, '06-11': 2000 })
  })
  it('is read each by itself, and the shorter name adds them up', () => {
    const ix = index([note('2026-06-10', '#meter.gas(100) #meter.power(5000)'), note('2026-06-11', '#meter.power(5010) #meter.gas(103)')])
    expect([days(ix, 'meter.gas'), days(ix, 'meter')]).toEqual([{ '06-11': 3 }, { '06-11': 13 }])
  })
  it('loses nothing, however the readings fall', async () => {
    await fc.assert(fc.property(fc.array(fc.tuple(fc.nat({ max: 20 }), fc.nat({ max: 500 })), { minLength: 1, maxLength: 20 }), (steps) => {
      let day = '2026-01-01'
      let value = 1000
      const list = steps.map(([d, by]) => ({ day: (day = addDays(day, d)), value: (value += by) }))
      const total = [...rises(list).days.values()].reduce((a, b) => a + b, 0)
      expect(total).toBeCloseTo(list.at(-1)!.value - list[0].value, 6)
    }))
  })
})

it('takes the extremes and the middle of any numbers', async () => {
  await fc.assert(fc.property(fc.array(fc.integer({ min: -1000, max: 1000 }), { minLength: 1 }), (v) => {
    expect(oneOf('min', v)).toBeLessThanOrEqual(oneOf('mean', v) + 1e-9)
    expect(oneOf('max', v)).toBeGreaterThanOrEqual(oneOf('mean', v) - 1e-9)
    expect(v).toContain(oneOf('last', v))
  }))
})

describe('what is said about something with a level', () => {
  const weights = (now: number) => Array.from({ length: 35 }, (_, i) => note(addDays(TODAY, i - 34), `#weight(${(72 + ((i * 7) % 5) / 10 - (i > 27 ? now : 0)).toFixed(1)}kg)`))
  it('says that it moved, and by how much', () => {
    const found = insights(index(weights(1.5))).filter((i) => i.id === 'lately:weight')
    expect(found.map((i) => i.text)).toEqual(['weight was around 70.7 kg this past week, 1.5 kg less than in the weeks before.'])
  })
  it('is quiet when it did not', () => expect(insights(index(weights(0))).filter((i) => i.id === 'lately:weight')).toEqual([]))
  it('is compared by its level', () => expect(series(index(weights(0))).find((s) => s.tag === 'weight')?.days.get(TODAY)).toBeCloseTo(72.3))
})
