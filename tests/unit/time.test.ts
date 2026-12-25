import { describe, expect, it } from 'vitest'
import { gaps, life, closeness } from '../../src/core/span'
import { clock, dayBegins, dayOf, hms, HOUR, human, meanMinute, medianMinute, MIN, minuteOf, offsetAt, parseLength } from '../../src/core/time'
import type { Mark, Note, Span } from '../../src/core/types'

// The tests run in Europe/Berlin, which changes its clocks.
const at = (s: string) => new Date(s).getTime()
const span = (start: string, end?: string): Span => ({ id: 's', tag: 'x', start: at(start), off: offsetAt(at(start)), ...(end ? { end: at(end), endOff: offsetAt(at(end)) } : {}) })
const mark = (when: string, m?: Mark, text = ''): Note => ({ id: when + m, at: at(when), off: 0, text, span: 's', ...(m ? { mark: m } : {}) })

describe('days', () => {
  it('count a late evening as the evening, and a night for the morning', () => {
    expect(dayOf(at('2026-03-10T01:30'))).toBe('2026-03-09')
    expect(dayOf(at('2026-03-10T07:00'))).toBe('2026-03-10')
  })
  it('are 23 and 25 hours long when the clocks change', () => {
    expect((dayBegins('2026-03-29', 0) - dayBegins('2026-03-28', 0)) / HOUR).toBe(24)
    expect((dayBegins('2026-03-30', 0) - dayBegins('2026-03-29', 0)) / HOUR).toBe(23)
    expect((dayBegins('2026-10-26', 0) - dayBegins('2026-10-25', 0)) / HOUR).toBe(25)
  })
  it('stay where they were after travelling', () => {
    // 7:00 in Tokyo, looked at from Berlin.
    const ms = Date.parse('2026-05-01T07:00:00+09:00')
    expect(clock(minuteOf(ms, 540))).toBe('07:00')
    expect(dayOf(ms, 540)).toBe('2026-05-01')
    expect(dayOf(ms, 120)).toBe('2026-04-30')
  })
  it('a night over a clock change has its real length', () => {
    const l = life(span('2026-03-28T23:00', '2026-03-29T07:00'), [], 0)
    expect(human(l.active)).toBe('7 h')
  })
})

describe('clock times', () => {
  it('average across midnight', () => {
    expect(clock(meanMinute([23 * 60 + 50, 10]))).toBe('00:00')
    expect(clock(medianMinute([23 * 60, 23 * 60 + 30, 30]))).toBe('23:30')
  })
  it('read and write lengths', () => {
    expect([0, 59_999, 3_909_000].map((x) => hms(x))).toEqual(['0:00', '0:59', '1:05:09'])
    expect(['7:45', '1h 5m', '90', '45 min', '1.5h', 'x', ''].map(parseLength)).toEqual([465 * MIN, 65 * MIN, 90 * MIN, 45 * MIN, 90 * MIN, null, null])
  })
})

describe('a stopwatch', () => {
  const s = span('2026-05-01T10:00', '2026-05-01T11:00')
  it('takes pauses out of the total and of the laps', () => {
    const l = life(s, [mark('2026-05-01T10:10', 'lap'), mark('2026-05-01T10:15', 'pause'), mark('2026-05-01T10:25', 'resume'), mark('2026-05-01T10:40', 'lap')], 0)
    expect(human(l.active)).toBe('50 min')
    expect(l.laps.map((x) => human(x.active))).toEqual(['10 min', '20 min'])
    expect(human(l.current.active)).toBe('20 min')
  })
  it('ignores marks that repeat, are out of order or fall outside', () => {
    const notes = [mark('2026-05-01T10:25', 'resume'), mark('2026-05-01T10:15', 'pause'), mark('2026-05-01T10:16', 'pause'), mark('2026-05-01T10:30', 'resume'), mark('2026-05-01T12:00', 'lap')]
    const l = life(s, notes, 0)
    expect(human(l.active)).toBe('50 min')
    expect(l.laps).toEqual([])
  })
  it('stands still while it is paused', () => {
    const open = span('2026-05-01T10:00')
    const notes = [mark('2026-05-01T10:15', 'pause')]
    for (const now of ['2026-05-01T10:20', '2026-05-03T10:20']) {
      const l = life(open, notes, at(now))
      expect(l.isPaused).toBe(true)
      expect(human(l.active)).toBe('15 min')
    }
  })
  it('never runs backwards when the device’s time was changed', () => {
    expect(life(span('2026-05-01T10:00'), [], at('2026-05-01T09:00')).active).toBe(0)
  })
})

it('a note is close to a span when it was written during or just after it', () => {
  const night = span('2026-05-01T23:00', '2026-05-02T07:00')
  const note = (when: string, more = {}) => ({ id: when, at: at(when), off: 0, text: '', ...more })
  expect(closeness(note('2026-05-02T03:00'), night)).toBe('during')
  expect(closeness(note('2026-05-02T07:20'), night)).toBe('after')
  expect(closeness(note('2026-05-01T22:40'), night)).toBe('before')
  expect(closeness(note('2026-05-02T09:00'), night)).toBeNull()
  expect(closeness(note('2026-05-02T03:00', { span: 'other' }), night)).toBeNull()
})

it('finds the stretches nothing covers', () => {
  const spans = [span('2026-05-01T09:00', '2026-05-01T12:00'), span('2026-05-01T11:00', '2026-05-01T13:00'), span('2026-05-01T13:20', '2026-05-01T20:00')]
  const found = gaps(at('2026-05-01T04:00'), at('2026-05-02T04:00'), spans, at('2026-05-01T22:00')).map((g) => `${clock(minuteOf(g.from))}-${clock(minuteOf(g.to))}`)
  expect(found).toEqual(['04:00-09:00', '20:00-22:00'])
})
