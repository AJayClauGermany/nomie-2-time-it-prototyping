import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { Days } from '../../src/core/days'
import { readMarkdown, toMarkdown } from '../../src/core/export'
import { Index } from '../../src/core/index'
import { addDays, HOUR, MIN, offsetAt } from '../../src/core/time'
import type { Note, Span } from '../../src/core/types'
import { demoIndex, trackers } from './made-up'

const at = (s: string) => new Date(s).getTime()
const sleep = (from: string, to?: string): Span => ({ id: from, tag: 'sleep', start: at(from), off: offsetAt(at(from)), ...(to ? { end: at(to), endOff: offsetAt(at(to)) } : {}) })
const days = (sleeps: Span[], now?: string) => {
  const d = new Days(4, sleeps, now ? at(now) : undefined)
  return (s: string) => d.of(at(s))
}

describe('a day lasts from one night to the next', () => {
  const of = days([sleep('2026-05-13T23:10', '2026-05-14T07:00'), sleep('2026-05-15T05:20', '2026-05-15T12:40'), sleep('2026-05-15T23:30', '2026-05-16T07:30')])
  it('stays the same day until the person sleeps, however late', () => {
    expect(of('2026-05-14T07:01')).toBe('2026-05-14')
    expect(of('2026-05-15T00:30')).toBe('2026-05-14')
    // Past the fixed hour, and still the same evening.
    expect(of('2026-05-15T05:19')).toBe('2026-05-14')
    expect(of('2026-05-15T12:45')).toBe('2026-05-15')
  })
  it('puts the night with the day it leads into', () => {
    expect(of('2026-05-13T23:30')).toBe('2026-05-14')
    expect(of('2026-05-14T03:00')).toBe('2026-05-14')
    expect(of('2026-05-15T06:00')).toBe('2026-05-15')
  })
  it('is not ended by a nap, but by a night with an hour awake in it', () => {
    const d = days([sleep('2026-05-14T00:10', '2026-05-14T07:00'), sleep('2026-05-14T15:00', '2026-05-14T16:30'), sleep('2026-05-14T19:30', '2026-05-14T20:20'), sleep('2026-05-14T22:30', '2026-05-15T01:00'), sleep('2026-05-15T02:10', '2026-05-15T06:30')])
    expect(d('2026-05-14T16:40')).toBe('2026-05-14')
    expect(d('2026-05-14T21:00')).toBe('2026-05-14')
    expect(d('2026-05-14T22:40')).toBe('2026-05-15')
    expect(d('2026-05-15T01:30')).toBe('2026-05-15')
  })
  it('does not change yet when someone only just went to bed', () => {
    const list = [sleep('2026-05-13T23:00', '2026-05-14T07:00'), sleep('2026-05-15T00:30')]
    expect(days(list, '2026-05-15T01:00')('2026-05-15T01:00')).toBe('2026-05-14')
    expect(days(list, '2026-05-15T05:00')('2026-05-15T05:00')).toBe('2026-05-15')
  })
  it('goes on without nights that nobody recorded', () => {
    const d = days([sleep('2026-05-14T01:00', '2026-05-14T10:30')])
    expect(d('2026-05-15T03:00')).toBe('2026-05-14')
    // Up at half past ten, so half past six is still a late evening. An hour later it is not.
    expect(d('2026-05-15T06:00')).toBe('2026-05-14')
    expect(d('2026-05-15T07:30')).toBe('2026-05-15')
    expect(d('2026-05-17T12:00')).toBe('2026-05-17')
    expect(days([])('2026-05-15T03:59')).toBe('2026-05-14')
  })
  it('works for someone who works at night', () => {
    const d = days([sleep('2026-05-14T09:00', '2026-05-14T16:30'), sleep('2026-05-15T08:40', '2026-05-15T16:00'), sleep('2026-05-16T09:10', '2026-05-16T17:00')])
    expect(d('2026-05-15T03:00')).toBe('2026-05-14')
    expect(d('2026-05-15T08:30')).toBe('2026-05-14')
    expect(d('2026-05-16T02:00')).toBe('2026-05-15')
  })
})

/** Any order of naps, nights and nights nobody recorded, over two weeks. */
const sleeps = fc.array(fc.record({ gap: fc.integer({ min: 20, max: 40 * 60 }), length: fc.integer({ min: 5, max: 14 * 60 }) }), { maxLength: 25 }).map((list) => {
  let t = at('2026-03-20T20:00')
  return list.map(({ gap, length }, i): Span => {
    const start = t + gap * MIN
    t = start + length * MIN
    return { id: String(i), tag: 'sleep', start, off: offsetAt(start), end: t, endOff: offsetAt(t) }
  })
})

it('gives every moment one day, in order, that begins and ends around it', () => {
  fc.assert(fc.property(sleeps, fc.array(fc.integer({ min: 0, max: 30 * 24 * 60 }), { minLength: 2, maxLength: 20 }), (list, minutes) => {
    const d = new Days(4, list)
    let before = ''
    for (const m of minutes.toSorted((a, b) => a - b)) {
      const ms = at('2026-03-19T12:00') + m * MIN
      const day = d.of(ms)
      expect(day >= before).toBe(true)
      before = day
      expect(d.begins(day)).toBeLessThanOrEqual(ms)
      expect(d.ends(day)).toBeGreaterThan(ms)
      expect(d.ends(day)).toBe(d.begins(addDays(day, 1)))
    }
  }), { numRuns: 400 })
})

it('writes days that end late so that they can be read again', () => {
  const list = [sleep('2026-05-13T23:10', '2026-05-14T07:00'), sleep('2026-05-15T05:20', '2026-05-15T12:40'), { ...sleep('2026-05-15T13:00', '2026-05-16T19:00'), tag: 'focus' }]
  const note = (s: string, text: string, span?: string): Note => ({ id: s + text, at: at(s), off: offsetAt(at(s)), text, ...(span ? { span } : {}) })
  const notes = [note('2026-05-15T04:50', 'Still up'), note('2026-05-15T01:00', 'Late'), note('2026-05-15T06:00', 'Awake', list[1].id), note('2026-05-16T18:00', 'Next day', list[2].id)]
  const ix = new Index(notes, list, trackers, at('2026-05-16T20:00'), 4, true)
  const files = toMarkdown(ix)
  expect(files.get('2026-05-14')).toContain('- 01:00 Late\n- 2026-05-15 04:50 Still up')
  const back = [...files].map(([day, md]) => readMarkdown(day, md))
  expect(back.flatMap((d) => d.notes).map((n) => n.at).sort()).toEqual(ix.notes.filter((n) => !n.span).map((n) => n.at).sort())
  expect(back.flatMap((d) => d.spans).map((s) => [s.start, s.end, s.notes.map((n) => n.at)])).toEqual(ix.spans.map((s) => [s.start, s.end, (ix.bySpan.get(s.id) ?? []).map((n) => n.at)]))
})

it('changes nothing about ordinary weeks', () => {
  const fixed = demoIndex(60, 5)
  const moving = new Index(fixed.notes, fixed.spans, trackers, fixed.now, 4, true)
  expect(moving.today).toBe(fixed.today)
  expect([...moving.daily('sleep')]).toEqual([...fixed.daily('sleep')])
  // Only what happened in bed before four moves: from the evening before to the night it belongs to.
  const moved = fixed.notes.filter((n) => moving.dayOf(n.at, n.off) !== fixed.dayOf(n.at, n.off))
  expect(moved.length).toBeGreaterThan(0)
  const inBed = (n: Note) => fixed.spans.some((s) => s.tag === 'sleep' && s.start <= n.at && n.at <= s.end!)
  expect(moved.filter((n) => !inBed(n)).map((n) => n.text)).toEqual([])
  expect(moving.calendar.nights.every((n) => n.to - n.from > 3 * HOUR)).toBe(true)
})
