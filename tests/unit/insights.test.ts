import { describe, expect, it } from 'vitest'
import { Index } from '../../src/core/index'
import { ahead, findPairs, insights } from '../../src/core/insights'
import { effect, isDue } from '../../src/core/nudges'
import { adjust, relation, seeded } from '../../src/core/stats'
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
