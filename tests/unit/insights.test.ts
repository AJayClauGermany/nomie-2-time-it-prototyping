import { describe, expect, it } from 'vitest'
import { Index } from '../../src/core/index'
import { ahead, findPairs, insights } from '../../src/core/insights'
import { effect, isDue } from '../../src/core/nudges'
import { trust } from '../../src/core/about'
import { adjust, relation, seeded, shift } from '../../src/core/stats'
import type { Nudge } from '../../src/core/types'
import { DAY } from '../../src/core/time'
import { demoIndex, NOW, trackers } from './made-up'

describe('insights on made-up weeks', () => {
  const seeds = Array.from({ length: 12 }, (_, i) => i + 1)
  const all = seeds.map((s) => insights(demoIndex(90, s)))

  it('find what was planted, in most histories', () => {
    const share = (test: (id: string) => boolean) => all.filter((list) => list.some((x) => test(x.id))).length / seeds.length
    expect(share((id) => id === 'rhythm:sleep')).toBe(1)
    expect(share((id) => /^pair:late_coffee:sleep(@start)?:1$/.test(id))).toBeGreaterThan(0.6)
    expect(share((id) => id.startsWith('pair:walked:mood'))).toBeGreaterThan(0.6)
    expect(share((id) => id === 'weekend:sleep')).toBeGreaterThan(0.6)
    expect(share((id) => id === 'laps:workout')).toBeGreaterThan(0.8)
    expect(share((id) => id === 'around:workout:energy')).toBeGreaterThan(0.8)
  })
  it('almost never connect the coin toss with anything', () => {
    const false_ = all.filter((list) => list.some((x) => x.id.includes('vitamin'))).length
    expect(false_).toBeLessThanOrEqual(2)
  })
  it('lose sight of mood when its days are mixed up', () => {
    const n = seeds.filter((s) => insights(demoIndex(90, s, NOW, true)).some((x) => x.id.startsWith('pair:') && x.tags.includes('mood') && !x.tags.includes('stress') && !x.tags.includes('water'))).length
    expect(n).toBeLessThanOrEqual(3)
  })
  it('say nothing after one night, and what to expect instead', () => {
    const ix = demoIndex(0, 1)
    expect(insights(ix)).toEqual([])
    expect(ahead(ix)[0]).toMatchObject({ have: 1, need: 3 })
  })
  it('claim no pairs from ten days', () => {
    for (const s of seeds) expect(findPairs(demoIndex(10, s))).toEqual([])
  })
})

describe('days with estimates', () => {
  /** The same history, had nobody looked at a clock. */
  const guessed = (ix: Index, about: true | number, some = (_: number) => true) => new Index(ix.notes, ix.spans.map((s, i) => (s.end !== undefined && some(i) ? { ...s, about } : s)), trackers, NOW)
  const count = (about?: true | number) => {
    const list = [1, 2, 3, 4, 5, 6].flatMap((s) => { const ix = demoIndex(90, s); return insights(about ? guessed(ix, about) : ix) })
    return { all: list.length, clear: list.filter((x) => x.sure === 'clear').length }
  }
  it('are worth less the further off they may be, compared with what is usual', () => {
    const days = new Map([['a', 6], ['b', 8], ['c', 6], ['d', 8]])
    const worth = trust(days, new Map([['a', 0.5], ['b', 1], ['c', 3], ['x', 1]]))!
    expect([...worth].map(([d, w]) => [d, Math.round(w * 100)])).toEqual([['a', 80], ['b', 50], ['c', 10]])
    expect(trust(days, new Map())).toBeUndefined()
  })
  it('lead to fewer claims, and less sure ones, but not to silence', () => {
    const [exact, range, rough] = [count(), count(30 * 60_000), count(true)]
    expect(range.clear).toBeLessThan(exact.clear)
    expect(rough.clear).toBeLessThan(range.clear)
    expect(rough.all).toBeLessThan(exact.all)
    expect(rough.all).toBeGreaterThan(exact.all / 2)
  })
  it('do not change the numbers in a sentence, and are mentioned', () => {
    const ix = demoIndex(90, 3)
    const of = (x: Index) => insights(x).find((i) => i.id === 'weekend:sleep')!
    const [exact, loose] = [of(ix), of(guessed(ix, 30 * 60_000))]
    expect(loose.text).toBe(exact.text)
    expect(exact.basis).not.toContain('estimates')
    expect(loose.basis).toBe(`${exact.basis}. All of the days have estimates, so they count less`)
    expect(of(guessed(ix, 30 * 60_000, (i) => i % 3 === 0)).basis).toMatch(/\. \d+ of the days have estimates and count less$/)
  })
  it('make chance look like something less often, not more often', () => {
    const random = seeded(9)
    let [plain, less] = [0, 0]
    for (let i = 0; i < 1500; i++) {
      const loose = Array.from({ length: 40 }, () => random() < 0.5)
      const x = loose.map(() => random())
      const y = loose.map((l) => random() + (l ? random() - 0.5 : 0))
      if (relation(x, y).p < 0.05) plain++
      if (relation(x, y, undefined, loose.map((l) => (l ? 0.4 : 1))).p < 0.05) less++
    }
    expect(less).toBeLessThan(plain)
  })
  it('make a change take more to be one', () => {
    const [before, after] = [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [5, 6, 7, 8, 9, 10, 11]]
    const [exact, loose] = [shift(before, after), shift(before, after, [before.map(() => 0.4), after.map(() => 0.4)])]
    expect(loose.by).toBe(exact.by)
    expect(loose.high - loose.low).toBeGreaterThan(exact.high - exact.low)
    // Worth the same as any other, they are any other.
    const same = shift(before, after, [before.map(() => 1), after.map(() => 1)])
    expect([same.low, same.high]).toEqual([exact.low, exact.high])
  })
})

describe('statistics', () => {
  it('do not take slow drifts for evidence', () => {
    // Two unrelated series, each of which resembles its own yesterday.
    const random = seeded(5)
    const drift = () => {
      let v = 0
      return Array.from({ length: 80 }, () => (v = 0.7 * v + random() - 0.5))
    }
    const runs = 600
    let hits = 0
    for (let i = 0; i < runs; i++) if (relation(drift(), drift()).p < 0.05) hits++
    // 5 % is expected. Without the correction it is about 25 %.
    expect(hits / runs).toBeLessThan(0.09)
  })
  it('correct for trying many pairs', () => {
    expect(adjust([0.01, 0.04, 0.03, 0.5]).map((x) => Math.round(x * 1000) / 1000)).toEqual([0.04, 0.053, 0.053, 0.5])
  })
})

describe('nudges', () => {
  const base: Nudge = { id: 'n', text: 'x', when: { kind: 'clock', minute: 21 * 60 + 40 }, since: 0, log: {} }
  it('show up at their time and leave after an answer', () => {
    const ix = demoIndex(20, 1)
    expect(isDue(base, ix)).toBe(true)
    expect(isDue({ ...base, when: { kind: 'clock', minute: 9 * 60 } }, ix)).toBe(false)
    expect(isDue({ ...base, log: { '2026-06-15': 'skip' } }, ix)).toBe(false)
    expect(isDue({ ...base, when: { kind: 'before', tag: 'sleep', minutes: 180 } }, ix)).toBe(true)
  })
  it('report a change only when there is one', () => {
    const ix = demoIndex(60, 3)
    const n: Nudge = { ...base, watch: { tag: 'sleep', measure: 'total' }, since: NOW - 30 * DAY }
    expect(effect(n, ix).says).toBe('no change yet')
    expect(effect({ ...n, since: NOW - 3 * DAY }, ix).says).toBe('too soon')
    // The same nights, but half an hour longer since then.
    const longer = new Index(ix.notes, ix.spans.map((s) => (s.tag === 'sleep' && s.start > n.since ? { ...s, start: s.start - 60 * 60_000 } : s)), trackers, NOW)
    const e = effect(n, longer)
    expect(e.says).toBe('moved')
    expect(e.by).toBeGreaterThan(20)
  })
})

it('a formula follows the day’s numbers', () => {
  const ix = demoIndex(5, 1)
  const debt = new Index(ix.notes, ix.spans, [...trackers, { id: 'd', tag: 'debt', label: 'Sleep debt', emoji: '', colour: 'red', type: 'value', formula: '8h - sleep' }], NOW)
  const [day, ms] = [...ix.daily('sleep')][0]
  expect(debt.daily('debt').get(day)).toBeCloseTo(8 - ms / 3_600_000)
})
