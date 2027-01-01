import { expect, test } from 'vitest'
import { Index } from '../../src/core/index'
import { addMonths, monthGrid, rangeOf, weekOf, windowOf } from '../../src/core/periods'
import { onThisDay, readQuery, remember, search } from '../../src/core/search'
import { byHour, moving, over, running, sourceOf, trend } from '../../src/core/source'
import { HOUR, MIN } from '../../src/core/time'
import type { Note, Span, Tracker } from '../../src/core/types'

const note = (id: string, day: string, text: string, hour = 12): Note => ({ id, at: Date.parse(`${day}T00:00:00Z`) + hour * HOUR, off: 0, text })
const tracker = (tag: string, more: Partial<Tracker>): Tracker => ({ id: tag, tag, label: tag, emoji: '', colour: 'blue', type: 'tick', ...more })
const index = (notes: Note[], spans: Span[] = [], trackers: Tracker[] = []) => new Index(notes, spans, trackers, Date.parse('2026-05-14T12:00:00Z'), 0)

test('weeks begin when someone says, and months are as long as they are', () => {
  // A Thursday.
  expect([1, 0, 6].map((s) => weekOf('2026-05-14', s))).toEqual(['2026-05-11', '2026-05-10', '2026-05-09'])
  expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
  expect(addMonths('2026-01-31', -2)).toBe('2025-11-30')
  expect(addMonths('2024-02-29', 12)).toBe('2025-02-28')
  const grid = monthGrid('2026-05-14')
  expect([grid.length, grid[0][0], grid.at(-1)!.at(-1)]).toEqual([5, '2026-04-27', '2026-05-31'])
  expect(monthGrid('2026-05-14', 0)[0][0]).toBe('2026-04-26')
  expect(rangeOf('last-week', '2026-05-14')).toEqual(['2026-05-04', '2026-05-10'])
  expect(rangeOf('last-7', '2026-05-14')).toEqual(['2026-05-08', '2026-05-14'])
  expect(rangeOf('last-month', '2026-03-31')).toEqual(['2026-02-01', '2026-02-28'])
})
test('a look at a time is whole, and the one before ends where it begins', () => {
  for (const look of ['day', 'week', 'month', 'year'] as const) {
    const [now, before] = [windowOf(look, '2026-05-14'), windowOf(look, '2026-05-14', 1)]
    expect(now.from <= '2026-05-14' && now.to >= '2026-05-14').toBe(true)
    expect(Date.parse(now.from) - Date.parse(before.to)).toBe(24 * HOUR)
  }
  expect(windowOf('quarter', '2026-05-14').buckets).toHaveLength(14)
  expect(windowOf('year', '2026-05-14').buckets.map((b) => b.to).slice(0, 2)).toEqual(['2026-01-31', '2026-02-28'])
})

test('anything can be looked back on as one number a day', () => {
  const ix = index([note('a', '2026-05-01', '#water(2) @sam'), note('b', '2026-05-01', '#water(3) #mood(4)'), note('c', '2026-05-02', '@sam.work #mood(2)'), note('d', '2026-05-03', '+ill(2 days)')], [], [tracker('water', { type: 'value' }), tracker('mood', { type: 'range', min: 1, max: 5 })])
  expect([...sourceOf(ix, 'water').days.values()]).toEqual([5, 0, 0])
  expect([...sourceOf(ix, '@sam').days.values()]).toEqual([1, 1, 0])
  expect(sourceOf(ix, '+ill').days.get('2026-05-04')).toBe(1)
  expect(over(sourceOf(ix, 'water'), '2026-05-01', '2026-05-31')).toBe(5)
  expect(over(sourceOf(ix, 'mood'), '2026-05-01', '2026-05-31')).toBe(3)
  expect(over(sourceOf(ix, 'mood'), '2026-06-01', '2026-06-30')).toBeUndefined()
})
test('a day by the hour shares time out over the hours it was in', () => {
  const start = Date.parse('2026-05-01T09:30:00Z')
  const ix = index([note('a', '2026-05-01', '#water(2)', 9), note('b', '2026-05-01', '#water(3)', 9)], [{ id: 's', tag: 'run', start, off: 0, end: start + 75 * MIN, endOff: 0 }], [tracker('run', { type: 'timer' }), tracker('water', { type: 'value' })])
  const hours = byHour(ix, 'run', '2026-05-01')
  expect(hours.flatMap((v, h) => (v ? [[h, v / MIN]] : []))).toEqual([[9, 30], [10, 45]])
  expect(byHour(ix, 'water', '2026-05-01')[9]).toBe(5)
})
test('averages, totals and trends leave out what is missing', () => {
  expect(moving([1, 2, 3, undefined, 5], 3)).toEqual([undefined, undefined, 2, undefined, undefined])
  expect(running([1, undefined, 2, undefined])).toEqual([1, 1, 3, undefined])
  expect(trend([1, undefined, 5, 7])!.at).toBeCloseTo(1)
  expect(trend([1, undefined, 5, 7])!.by).toBeCloseTo(2)
  expect(trend([1, 2])).toBeUndefined()
})

test('search finds names as what they are, and words as they stand', () => {
  const run = Date.parse('2026-05-03T09:00:00Z')
  const ix = index([note('a', '2026-05-01', 'Lunch with @Sam #run(2)'), note('b', '2026-05-02', '#run.long and lunch'), note('c', '2026-05-03', 'running late, #out(#run(1))'), note('d', '2026-05-04', '@sam +ill')], [{ id: 's', tag: 'run', start: run, off: 0, end: run + HOUR, endOff: 0 }], [tracker('run', { type: 'timer' })])
  const ids = (q: string, from?: string, to?: string) => search(ix, readQuery(q, from, to)).map((x) => (x.note ?? x.span)!.id)
  expect(ids('lunch')).toEqual(['b', 'a'])
  expect(ids('#run')).toEqual(['c', 's', 'b', 'a'])
  expect(ids('#run -late')).toEqual(['b', 'a'])
  expect(ids('@sam lunch')).toEqual(['a'])
  expect(ids('"with @sam"')).toEqual(['a'])
  expect(ids('', '2026-05-03', '2026-05-04')).toEqual(['d', 'c'])
  expect(ids('   ')).toEqual([])
  expect(remember(['a', 'B'], 'b ')).toEqual(['b', 'a'])
})
test('the same day before, but only where something was', () => {
  const ix = index([note('a', '2024-05-14', 'x'), note('b', '2025-05-14', 'y'), note('c', '2026-04-14', 'z'), note('d', '2025-11-13', 'no')])
  expect(onThisDay(ix, '2026-05-14', addMonths)).toEqual([{ day: '2026-04-14', months: 1 }, { day: '2025-05-14', months: 12 }, { day: '2024-05-14', months: 24 }])
})
