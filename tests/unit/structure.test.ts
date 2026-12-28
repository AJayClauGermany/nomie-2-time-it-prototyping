import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { Index } from '../../src/core/index'
import { guess } from '../../src/core/nouns'
import { placed, readStop, wordFor } from '../../src/core/stops'
import { due, isTime, shownTab } from '../../src/core/tabs'
import { below, lineOf, takesAfter } from '../../src/core/tree'
import type { Board, Note, Tracker } from '../../src/core/types'
import { amount, convert, densityOf, unitOf } from '../../src/core/units'

const HOUR = 3_600_000
const NOW = new Date('2026-06-15T18:00').getTime()
const tracker = (tag: string, f: Partial<Tracker> = {}): Tracker => ({ id: tag, tag, label: tag, emoji: '•', colour: 'blue', type: 'value', ...f })
const index = (trackers: Tracker[], ...texts: (string | Partial<Note>)[]) =>
  new Index(texts.map((t, i) => ({ id: `n${i}`, at: NOW - HOUR + i * 1000, off: 120, text: '', ...(typeof t === 'string' ? { text: t } : t) })), [], trackers, NOW)
const total = (ix: Index, tag: string) => ix.daily(tag).get(ix.today)

describe('units', () => {
  it.each([
    [12, 'oz', 'g', undefined, 340.194], [100, 'grams', 'oz', undefined, 3.527], [1, 'lb', 'kg', undefined, 0.4536],
    [12, 'oz', 'ml', undefined, 354.88], [12, 'fl oz', 'ml', undefined, 354.88], [355, 'ml', 'oz', undefined, 12.004],
    [300, 'g', 'ml', 1, 300], [250, 'ml', 'g', 1.03, 257.5], [2, 'cups', 'l', undefined, 0.48], [5, 'miles', 'km', undefined, 8.047], [98.6, '°F', '°C', undefined, 37], [200, 'calories', 'kJ', undefined, 836.8],
  ])('%s %s is so many %s', (n, from, to, density, want) => expect(convert(n, from, to, { density })).toBeCloseTo(want, 2))
  it('never makes up a way that does not exist', () => {
    for (const [a, b] of [['g', 'ml'], ['kg', 'km'], ['slices', 'g'], ['$', 'g'], ['h', 'ml']]) expect(convert(1, a, b)).toBeNull()
  })
  it('knows what a person said a slice is, even in another unit', () => {
    const sizes = [{ name: 'slice', n: 20, unit: 'g' }, { name: 'mug', n: 2, unit: 'cups' }, { name: 'loop', n: 1, unit: 'pool' }, { name: 'pool', n: 1, unit: 'loop' }]
    expect(convert(3, 'slices', 'oz', { sizes })).toBeCloseTo(2.116, 3)
    expect(convert(480, 'ml', 'mugs', { sizes })).toBeCloseTo(1)
    expect(convert(1, 'loop', 'g', { sizes })).toBeNull()
  })
  it('gives the same back, whatever the way', () => {
    const units = fc.constantFrom('g', 'mg', 'kg', 'oz', 'lb', 'ml', 'l', 'cup', 'floz', 'gal')
    fc.assert(fc.property(fc.double({ min: 0.01, max: 1e5, noNaN: true }), units, units, (n, a, b) => {
      const there = convert(n, a, b, { density: 1.1 })!
      expect(convert(there, b, a, { density: 1.1 })! / n).toBeCloseTo(1, 9)
    }))
  })
  it('spells them one way, and writes them as people do', () => {
    expect(['Ounces', 'slices', 'glass', 'glasses', 'Fl. Oz', 'l', 'kg', 'inches'].map(unitOf)).toEqual(['oz', 'slice', 'glass', 'glass', 'floz', 'l', 'kg', 'in'])
    expect([amount(12, '$'), amount(2.505, 'floz'), amount(3)]).toEqual(['$12', '2.51 fl oz', '3'])
    expect([densityOf('drink.oat_milk'), densityOf('water'), densityOf('constructor'), densityOf('sandwich')]).toEqual([1.03, 1, undefined, undefined])
  })
})

describe('values in the unit of their tracker', () => {
  it('adds up what was written in different ones', () => {
    expect(total(index([tracker('water', { unit: 'ml' })], '#water(250)', '#water(12oz)', '#water(300g)', '#water(1 cup)'), 'water')).toBeCloseTo(1144.88, 1)
  })
  it('leaves out what cannot be converted instead of adding apples to pears', () => {
    expect(total(index([tracker('weight', { unit: 'kg' })], '#weight(5)', '#weight(3 km)'), 'weight')).toBe(5)
  })
  it('takes the first unit it sees where none was set', () => {
    const ix = index([], '#grounds(18g)', '#grounds(1oz)')
    expect([total(ix, 'grounds'), ix.unit('grounds')]).toEqual([expect.closeTo(46.35, 2), 'g'])
  })
  it('counts one coffee of 250 ml as one, but two cups as two', () => {
    expect(total(index([tracker('coffee', { type: 'tick' })], '#coffee(250ml)', '#coffee(2 cups)', '#coffee'), 'coffee')).toBe(4)
  })
  it('reads metres where metres are meant', () => {
    expect(total(index([tracker('walk', { unit: 'km' })], '#walk(500m)'), 'walk')).toBe(0.5)
  })
  it('still knows what old numbers meant after the unit was changed', () => {
    expect(total(index([tracker('water', { unit: 'l', was: [{ until: NOW - HOUR + 500, unit: 'ml' }] })], '#water(500)', '#water(2)'), 'water')).toBe(2.5)
  })
})

describe('kinds of things', () => {
  const chips = tracker('chips', { type: 'tick', emoji: '🥔' })
  it('count for everything above them', () => {
    const ix = index([chips], '#chips.lays.cool_ranch', '#chips.lays', '#chips(2)')
    expect(['chips', 'chips.lays', 'chips.lays.cool_ranch'].map((t) => total(ix, t))).toEqual([4, 2, 1])
  })
  it('take after what is above them', () => {
    expect(takesAfter(new Map([['chips', chips]]), 'chips.lays.cool_ranch')).toMatchObject({ emoji: '🥔', type: 'tick', label: 'Cool ranch' })
    expect(takesAfter(new Map([['chips', chips]]), 'crisps')).toBeUndefined()
  })
  it('are found one level at a time', () => {
    expect(lineOf('a.b.c')).toEqual(['a.b.c', 'a.b', 'a'])
    expect(below('chips', ['chips.lays.cool_ranch', 'chips.lays', 'chips', 'chipsy.x', 'chips.pringles'])).toEqual(['chips.lays', 'chips.pringles'])
  })
})

describe('things made of others', () => {
  const coffee = tracker('coffee', { type: 'tick', parts: ['grounds', 'water'], gives: [{ tag: 'caffeine', formula: 'grounds * 10' }], lasts: 4 * HOUR })
  const all = [coffee, tracker('grounds', { unit: 'g' }), tracker('water', { unit: 'ml' }), tracker('caffeine', { unit: 'mg' })]
  it('count themselves, their parts and what follows from them', () => {
    const ix = index(all, '#coffee(#grounds(18g) #water(300g))', '#coffee.espresso(#grounds.arabica(0.5oz))')
    expect(['coffee', 'grounds', 'water'].map((t) => total(ix, t))).toEqual([2, expect.closeTo(32.17, 2), 300])
    expect(total(ix, 'caffeine')).toBeCloseTo(321.7, 1)
    expect(ix.of('caffeine')[0].estimate).toBe(true)
  })
  it('say nothing about caffeine when nobody said how much coffee', () => {
    expect(index(all, '#coffee').of('caffeine')).toEqual([])
  })
  it('are not counted again when someone goes on with the same one', () => {
    const ix = index(all, '#coffee(#grounds(18g))', { text: '#coffee', more: 'n0' }, { text: '#coffee', more: 'was deleted' })
    expect([total(ix, 'coffee'), total(ix, 'caffeine'), ix.of('coffee').length]).toEqual([2, 180, 3])
  })
  it('can keep their parts to themselves, and still work with them', () => {
    const ix = index([{ ...coffee, apart: true }, ...all.slice(1)], '#coffee(#grounds(18g) #water(300g))')
    expect([total(ix, 'water'), total(ix, 'caffeine')]).toEqual([undefined, 180])
  })
})

describe('words along a scale', () => {
  const rested = { type: 'range' as const, min: 1, max: 5, step: 1, minLabel: 'Drained', maxLabel: 'Rested', stops: [readStop('50%', 'Half-rested')!, readStop('4', 'Good')!] }
  it('stand at a value or at a share of it', () => {
    expect(placed(rested).map((s) => [s.label, s.value, s.share])).toEqual([['Half-rested', 3, 0.5], ['Good', 4, 0.75]])
    // Only the share moves when the scale gets longer.
    expect(placed({ ...rested, max: 9 }).map((s) => s.value)).toEqual([4, 5])
    expect(placed({ ...rested, max: 3 }).map((s) => s.label)).toEqual(['Half-rested'])
  })
  it('say what a number means', () => {
    expect([1, 2, 3, 4, 5].map((n) => wordFor(rested, n))).toEqual(['Drained', undefined, 'Half-rested', 'Good', 'Rested'])
  })
  it('are refused if they make no sense', () => {
    expect([readStop('150%', 'x'), readStop('half', 'x'), readStop('3', ' ')]).toEqual([undefined, undefined, undefined])
  })
})

describe('tabs with a time', () => {
  const tab = (id: string, hours?: Board['hours'], order = 0): Board => ({ id, name: id, order, tiles: [], ...(hours ? { hours } : {}) })
  const main = tab('main')
  const morning = tab('morning', { from: 6 * 60, until: 10 * 60, open: true }, 1)
  const night = tab('night', { from: 22 * 60, until: 2 * 60, days: [5], open: true }, 2)
  const all = [main, morning, night]
  it('know their time, also past midnight and on some days only', () => {
    expect([[23 * 60, 5], [60, 6], [60, 5], [23 * 60, 6], [180, 6]].map(([m, d]) => isTime(night, m, d))).toEqual([true, true, false, false, false])
    expect([359, 360, 599, 600].map((m) => isTime(morning, m, 1))).toEqual([false, true, true, false])
  })
  it('come to the front only if they were asked to, the shortest first', () => {
    expect(due([tab('x', { from: 0, until: 1439 })], 500, 1)).toBeUndefined()
    expect(due([morning, tab('run', { from: 420, until: 450, open: true })], 430, 1)?.id).toBe('run')
  })
  it('leave alone what someone opened by hand, until the next one begins', () => {
    const at = (picked: Parameters<typeof shownTab>[1], minute: number, day = 1) => shownTab(all, picked, minute, day, (day * 1440 + minute) * 60_000)?.id
    const hand = (id: string, minute: number, day = 1) => ({ id, at: (day * 1440 + minute) * 60_000 })
    expect([at(null, 420), at(null, 700)]).toEqual(['morning', 'main'])
    expect(at(hand('main', 425), 430)).toBe('main')
    // The same tab again a day later is a new beginning.
    expect(at(hand('main', 425), 430, 2)).toBe('morning')
    expect(at(hand('main', 425, 5), 23 * 60, 5)).toBe('night')
    expect(at(hand('night', 100), 700)).toBe('night')
    expect(at(hand('gone', 100), 700)).toBe('main')
  })
  it('give way to the one for what goes on, until someone opens another', () => {
    const at = (since: number, picked?: number) => shownTab(all, picked === undefined ? null : { id: 'main', at: picked * 60_000 }, 430, 1, 1870 * 60_000, { id: 'night', since: since * 60_000 })?.id
    expect([at(500), at(500, 400), at(500, 600)]).toEqual(['night', 'night', 'main'])
  })
})

it('guesses whether an @ is someone or somewhere', () => {
  expect([guess('mom'), guess('office'), guess('home.kitchen'), guess('sam', ['Lunch with @sam']), guess('arcaplanet', ['Went to @arcaplanet'])]).toEqual(['person', 'place', 'place', 'person', 'place'])
  expect([guess('niagara_falls'), guess('rome', ['+travel(5 days @rome)']), guess('rome', ['+travel(5 days) @rome']), guess('sam', ['+travel(with @sam)']), guess('sam', ['+travel(5 days) with @sam'])]).toEqual(['place', 'place', 'place', 'person', 'person'])
})
