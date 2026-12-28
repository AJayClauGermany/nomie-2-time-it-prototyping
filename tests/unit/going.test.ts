import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { episodesOf, nounsOf, timeIn, type Calendar } from '../../src/core/contexts'
import { entriesOf } from '../../src/core/entries'
import { goingOn, goingToken, type Going } from '../../src/core/going'
import { sort } from '../../src/core/sort'
import { tokens } from '../../src/core/text'
import { read } from '../said/score'
import { readGoing, scoreGoing, TODAY } from '../said/going'

const now = new Date(`${TODAY}T21:50`).getTime()
const say = (text: string, more: Partial<Parameters<typeof goingOn>[1]> = {}) => goingOn(text, { today: TODAY, ...more }).map((g) => (g.sure ? '' : '? ') + goingToken(g, TODAY))

describe('what goes on, in someone’s own words', () => {
  // Falls if a change makes it worse. `going-held-out` is for measuring only.
  it.each<[string, number, number]>([['going', 33, 0], ['going-held-out', 21, 0]])('%s', (name, right, invented) => {
    const r = scoreGoing(readGoing(`${name}.txt`))
    expect(r.right, r.wrong.join('\n')).toBeGreaterThanOrEqual(right)
    expect(r.invented, r.wrong.join('\n')).toBeLessThanOrEqual(invented)
  })
  it('hardly ever hears it in notes that are about something else', () => {
    const all = (['practice', 'held-out', 'strangers-doing', 'strangers-words', 'strangers-fresh', 'own', 'own-too'] as const).flatMap((n) => read(n))
    expect(all.filter((s) => goingOn(s.text, { today: TODAY }).length).length).toBeLessThanOrEqual(4)
  })
  it.each<[string, string[]]>([
    ["I'm ill", ['+sick(start)']],
    ["we're off to Rome until Friday", ['+travel(until 2026-06-19 to @rome)']],
    ['Mom is visiting for three days', ['+visitors(until 2026-06-17 with @mom)']],
    ['Mom and Dad are staying until Sunday', ['+visitors(until 2026-06-21 with @mom and @dad)']],
    ['we are in Rome until Monday', ['+travel(until 2026-06-22 to @rome)']],
    ["I'm in Berlin", ['? +travel(start to @berlin)']],
  ])('“%s”', (text, want) => expect(say(text)).toEqual(want))
  it('uses the names someone has for it already', () => {
    expect(say("I'm ill", { own: [{ name: 'ill', label: 'Ill' }] })).toEqual(['+ill(start)'])
    expect(say("I'm on parental leave until Friday", { own: [{ name: 'parental_leave', label: 'Parental leave' }] })).toContain('+parental_leave(until 2026-06-19)')
    expect(say('exams are over', { own: [{ name: 'exams', label: 'Exams' }], on: [{ name: 'exams', with: [] }] })).toEqual(['+exams(end)'])
  })
  it('ends only what goes on', () => {
    expect(say('Mum went home today')).toEqual([])
    expect(say('I feel much better')).toEqual([])
    expect(say('I feel much better', { on: [{ name: 'sick', with: [] }] })).toEqual(['+sick(end)'])
  })
})

it('means in the note what was understood', async () => {
  const day = (n: number) => new Date(Date.UTC(2026, 5, 15 + n)).toISOString().slice(0, 10)
  const begins = (d: string) => new Date(`${d}T00:00`).getTime()
  const calendar: Calendar = { of: (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 10), begins, ends: (d) => begins(d) + 86_400_000 }
  const noun = fc.record({ name: fc.constantFrom('rome', 'new_york', 'mom', 'sam'), what: fc.constantFrom('place' as const, 'person' as const) }).map((n) => ({ ...n, label: n.name, link: n.what === 'place' ? 'to' : 'with' }))
  await fc.assert(fc.property(fc.integer({ min: -40, max: 40 }), fc.option(fc.integer({ min: 0, max: 40 })), fc.uniqueArray(noun, { maxLength: 3, selector: (n) => n.name }), (from, long, nouns) => {
    if (from > 0 && long === null) return
    const g: Going = { name: 'travel', is: 'on', first: day(from), ...(long === null ? {} : { last: day(from + long) }), nouns, from: 0, to: 1, sure: true }
    const note = { id: 'a', at: now, off: 0, text: `Words ${goingToken(g, TODAY)}` }
    const [t] = tokens(note.text)
    const [e] = episodesOf([{ name: t.name, raw: timeIn(t), note, with: nounsOf(note.text, [t], 0) }], calendar)
    expect([e.first, e.last]).toEqual([g.first, g.last])
    expect((e.with ?? []).map((w) => w.name).sort()).toEqual(nouns.map((n) => n.name).sort())
  }))
})
it('takes any words, and says which it used', async () => {
  const word = fc.constantFrom(..."i'm we're sick ill on in to the my mom Mom Sam Rome Paris holiday vacation trip travelling staying visiting until since for three two days friday next week weekend last yesterday tomorrow and , . back home from period over busy with end of month 28th first cold fever not if".split(' '))
  await fc.assert(fc.property(fc.array(word, { maxLength: 14 }), fc.boolean(), (list, going) => {
    const text = list.join(' ')
    for (const g of goingOn(text, { today: TODAY, on: going ? [{ name: 'sick', with: [] }, { name: 'travel', with: ['rome'] }, { name: 'visitors', with: ['mom'] }] : [] })) {
      expect(g.from).toBeGreaterThanOrEqual(0)
      expect(g.to).toBeGreaterThan(g.from)
      expect(g.to).toBeLessThanOrEqual(text.length)
      expect(g.first).toMatch(/^\d{4}-\d\d-\d\d$/)
      if (g.last) expect(g.last >= g.first, `${text}: ${g.first} to ${g.last}`).toBe(true)
    }
  }), { numRuns: 1500 })
})
it('stands in the entry where it was said, and never in one from another day', () => {
  const text = "Slept seven hours. I'm sick. Had a coffee at nine"
  const [g] = goingOn(text, { today: TODAY })
  const dayOf = (ms: number) => new Date(ms).toDateString()
  const list = entriesOf(text, sort(text, [], { now }), { now, tracker: () => undefined, dayOf, going: [{ from: g.from, token: goingToken(g, TODAY), nouns: [] }] })
  expect(list.filter((e) => e.goes.length)).toHaveLength(1)
  expect(list.find((e) => e.goes.length)!.text).toContain('+sick(start)')
  expect(dayOf(list.find((e) => e.goes.length)!.at)).toBe(dayOf(now))
})
