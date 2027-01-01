import { expect, test } from 'vitest'
import { periodAt, periods, progress, row, say } from '../../src/core/goals'
import { Index } from '../../src/core/index'
import { awards, daysWith, streakOf } from '../../src/core/streaks'
import { HOUR } from '../../src/core/time'
import type { Goal, Note, Span, Tracker } from '../../src/core/types'

const T = (day: string, hour = 12) => Date.parse(`${day}T00:00:00Z`) + hour * HOUR
const note = (day: string, text: string, hour = 12): Note => ({ id: `${day}${hour}${text}`, at: T(day, hour), off: 0, text })
const tracker = (tag: string, more: Partial<Tracker>): Tracker => ({ id: tag, tag, label: tag, emoji: '', colour: 'blue', type: 'tick', ...more })
const night = (id: string, from: number, to: number): Span => ({ id, tag: 'sleep', start: from, end: to, off: 0 })
const index = (notes: Note[], spans: Span[] = [], more: object = {}) =>
  new Index(notes, spans, [tracker('sleep', { type: 'timer' }), tracker('water', { type: 'value', unit: 'glasses' }), tracker('mood', { type: 'range', min: 1, max: 5 })], T('2026-05-14'), 0, false, more)
const goal = (f: Partial<Goal>): Goal => ({ id: 'g', of: 'water', what: 'total', is: 'gte', target: 6, per: 'day', order: 0, ...f })

test('a goal is reached as soon as it is, and a limit only holds when the day is over', () => {
  const ix = index([note('2026-05-11', '#water(7)'), note('2026-05-12', '#water(2)'), note('2026-05-13', '#mood(3)'), note('2026-05-14', '#water(4)')])
  expect(periods(ix, goal({}), 10).map((p) => p.state)).toEqual(['yes', 'no', 'no', 'open'])
  expect(periodAt(ix, goal({ target: 4 }), '2026-05-14').state).toBe('yes')
  expect(periods(ix, goal({ is: 'lte', target: 3 }), 10).map((p) => p.state)).toEqual(['no', 'yes', 'yes', 'no'])
  expect(periodAt(ix, goal({ is: 'lte' }), '2026-05-14').state).toBe('open')
  expect(periodAt(ix, goal({ is: 'eq', target: 4 }), '2026-05-14').state).toBe('open')
  expect(progress(goal({ target: 8 }), periodAt(ix, goal({}), '2026-05-14'))).toBe(0.5)
  // Nothing was noted at all, so nobody knows.
  expect(periodAt(ix, goal({}), '2026-05-01').state).toBe('none')
  // A mood can still change.
  expect(periodAt(ix, goal({ of: 'mood', target: 3 }), '2026-05-13').state).toBe('yes')
})
test('by week and month, with the first day of the week of the person', () => {
  const ix = index([note('2026-05-03', '#water(5) @sam'), note('2026-05-04', '#water(5) @sam'), note('2026-05-09', '#water(5) @sam')])
  const g = goal({ per: 'week', target: 10 })
  expect(periods(ix, g, 9, 1).map((p) => [p.from, p.value, p.state])).toEqual([['2026-04-27', 5, 'no'], ['2026-05-04', 10, 'yes'], ['2026-05-11', undefined, 'open']])
  expect(periods(ix, g, 9, 0).map((p) => [p.from, p.value])).toEqual([['2026-05-03', 15], ['2026-05-10', undefined]])
  expect(periodAt(ix, goal({ of: '@sam', what: 'times', per: 'month', target: 3 }), '2026-05-14')).toMatchObject({ value: 3, state: 'yes' })
})
test('time has goals too: long enough, and early enough on either side of midnight', () => {
  const ix = index([], [night('a', T('2026-05-11', 22.5), T('2026-05-12', 6)), night('b', T('2026-05-13', 0.5), T('2026-05-13', 6)), night('c', T('2026-05-13', 23), T('2026-05-14', 7))])
  expect(periods(ix, goal({ of: 'sleep', target: 7 * HOUR }), 5).map((p) => p.state)).toEqual(['yes', 'no', 'yes'])
  const early = goal({ of: 'sleep', what: 'start', is: 'lt', target: 23 * 60 })
  expect(periods(ix, early, 5).map((p) => p.state)).toEqual(['yes', 'no', 'no'])
  expect(periods(ix, { ...early, is: 'lte' }, 5).map((p) => p.state)).toEqual(['yes', 'no', 'yes'])
  expect(periods(ix, { ...early, target: 45 }, 5).map((p) => p.state)).toEqual(['yes', 'yes', 'yes'])
  expect(say(ix, early)).toBe('starts before 23:00')
  expect(say(ix, goal({ of: 'sleep', target: 7 * HOUR }))).toBe('at least 7 h a day')
})
test('a row goes on over what is open and over days that are kept apart', () => {
  const ill = { cards: [{ name: 'ill', label: 'Ill', apart: true }] }
  const notes = [note('2026-05-08', '#water(7)'), note('2026-05-09', '#water(7)'), note('2026-05-10', '+ill(2 days)'), note('2026-05-12', '#water(7)'), note('2026-05-13', '#water(7)'), note('2026-05-14', '#mood(3)')]
  expect(row(periods(index(notes, [], ill), goal({}), 30))).toEqual({ now: 4, best: 4 })
  expect(row(periods(index(notes), goal({}), 30))).toEqual({ now: 2, best: 2 })
  const ix = index(notes, [], ill)
  expect(streakOf(daysWith(ix, 'water'), ix.today, ix.away)).toMatchObject({ now: 4, best: 4, today: false, held: 2 })
  expect(streakOf(daysWith(ix, 'water'), ix.today)).toMatchObject({ now: 2, best: 2, held: 0 })
  expect(streakOf(['2026-05-01', '2026-05-02'], '2026-05-14')).toMatchObject({ now: 0, best: 2, until: '2026-05-02' })
  expect(streakOf([], '2026-05-14')).toEqual({ now: 0, best: 0, today: false, held: 0 })
})
test('awards have the day they were earned, and one more to come', () => {
  const ix = index([note('2024-05-01', 'hello'), note('2026-05-13', '#water(1) two words'), note('2026-05-14', '#water(1)')], [night('a', T('2026-05-12', 22), T('2026-05-13', 6)), { id: 'x', tag: 'work', start: T('2026-05-13', 1), end: T('2026-05-13', 13), off: 0 }])
  const by = new Map(awards(ix).map((a) => [a.id, a]))
  expect(by.get('row-1')!.day).toBe('2024-05-01')
  expect(by.get('row-2')!.day).toBe('2026-05-14')
  expect(by.get('row-7')).toMatchObject({ day: undefined, have: 2, need: 7 })
  expect([by.get('years-2')!.day, by.get('years-3')!.day, by.has('years-4')]).toEqual(['2026-05-02', undefined, false])
  expect(by.get('trackers-1')!.day).toBe('2026-05-13')
  expect([by.get('hours-10')!.day, by.get('hours-100')!.have]).toEqual(['2026-05-13', 12])
  expect(awards(index([])).filter((a) => a.day)).toEqual([])
})
