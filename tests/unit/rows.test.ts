import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { alive, bare, binned, full, gone, held, Hlc, isRow, latest, madeOf, merge, slim, write, type Row } from '../../src/core/rows'

/** Random histories on three devices with clocks that disagree, then every way of exchanging them. */
const change = fc.record({
  device: fc.constantFrom('a', 'b', 'c'),
  id: fc.constantFrom('x', 'y'),
  field: fc.constantFrom('text', 'at', 'span'),
  value: fc.option(fc.integer({ min: 0, max: 9 }), { nil: undefined }),
  del: fc.constantFrom('', '', 'bin', 'gone'),
  meet: fc.option(fc.constantFrom('a', 'b', 'c'), { nil: undefined }),
})

function play(changes: (typeof change extends fc.Arbitrary<infer T> ? T : never)[]) {
  let t = 1000
  const skew: Record<string, number> = { a: 0, b: 5000, c: -5000 }
  const clocks = Object.fromEntries(['a', 'b', 'c'].map((d) => [d, new Hlc(d, () => Math.max(0, t + skew[d]))]))
  const stores: Record<string, Map<string, Row>> = { a: new Map(), b: new Map(), c: new Map() }
  const give = (from: string, to: string) => {
    for (const [id, row] of stores[from]) {
      clocks[to].see(latest(row))
      // Only this much of a deleted row ever travels.
      stores[to].set(id, merge(stores[to].get(id), bare(row)))
    }
  }
  for (const c of changes) {
    t += 10
    const row = stores[c.device].get(c.id)
    const stamp = clocks[c.device].stamp()
    stores[c.device].set(c.id, c.del && row ? (c.del === 'bin' ? binned : gone)(row, stamp) : write(row, 'note', c.id, { [c.field]: c.value }, stamp, t + skew[c.device] + 6000))
    if (c.meet && c.meet !== c.device) give(c.device, c.meet)
  }
  return { stores, give }
}
/** What a device still knows of something deleted is its own affair. */
const view = (m: Map<string, Row>) => JSON.stringify([...m].sort().map(([id, x]) => [id, bare(x)] as const).map(([id, r]) => [id, Object.entries(r.f).sort(), Object.entries(r.t).sort(), r.del, r.life, r.made]))

describe('merging', () => {
  it('ends the same on every device, whatever the order', () => {
    fc.assert(fc.property(fc.array(change, { maxLength: 40 }), fc.shuffledSubarray(['ab', 'ba', 'ac', 'ca', 'bc', 'cb'], { minLength: 6 }), (changes, order) => {
      const { stores, give } = play(changes)
      for (let i = 0; i < 3; i++) for (const [from, to] of order) give(from, to)
      expect(view(stores.b)).toBe(view(stores.a))
      expect(view(stores.c)).toBe(view(stores.a))
    }), { numRuns: 500 })
  })
  it('is unchanged by repeats, and says so', () => {
    fc.assert(fc.property(fc.array(change, { minLength: 1, maxLength: 20 }), (changes) => {
      const { stores } = play(changes)
      for (const row of stores.a.values()) expect(merge(row, structuredClone(row))).toBe(row)
    }))
  })
  it('keeps edits to different fields made at the same time', () => {
    const [a, b] = [new Hlc('a', () => 1), new Hlc('b', () => 1)]
    const base = write(undefined, 'note', 'n', { text: 'old', at: 1 }, a.stamp())
    b.see(latest(base))
    const both = merge(write(base, 'note', 'n', { text: 'new' }, a.stamp()), write(base, 'note', 'n', { at: 2 }, b.stamp()))
    expect(both.f).toEqual({ text: 'new', at: 2 })
  })
  it('lets a deletion win, and keeps nothing of what was deleted for good', () => {
    let t = 1
    const clock = new Hlc('a', () => t++)
    const row = write(undefined, 'note', 'n', { text: 'secret', at: 1 }, clock.stamp())
    const del = gone(row, clock.stamp())
    // Changed on another device that had not heard of it, even later.
    const late = write(row, 'note', 'n', { text: 'secret 2' }, clock.stamp())
    for (const r of [merge(del, late), merge(late, del), merge(undefined, { ...late, del: clock.stamp() }), merge(binned(row, clock.stamp()), del), merge(del, binned(row, clock.stamp()))]) {
      expect(alive(r)).toBe(false)
      expect(JSON.stringify(r)).not.toContain('secret')
    }
  })
  it('keeps what was deleted where it was, and only says elsewhere that it is', () => {
    let t = 1
    const clock = new Hlc('a', () => t++)
    const row = write(undefined, 'note', 'n', { text: 'secret', at: 1 }, clock.stamp(), 5)
    const late = write(row, 'note', 'n', { text: 'secret 2' }, '000000009.0000.b')
    const bin = binned(row, clock.stamp())
    expect([alive(bin), held(bin), bin.f.text]).toEqual([false, true, 'secret'])
    expect(JSON.stringify(bare(bin))).not.toContain('secret')
    expect(bare(bin)).toBe(bare(bin))
    // The other device puts away its own copy, with what was changed there last.
    expect(merge(late, bin)).toMatchObject({ del: bin.del, f: { text: 'secret 2' }, made: 5 })
    expect(merge(bin, late)).toMatchObject({ del: bin.del, f: { text: 'secret 2' }, made: 5 })
    expect(held(merge(undefined, bin))).toBe(false)
    // Emptied, it stays empty, whoever still has it.
    expect(held(merge(bare(bin), late))).toBe(false)
  })
  it('brings a row back whole, also on devices that saw something else', () => {
    let t = 1
    const clock = new Hlc('a', () => t++)
    const row = write(undefined, 'note', 'n', { text: 'x', at: 1 }, clock.stamp())
    const del = gone(row, clock.stamp())
    const late = write(row, 'note', 'n', { text: 'y' }, clock.stamp())
    const back = write(del, 'note', 'n', row.f, clock.stamp())
    for (const r of [merge(del, back), merge(back, del), merge(late, back), merge(back, late)]) expect(r).toBe(back)
  })
})

describe('travelling', () => {
  it('comes out as it went in, whatever happened to it', () => {
    fc.assert(fc.property(fc.array(change, { minLength: 1, maxLength: 30 }), (changes) => {
      for (const m of Object.values(play(changes).stores)) for (const row of m.values()) expect(full(JSON.parse(JSON.stringify(slim(row))))).toEqual(row)
    }))
  })
  it('says a time once if it is the same for all, and leaves rows of older versions alone', () => {
    const row = write(undefined, 'note', 'note:1', { text: 'x', at: 1, off: 60 }, '00000005k.0000.a', 200)
    expect(slim(row)).toEqual({ id: 'note:1', kind: 'note', f: row.f, t: { '': '00000005k.0000.a' }, made: 0 })
    expect(full(row)).toBe(row)
    for (const junk of [null, 1, 'x', {}, { t: null }, { t: { '': 1 } }, { t: { '': 'x' }, f: null }]) expect(isRow(full(junk))).toBe(false)
  })
})

describe('when it was written down', () => {
  const at = (ms: number) => new Hlc('a', () => ms).stamp()
  const row = write(undefined, 'note', 'n', { text: 'x', at: 1 }, at(5000), 5000)
  it('stays, whatever is changed later and wherever', () => {
    const later = write(row, 'note', 'n', { at: 9, made: 1 }, at(9000), 9000)
    expect([later.made, merge(row, later).made, merge(later, row).made]).toEqual([5000, 5000, 5000])
    expect(madeOf(later)).toEqual({ at: 5000, sure: true })
  })
  it('is the earlier one if two devices disagree', () => {
    const other = write(undefined, 'note', 'n', { text: 'y' }, at(7000), 3000)
    expect([merge(row, other).made, merge(other, row).made]).toEqual([3000, 3000])
  })
  it('goes when it is deleted, and only comes back if it is given back', () => {
    const del = gone(row, at(6000))
    expect(del).not.toHaveProperty('made')
    expect(merge(undefined, { ...del, made: 5000 })).not.toHaveProperty('made')
    expect(write(del, 'note', 'n', row.f, at(7000), row.made).made).toBe(5000)
  })
  it('is a latest possible time for rows from before it was kept, and is not made up for them later', () => {
    const old = write(undefined, 'note', 'n', { text: 'x', at: 1 }, at(5000))
    const changed = write(old, 'note', 'n', { text: 'y' }, at(8000), 8000)
    expect(changed).not.toHaveProperty('made')
    expect(madeOf(changed)).toEqual({ at: 5000, sure: false })
  })
})

describe('clock', () => {
  it('never repeats or goes back, even when the device’s time does', () => {
    const times = [5, 5, 3, 9, 1]
    const c = new Hlc('a', () => times.shift() ?? 0)
    const stamps = Array.from({ length: 8 }, () => c.stamp())
    expect(stamps.toSorted()).toEqual(stamps)
    expect(new Set(stamps).size).toBe(8)
  })
  it('comes after what it has seen, even from a device whose time is ahead', () => {
    const ahead = new Hlc('b', () => 1e13).stamp()
    const c = new Hlc('a', () => 1)
    c.see(ahead)
    expect(c.stamp() > ahead).toBe(true)
  })
})

it('refuses rows that are not rows', () => {
  const stamp = new Hlc('a').stamp()
  const good = { id: 'n', kind: 'note', f: { text: 'x' }, t: { text: stamp } }
  expect(isRow(good)).toBe(true)
  for (const bad of [null, 1, {}, { ...good, kind: 'script' }, { ...good, t: { text: 'zzzzzzzzzzzzzzzz' } }, { ...good, f: { text: 'x', more: 1 } }, { ...good, id: '' }, { ...good, made: 'x' }, { ...good, made: -1 }, { ...good, made: Infinity }]) expect(isRow(bad)).toBe(false)
})
