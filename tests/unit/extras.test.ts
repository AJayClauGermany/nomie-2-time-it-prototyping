import { expect, test } from 'vitest'
import { cluster, flatten, readPlace, scaleBar, unflatten, viewOf } from '../../src/core/geo'
import { Index } from '../../src/core/index'
import { blocks } from '../../src/core/markdown'
import { focus, mood, scoreBy, scoreOf } from '../../src/core/positivity'
import { allTodos, check, todos } from '../../src/core/todos'
import type { Note, Tracker } from '../../src/core/types'

const at = (day: number, hour = 12) => Date.UTC(2026, 4, day, hour)
const note = (id: string, day: number, text: string, more: Partial<Note> = {}): Note => ({ id, at: at(day), off: 0, text, ...more })
const tracker = (tag: string, more: Partial<Tracker>): Tracker => ({ id: tag, tag, label: tag, emoji: '', colour: 'blue', type: 'tick', ...more })
const index = (notes: Note[], trackers: Tracker[]) => new Index(notes, [], trackers, at(10), 0)

test('brackets anywhere are something to do', () => {
  const text = 'Today [ ] call @mum, [x] bread\n- [] milk\n`[ ]` is how, [link](https://a.example)\n```\n[ ] code\n```'
  expect(todos(text)).toEqual([
    { line: 0, nth: 0, done: false, text: 'call @mum' },
    { line: 0, nth: 1, done: true, text: 'bread' },
    { line: 1, nth: 0, done: false, text: 'milk' },
  ])
  expect(check(text, 0, 1).split('\n')[0]).toBe('Today [ ] call @mum, [ ] bread')
  expect(check(text, 1).split('\n')[1]).toBe('- [x] milk')
  expect(check('`[ ]` [ ] a', 0, 0)).toBe('`[ ]` [x] a')
  expect(allTodos([note('a', 1, '[ ] one'), note('b', 2, 'x [ ] ')]).map((t) => t.text)).toEqual(['one'])
})
test('what is shown as a box ticks the same one', () => {
  const text = 'First\nthen [ ] a and [ ] b\n\n# [x] c\n- [ ] d [ ] e'
  const boxes = blocks(text).flatMap((b) => (b.is === 'list' ? b.items.flatMap((i) => [...(i.done === undefined ? [] : [{ line: i.line, nth: 0 }]), ...i.parts.filter((p) => p.is === 'box')]) : 'parts' in b ? b.parts.filter((p) => p.is === 'box') : []))
  expect(boxes.map((b) => [b.line, b.nth])).toEqual(todos(text).map((t) => [t.line, t.nth]))
})

test('a 0 can be no answer', () => {
  const notes = [note('a', 1, '#pain(0)'), note('b', 1, '#pain(4)'), note('c', 2, '#pain(0)')]
  const t = { type: 'range', min: 1, max: 5 } as const
  expect([...index(notes, [tracker('pain', t)]).daily('pain').values()]).toEqual([2, 0])
  expect([...index(notes, [tracker('pain', { ...t, skipZeros: true })]).daily('pain')]).toEqual([['2026-05-01', 4]])
})
test('who was chosen from a list is counted there, and as themselves', () => {
  const ix = index([note('a', 1, '#with(@sam)')], [tracker('with', { type: 'choice', picks: ['Friends:', '@sam', 'nobody'] })])
  expect(ix.of('with').map((s) => s.word)).toEqual(['@sam'])
  expect(ix.people.get('sam')).toHaveLength(1)
})

test('how good something was follows from its rules', () => {
  const rules = [{ if: 'value' as const, is: 'gte' as const, than: 8, score: 2 }, { if: 'hour' as const, is: 'gt' as const, than: 20, score: -1 }, { score: 1 }]
  const x = { at: at(1, 21), off: 0 }
  expect(scoreBy(rules, { ...x, value: 8 })).toBe(2)
  expect(scoreBy(rules, { ...x, value: 3 })).toBe(-1)
  expect(scoreBy(rules, { ...x, off: -120, value: 3 })).toBe(1)
  expect(scoreBy([], { ...x, value: 3 })).toBeUndefined()
  const notes = [note('a', 1, '#run #smoke'), note('b', 1, '#smoke #smoke', { score: 2 }), note('c', 2, 'nothing'), note('d', 2, '#run')]
  const ix = index(notes, [tracker('run', { scores: [{ score: 1 }], focus: ['body', 'mind'] }), tracker('smoke', { scores: [{ score: -2 }], focus: ['body'] })])
  expect(mood(ix, new Set(['2026-05-01']))).toMatchObject({ all: [2, 1, -2], good: 2, bad: 1, neutral: 0 })
  expect(mood(ix, new Set(['2026-05-03'])).mean).toBeUndefined()
  expect(notes.map((n) => scoreOf(ix, n)?.score)).toEqual([-1, 2, undefined, 1])
  expect(focus(ix, new Set(['2026-05-01'])).map((f) => [f.id, f.n, f.score])).toEqual([['mind', 1, 1], ['body', 4, -5], ['spirit', 0, 0]])
})

test('a map has everything on it, and a dot where several are', () => {
  const [munich, berlin] = [{ lat: 48.137, lng: 11.575 }, { lat: 52.52, lng: 13.405 }]
  const back = unflatten(flatten(munich))
  expect(back.lat).toBeCloseTo(48.137, 6)
  expect(back.lng).toBeCloseTo(11.575, 6)
  const points = [munich, { lat: 48.138, lng: 11.576 }, berlin].map(flatten)
  const view = viewOf(points, 340, 280)
  const size = 256 * 2 ** view.zoom
  for (const p of points) {
    expect(Math.abs(p.x - view.x) * size).toBeLessThanOrEqual(140.01)
    expect(Math.abs(p.y - view.y) * size).toBeLessThanOrEqual(110.01)
  }
  expect(cluster(points, view).map((c) => c.of.length)).toEqual([2, 1])
  const bar = scaleBar(view, 50)
  expect(bar.px).toBeLessThanOrEqual(90)
  expect(String(bar.metres)).toMatch(/^[125]0*$/)
  expect(readPlace('48.137, 11.575')).toEqual(munich)
  expect(readPlace('98, 11')).toBeUndefined()
})
