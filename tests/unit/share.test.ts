import { expect, test } from 'vitest'
import { closure, fromLink, LONGEST, readShared, toLink, writeShared, type Shared } from '../../src/core/share'
import { packs } from '../../src/core/library'
import { findSingles, singles } from '../../src/core/singles'
import { toTag } from '../../src/core/text'

const all = packs.flatMap((p) => p.trackers)
const find = (tag: string) => all.find((t) => t.tag === tag)
const training: Shared = { name: 'Training', trackers: closure(['workout'], find), boards: [{ name: 'Gym', tiles: [{ tag: 'workout', size: 2 }] }], goals: [{ of: 'workout', what: 'times', is: 'gte', target: 3, per: 'week' }], dashboards: [{ name: 'Gym', widgets: [{ id: 'a', type: 'bar', of: 'workout', range: 'last-30' }] }] }

test('what goes along: everything it asks for or is made of', () => {
  expect(training.trackers.map((t) => t.tag)).toEqual(['workout', 'plan', 'energy', 'reps', 'weight', 'effort'])
  expect(closure(['caffeine_x'], find)).toEqual([])
})
test('a link and a file give back the same', async () => {
  expect(readShared(JSON.parse(writeShared(training)))).toEqual(training)
  const link = (await toLink(training, 'https://example.com/'))!
  expect(link).toMatch(/^https:\/\/example\.com\/#\/add\/[\w-]+$/)
  expect(link.length).toBeLessThan(1500)
  expect(await fromLink(link.split('/add/')[1])).toEqual(training)
  expect([await fromLink('nonsense'), await fromLink(''), await fromLink('A'.repeat(LONGEST * 3))]).toEqual([undefined, undefined, undefined])
  for (const p of packs) expect(readShared(JSON.parse(writeShared({ name: p.name, trackers: p.trackers, boards: [], goals: [], dashboards: [] })))?.trackers).toEqual(p.trackers)
})
test('only what is known gets in', () => {
  const t = readShared({ template: {
    name: 'X', evil: 1, trackers: [
      { tag: 'a', label: 'A', type: 'tick', colour: 'url(x)', picture: 'https://example.com/spy.png', parts: [1, 'b', '../c'], onclick: 'x', aim: { ms: ['1'], then: 'on' } },
      { tag: 'b b', label: 'B', type: 'tick' }, { tag: 'c', label: 'C', type: 'script' }, 7, null],
    boards: [{ name: 'T', tiles: [{ tag: 'a', size: 9 }, { tag: 'a', size: 1 }] }], dashboards: 'no',
  } })
  expect(t).toEqual({ name: 'X', trackers: [{ tag: 'a', label: 'A', emoji: '•', colour: 'blue', type: 'tick', parts: ['b'] }], boards: [{ name: 'T', tiles: [{ tag: 'a', size: 1 }] }], dashboards: [], goals: [] })
  for (const x of [null, [], {}, { template: {} }, { template: { name: 'nothing in it' } }, { timeit: 1, notes: [] }]) expect(readShared(x)).toBeUndefined()
})
test('a template of Nomie', () => {
  const t = readShared({ type: 'template', name: 'Mood', description: 'How it goes', trackables: [{ type: 'tracker', id: '#mood', tracker: { tag: 'mood', label: 'Mood', type: 'range', min: '1', max: '5', color: '#8e2cf5', emoji: '🙂' } }], boards: [{ id: 'b', label: 'Mood', elements: ['#mood'] }], goals: [], dashboards: [] })
  expect(t).toMatchObject({ name: 'Mood', about: 'How it goes', trackers: [{ tag: 'mood', type: 'range', min: 1, max: 5 }], boards: [{ tiles: [{ tag: 'mood', size: 1 }] }] })
})
test('single trackers: each tag once, and findable by what people call it', () => {
  const list = singles.flatMap((s) => s.list)
  expect(new Set(list.map((t) => t.tag)).size).toBe(list.length)
  expect(list.length).toBeGreaterThan(100)
  for (const t of list) expect(toTag(t.tag)).toBe(t.tag)
  expect(findSingles('hungry').flatMap((s) => s.list.map((t) => t.tag))).toEqual(['hunger'])
  expect(findSingles('zzz')).toEqual([])
})
