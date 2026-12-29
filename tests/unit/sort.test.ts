import { describe, expect, it } from 'vitest'
import { entriesOf, isWritten, tidy } from '../../src/core/entries'
import { untracked } from '../../src/core/library'
import { sort, type Hint } from '../../src/core/sort'
import { clock, human, minuteOf } from '../../src/core/time'
import type { Tracker } from '../../src/core/types'
import { score, read, type Name } from '../said/score'
import { trackers } from './made-up'

const now = new Date('2026-06-15T21:50').getTime()
const said = (text: string, hints?: Hint[]) =>
  sort(text, trackers, { now, hints }).facts.map((f) => `${f.tag} ${f.ms !== undefined ? human(f.ms) : (f.value ?? '')}${f.timed === 'said' ? ` at ${clock(minuteOf(f.at))}` : ''}`.trim())

describe('what is about the person, and happened', () => {
  it.each([
    ['Tom had four espressos and I had one', ['coffee 1']],
    ['no coffee today', []],
    ['I should drink more water', []],
    ['was going to go for a walk but then I didn’t', ['walked 0']],
    ['mood is a six no wait more like a four', ['mood 4']],
    ['someone spilled coffee on my desk this morning', []],
    ['I’m tired of this game', []],
    ['had a coffee at nine and another one around three', ['coffee 1 at 09:00', 'coffee 1 at 15:00']],
    ['had a coffee at nine and another one around three two hours of deep work and it went really well', ['coffee 1 at 09:00', 'coffee 1 at 15:00', 'focus 2 h', 'went_well 5']],
    ['went to bed at eleven and got up at half past six', ['sleep 7 h 30 min at 23:00']],
    ['slept about seven hours. Had a croissant at nine', ['sleep 7 h']],
  ])('“%s”', (text, want) => expect(said(text)).toEqual(want))

  const loose = (text: string) =>
    sort(text, trackers, { now }).facts.map((f) => { const each = f.ms === undefined ? 1 : 60_000; return `${f.tag} ${f.give === undefined ? '' : f.give === true ? '~' : `±${f.give / each} `}${f.ms === undefined ? f.value : f.ms / each}` })
  it.each([
    // Not exact, however it is said.
    ...['slept about seven hours', 'slept like seven hours', 'slept around seven hours', 'slept seven hours or so', 'slept sevenish hours', 'slept 7ish hours', 'slept almost seven hours', 'slept I think seven hours', 'slept at least seven hours'].map((s): [string, string[]] => [s, ['sleep ~420']]),
    ['had like four espressos', ['coffee ~4']],
    ['two cups of coffee or so', ['coffee ~2']],
    ['had a few coffees', ['coffee ~3']],
    ['weight about 80 kilos', ['weight ~80']],
    // From where to where.
    ...['slept six or seven hours', 'slept between six and seven hours', 'slept six to seven hours', 'slept 6-7 hours', 'slept 6 – 7 hours', 'slept six and a half hours, give or take thirty minutes'].map((s): [string, string[]] => [s, ['sleep ±30 390']]),
    ['focused for an hour or two', ['focus ±30 90']],
    ['focused forty minutes to an hour', ['focus ±10 50']],
    ['had two or three coffees', ['coffee ±0.5 2.5']],
    ['had five coffees, give or take one', ['coffee ±1 5']],
    ['woke up two or three times', ['woke ±0.5 2.5']],
    ['two or three hundred ml of milk', ['milk ±50 250']],
    ['mood was a three or a four', ['mood ±0.5 3.5']],
    ['stress seven or eight out of ten', ['stress ±0.5 7.5']],
    // Exact as far as anybody meant it.
    ['slept seven hours', ['sleep 420']],
    ['had a couple of coffees', ['coffee 2']],
    ['had maybe a coffee', ['coffee 1']],
    ['mood is maybe a four', ['mood 4']],
    // Times are no amounts.
    ['focused between two and three', ['focus 60']],
    ['focused from two to three', ['focus 60']],
    ['had coffee around two or three', ['coffee 1']],
    ['had a coffee 2-3pm', ['coffee 1']],
    ['went to bed at about eleven and got up at seven', ['sleep 480']],
    // Each only about its own.
    ['slept about seven hours and had three coffees', ['sleep ~420', 'coffee 3']],
    ['slept seven hours and had about three coffees', ['sleep 420', 'coffee ~3']],
  ])('knows how sure “%s” is', (text, want) => expect(loose(text)).toEqual(want))

  it('gives a length in the unit it is counted in', () => {
    const tv: Tracker = { id: 'tv', tag: 'tv', label: 'TV', emoji: '📺', colour: 'blue', type: 'value', unit: 'h' }
    const of = (text: string, unit: string) => { const [{ value, give }] = sort(text, [{ ...tv, unit }], { now }).facts; return [value, give] }
    expect(of('watched TV for two hours', 'h')).toEqual([2, undefined])
    expect(of('watched TV for two or three hours', 'h')).toEqual([2.5, 0.5])
    expect(of('watched TV for two or three hours', 'min')).toEqual([150, 30])
  })
  it('puts stretches without times one after the other', () => {
    const [focus, pause] = sort('focused for ninety minutes, then a ten minute break', trackers, { now }).facts
    expect([focus.end, pause.end]).toEqual([pause.at, now])
  })
  it('finds what is to do', () => {
    expect(sort('I need to call the dentist tomorrow and buy milk', trackers, { now }).tasks.map((t) => t.text)).toEqual(['call the dentist tomorrow', 'buy milk'])
  })
  it('takes what a model found, but reads the amount itself', () => {
    const guitar: Tracker = { id: 'guitar', tag: 'guitar', label: 'Guitar', emoji: '🎸', colour: 'blue', type: 'timer' }
    const text = 'strummed a bit for twenty minutes'
    expect(sort(text, [guitar], { now, hints: [{ tag: 'guitar', from: 0, to: 8 }] }).facts).toMatchObject([{ tag: 'guitar', ms: 20 * 60_000, by: 'model' }])
  })
})

// Falls if a change makes it worse. When it gets better, raise them. What they mean is in `tests/said/README.md`.
describe('notes as people say them', () => {
  it.each<[Name, number, number]>([['practice', 0.96, 0], ['held-out', 0.86, 3], ['strangers-doing', 1, 0], ['strangers-words', 0.8, 5], ['strangers-fresh', 0.84, 1]])('%s', (name, found, invented) => {
    const r = score(read(name), (s) => { const x = sort(s.text, trackers, { now: s.now }); return { facts: x.facts, todo: x.tasks.map((t) => t.text) } })
    expect(r.right / r.want, r.wrong.join('\n')).toBeGreaterThanOrEqual(found)
    expect(r.invented, r.wrong.join('\n')).toBeLessThanOrEqual(invented)
  })
})

describe('entries', () => {
  const by = new Map(trackers.map((t) => [t.tag, t]))
  const lines = (text: string, list = trackers) => {
    const have = new Map(list.map((t) => [t.tag, t]))
    return entriesOf(text, sort(text, [...list, ...untracked(list)], { now }), { now, tracker: (t) => have.get(t), names: [{ label: 'Sam', name: 'sam' }] })
      .map((e) => `${clock(minuteOf(e.at + 999))} ${e.spans.map((s) => `[${s.tag} ${clock(minuteOf(s.start))}] `).join('')}${e.text}`)
  }
  it('cuts one long breath into lines at their times', () => {
    expect(lines('Um so I slept about seven hours and woke up twice. Had a coffee at nine and another one around three. Lunch was a sandwich with Sam. Mood is good and I need to call the dentist tomorrow')).toEqual([
      '07:00 [sleep 00:00] I slept about seven hours and woke up twice #woke(2)',
      '09:00 Had a coffee at nine #coffee',
      '15:00 Another one around three #coffee',
      '12:30 Lunch was a sandwich with @sam #ate(lunch) #sandwich',
      '21:50 Mood is good #mood(4)',
      '21:50 - [ ] Call the dentist tomorrow',
    ])
  })
  it('writes what is not exact so that it stays that way', () => {
    const made = entriesOf('Slept six or seven hours. Drank about five glasses of water, had two or three coffees and about 30 grams of cheese and roughly 12 ounces of milk', sort('Slept six or seven hours. Drank about five glasses of water, had two or three coffees and about 30 grams of cheese and roughly 12 ounces of milk', trackers, { now }), { now, tracker: (t) => by.get(t) })
    expect(made.flatMap((e) => e.spans).map((s) => s.about)).toEqual([30 * 60_000])
    expect(made.map((e) => e.text).join(' ').match(/#\w+\([^)]*\)/g)).toEqual(['#water(~5)', '#coffee(2-3)', '#cheese(~30g)', '#milk(~12 ounces)'])
  })
  it('loses no word but fillers', () => {
    const plain = (s: string) => s.toLowerCase().replace(/[#@][\w.]+(?:\([^)]*\))?|[^\p{L}\p{N}\s']/gu, ' ').split(/\s+/).filter(Boolean)
    const small = new Set(['um', 'uh', 'and', 'so', 'but', 'then', 'also', 'oh', 'ugh', 'ok', 'okay', 'well', 'because', 'erm', 'hmm', 'plus', 'mm'])
    for (const s of [...read('practice'), ...read('strangers-doing')]) {
      const sorted = sort(s.text, trackers, { now: s.now })
      // What stands before a task, "I need to", becomes its box.
      if (sorted.tasks.length) continue
      const out = plain(entriesOf(s.text, sorted, { now: s.now, tracker: (t) => by.get(t) }).map((e) => e.text).join(' '))
      expect(out.filter((w) => !small.has(w)), s.text).toEqual(plain(s.text).filter((w) => !small.has(w)))
    }
  })
  it('knows common things that nobody tracks yet, and gives them no value', () => {
    const [sleep] = trackers.filter((t) => t.tag === 'sleep')
    expect(lines('Slept about seven hours, had a coffee at nine', [sleep])).toEqual(['07:00 [sleep 00:00] Slept about seven hours', '09:00 Had a coffee at nine'])
  })
  it('leaves alone what is already written out', () => {
    expect(isWritten('two coffees #coffee(2)')).toBe(true)
    expect(isWritten('# Plans\n- [ ] tea with mum')).toBe(true)
    expect(isWritten('with @sam +holiday')).toBe(false)
  })
  it('tidies', () => {
    expect(tidy('um, and then uh I went home and')).toBe('I went home')
  })
})
