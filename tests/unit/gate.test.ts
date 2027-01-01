import { describe, expect, it } from 'vitest'
import { Denied, Gate, type Entry, type Grant } from '../../src/core/gate'
import { Index } from '../../src/core/index'
import { demoIndex, trackers } from './made-up'

const added: string[] = []
const acts = { add: (t: string) => (added.push(t), 'id'), start: (t: string) => t, stop: () => true }
const at = Date.now()
const own = new Index([
  { id: '1', at, off: 0, text: 'Told Sam about @sam and the test results #mood(2) #coffee', place: { lat: 48.1, lng: 11.5, name: 'Clinic' } },
  { id: '2', at, off: 0, text: '#mood(1)' },
], [], trackers, at)
const gate = (g: Partial<Grant>, ix = own, log: Entry[] = []) => Object.assign(new Gate({ who: 'test', reads: [], writes: [], words: false, people: false, ...g }, () => ix, acts, (e) => log.push(e)), { entries: log })

describe('the gate', () => {
  it('hands out only the tags that were granted', () => {
    const g = gate({ reads: ['mood'] }, demoIndex(20, 1))
    expect(g.call('list_trackers')).toMatchObject([{ tag: 'mood' }])
    expect(Object.keys(g.call('daily_totals', { tag: 'mood', days: 10 }) as object).length).toBeGreaterThan(5)
    expect(() => g.call('daily_totals', { tag: 'sleep' })).toThrow(Denied)
    expect(() => g.call('time_spans', { tag: '#Sleep' })).toThrow(Denied)
  })
  it('keeps words back unless they were granted, and never offers what it would refuse', () => {
    expect(() => gate({ reads: ['*'] }).call('notes')).toThrow(Denied)
    expect(gate({ reads: ['*'] }).tools().map((t) => t.name)).toEqual(['list_trackers', 'daily_totals', 'daily_ranges', 'time_spans'])
  })
  it('takes out names, other trackers and places', () => {
    const text = JSON.stringify(gate({ reads: ['mood'], words: true }).call('notes'))
    expect(text).toContain('Told person 1 about person 1 and the test results #mood(2)')
    expect(text).not.toMatch(/sam|coffee|clinic|48\.1/i)
  })
  it('looks into brackets, and lets nobody in through them', () => {
    const ix = new Index([{ id: '1', at, off: 0, text: 'Ate #mood(3 #coffee(2) @sam) and #coffee(#mood(1)) #chips.lays(1 #secret)' }], [], trackers, at)
    expect(gate({ reads: ['mood', 'chips'], words: true }, ix).call('notes')).toMatchObject([{ text: 'Ate #mood(3 person 1) and #chips.lays(1 )' }])
    expect(() => gate({ writes: ['mood'] }).call('add_note', { text: '#mood(3 #coffee)' })).toThrow('Not allowed to write #coffee')
    expect(() => gate({ reads: ['chips.lays'] }, ix).call('daily_totals', { tag: 'chips' })).toThrow(Denied)
    expect(Object.values(gate({ reads: ['chips'] }, ix).call('daily_totals', { tag: 'chips.lays' }) as object)).toEqual([1])
  })
  it('writes only where it may', () => {
    const g = gate({ writes: ['mood'] })
    expect(g.call('add_note', { text: 'ok #mood(3)' })).toEqual({ id: 'id' })
    expect(() => g.call('add_note', { text: '#mood(3) #coffee' })).toThrow('Not allowed to write #coffee')
    expect(() => g.call('start_timer', { tag: 'sleep' })).toThrow(Denied)
    expect(() => gate({ writes: ['mood'] }).call('start_timer', { tag: 'mood' })).toThrow('not a stopwatch')
    expect(() => gate({}).call('add_note', { text: 'hello' })).toThrow(Denied)
    expect(added).toEqual(['ok #mood(3)'])
  })
  it('closes when the time is up, and writes everything down', () => {
    const g = gate({ reads: ['*'], until: at - 1 })
    expect(() => g.call('list_trackers')).toThrow('run out')
    expect(g.entries).toMatchObject([{ who: 'test', what: 'list_trackers()', got: 0, denied: 'This permission has run out.' }])
  })
  it('has no tool that was not declared', () => {
    for (const name of ['constructor', 'eval', '__proto__']) expect(() => gate({ reads: ['*'] }).call(name)).toThrow(Denied)
  })
})

describe('what plugins can do besides', () => {
  it('search only finds what may be seen', () => {
    const g = gate({ reads: ['mood'], words: true })
    expect(g.call('search_notes', { text: 'test #mood' })).toMatchObject([{ text: expect.stringContaining('results #mood(2)') }])
    // It is there, but not for this one.
    for (const text of ['coffee', 'sam', '']) expect(g.call('search_notes', { text }), text).toEqual([])
    expect(() => gate({ reads: ['*'] }).call('search_notes', { text: 'a' })).toThrow(Denied)
  })
  it('hears of a note what it may see of it', () => {
    const text = 'Told @sam about it #mood(2) #coffee(#water(3))'
    expect(gate({ reads: ['mood'] }).hear(text)).toEqual({ text: '#mood(2)' })
    expect(gate({ reads: ['sleep'] }).hear(text)).toBeUndefined()
    expect(gate({ reads: ['water'], words: true }).hear(text)).toEqual({ text: 'Told person 1 about it' })
  })
  it('keeps things and fills the field only where it was given a way to', () => {
    for (const name of ['keep', 'kept', 'fill']) expect(() => gate({ reads: ['*'], writes: ['*'], words: true }).call(name, {})).toThrow(Denied)
  })
})
