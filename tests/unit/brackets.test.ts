import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { lastAt, slotsOf, spellOut, splitOf, whenOf, type World } from '../../src/core/brackets'
import { Index } from '../../src/core/index'
import { readValue, tokens } from '../../src/core/text'
import { DAY, exact, HOUR, likelyLength, MIN, readLength } from '../../src/core/time'
import type { Tracker } from '../../src/core/types'

const t = (tag: string, f: Partial<Tracker> = {}): Tracker => ({ id: tag, tag, label: tag, emoji: '•', colour: 'blue', type: 'value', ...f })
const all = [
  t('systolic', { unit: 'mmHg', math: 'mean' }), t('diastolic', { unit: 'mmHg', math: 'mean' }), t('bp', { type: 'form', items: ['systolic', 'diastolic'] }),
  t('distance', { unit: 'km' }), t('effort', { type: 'range', min: 1, max: 10, maxLabel: 'All out' }), t('run', { type: 'timer', ask: { end: ['distance', 'effort'] } }),
  t('reps'), t('weight', { unit: 'kg', math: 'mean' }), t('lift', { type: 'tick', parts: ['reps', 'weight'] }),
  t('grounds', { unit: 'g', sizes: [{ name: 'scoop', n: 10, unit: 'g' }] }), t('water', { unit: 'ml' }), t('milk', { unit: 'ml' }), t('coffee', { type: 'tick', parts: ['grounds', 'water', 'milk'] }),
  t('mood', { type: 'range', min: 1, max: 5, minLabel: 'Low', maxLabel: 'Great' }), t('walked', { type: 'yesno' }), t('ate', { type: 'choice', picks: ['lunch', 'late lunch'] }), t('thought', { type: 'text' }),
  t('checkin', { type: 'form', items: ['mood', 'effort', 'walked', 'ate', 'thought'] }), t('meds', { type: 'tick' }), t('sleep', { type: 'timer' }), t('screen', { unit: 'min' }),
]
const byTag = new Map(all.map((x) => [x.tag, x]))
const world: World = { tracker: (tag) => byTag.get(tag), usual: (tag) => (tag === 'run' ? 28 * MIN : undefined) }
const NOW = new Date('2026-06-15T18:00').getTime()
const day = (...texts: string[]) => {
  const ix = new Index(texts.map((text, i) => ({ id: `n${i}`, at: NOW - HOUR + i, off: 120, text })), [], all, NOW)
  return (tag: string) => ix.daily(tag).get(ix.today)
}

describe('one value', () => {
  it.each([
    ['~3', { kind: 'number', n: 3, about: true }], ['3?', { kind: 'number', n: 3, about: true }], ['3-5', { kind: 'number', n: 4, about: true, by: 1 }], ['10–15 km', { kind: 'number', n: 12.5, unit: 'km', about: true, by: 2.5 }],
    ['1,5', { kind: 'number', n: 1.5 }], ['1,500', { kind: 'number', n: 1500 }], ['12€', { kind: 'number', n: 12, unit: '€' }],
    ['3x8', { kind: 'number', n: 24, times: 3 }], ['2 × 330ml', { kind: 'number', n: 660, unit: 'ml', times: 2 }],
    ['8am', { kind: 'clock', minute: 480 }], ['12:30am', { kind: 'clock', minute: 30 }], ['at 8:15', { kind: 'clock', minute: 495 }],
    ['10pm-6am', { kind: 'between', from: 1320, to: 360 }], ['11-1pm', { kind: 'between', from: 660, to: 780 }], ['10:30-6:15am', { kind: 'between', from: 1350, to: 375 }],
    ['20-30m', { kind: 'length', ms: 25 * MIN, about: true, by: 5 * MIN }],
    // These are what they were before.
    ['5-3', { kind: 'number', n: 2 }], ['10+15', { kind: 'number', n: 25 }], ['1/2', { kind: 'number', n: 0.5 }], ['3 days', { kind: 'number', n: 3, unit: 'days' }], ['warm-up only', { kind: 'word', word: 'warm-up only' }],
    // Not two thousand and thirteen.
    ['2026-12-01', { kind: 'word', word: '2026-12-01' }], ['8,6,5', { kind: 'word', word: '8,6,5' }], ['25:00pm', { kind: 'word', word: '25:00pm' }],
  ])('%s', (raw, want) => expect(readValue(raw)).toEqual(want))
  it('leaves Nomie its own reading', () => {
    expect([readValue('3-5', true), readValue('35:00', true)]).toEqual([{ kind: 'number', n: -2 }, { kind: 'length', ms: 35 * HOUR }])
  })
  it('reads lengths down to the millisecond and up to days', () => {
    expect(['1:02:03.5', '28:30.5', '35:00', '23:00', '2d 3h', '1:02:03:04', '1h30', '12.5s', '450ms', '90'].map(readLength)).toEqual(
      [3_723_500, 1_710_500, 35 * MIN, 23 * HOUR, 51 * HOUR, DAY + 2 * HOUR + 3 * MIN + 4000, 90 * MIN, 12_500, 450, 90 * MIN])
    expect([exact(12_500), exact(28 * MIN + 30_000), exact(90 * MIN)]).toEqual(['12.5 s', '28 min 30 s', '1 h 30 min'])
  })
  it('knows a run from a night by how long they usually are', () => {
    expect([likelyLength('23:00', 28 * MIN), likelyLength('23:00'), likelyLength('7:45', 8 * HOUR), likelyLength('2:00', 90_000), likelyLength('0:23:00', 8 * HOUR)]).toEqual([23 * MIN, 23 * HOUR, 7.75 * HOUR, 2 * MIN, 23 * MIN])
  })
  it('never fails, whatever is typed', () => {
    fc.assert(fc.property(fc.array(fc.constantFrom('1', '23', '5', ':', '.', ',', '-', '/', 'x', '~', '?', ' ', 'am', 'km', 'h', 'm', 'at ', '€', 'good', '(', ')'), { maxLength: 9 }).map((x) => x.join('')), fc.constantFrom(...all.map((x) => x.tag)), (raw, tag) => {
      const v = readValue(raw)
      if ('n' in v) expect(Number.isFinite(v.n)).toBe(true)
      if ('ms' in v) expect(Number.isFinite(v.ms)).toBe(true)
      const once = spellOut(`#${tag}(${raw}) end`, world)
      expect(once.startsWith(`#${tag}`) && once.endsWith(' end')).toBe(true)
      // Saving it again changes nothing.
      expect(spellOut(once, world)).toBe(once)
    }), { numRuns: 3000 })
  })
})

describe('several values', () => {
  it.each([
    ['#bp(120/80)', '#bp(#systolic(120) #diastolic(80))'], ['#bp(120 80)', '#bp(#systolic(120) #diastolic(80))'], ['#bp(80/120)', '#bp(#systolic(80) #diastolic(120))'],
    ['#run(5km 28:00)', '#run(0:28:00 #distance(5km))'], ['#run(28:00, 5 km)', '#run(0:28:00 #distance(5 km))'], ['#run(5 23:00 all out)', '#run(0:23:00 #distance(5km) #effort(10))'],
    ['#run(5km 7:10-7:45)', '#run(7:10-7:45 #distance(5km))'],
    ['#lift(3x8 40kg)', '#lift(3 #reps(3x8) #weight(40kg))'], ['#lift(3x8x40kg)', '#lift(3 #reps(3x8) #weight(40kg))'], ['#lift(8 × 40 kg)', '#lift(#reps(8) #weight(40 kg))'],
    ['#coffee(18g 300ml)', '#coffee(#grounds(18g) #water(300ml))'], ['#coffee(300ml 2 scoops)', '#coffee(#grounds(2 scoops) #water(300ml))'], ['#coffee(2 18g)', '#coffee(2 #grounds(18g))'],
    ['#coffee(18g #milk(20ml))', '#coffee(#grounds(18g) #milk(20ml))'],
    ['#checkin(great 7 yes late lunch)', '#checkin(#mood(5) #effort(7) #walked(1) #ate(late lunch))'], ['#checkin(4/5 slept like a log)', '#checkin(#mood(4) #thought(slept like a log))'],
    ['Lunch #plate(#coffee(18g 300ml)) @sam', 'Lunch #plate(#coffee(#grounds(18g) #water(300ml))) @sam'],
    ['#mood(great) #mood(4/5) #mood(50%)', '#mood(5) #mood(4) #mood(3)'],
  ])('%s', (text, want) => expect(spellOut(text, world)).toBe(want))

  it('stay as they are if anything is left over, or if it was one value all along', () => {
    for (const text of ['#bp(120/80/60)', '#bp(foo)', '#coffee(18g latte)', '#coffee(2)', '#coffee(1/2)', '#coffee', '#water(12oz)', '#ate(late lunch)', '#unknown(5km 28:00)', '#mood(4)']) expect(spellOut(text, world)).toBe(text)
    expect(splitOf(tokens('#coffee(18g latte)')[0], world)?.left).toEqual(['latte'])
  })
  it('count under their own names', () => {
    const total = day(spellOut('#bp(120/80) #lift(3x8 40kg) #coffee(18g 300ml)', world))
    expect(['systolic', 'diastolic', 'lift', 'reps', 'weight', 'coffee', 'grounds', 'water'].map(total)).toEqual([120, 80, 3, 24, 40, 1, 18, 300])
  })
  it('go to what a stopwatch asks when it ends', () => expect(slotsOf(byTag.get('run')!)).toEqual(['distance', 'effort']))
})

describe('when it was', () => {
  const when = (raw: string, tag = 'meds') => whenOf(raw, byTag.get(tag)!)
  it('is taken out of the bracket', () => {
    expect([when('8am'), when('2 at 8:15'), when('8:15pm 2'), when('8:15'), when('8:15', 'screen'), when('2'), when('8am', 'sleep')]).toEqual([{ minute: 480, rest: '' }, { minute: 495, rest: '2' }, { minute: 1215, rest: '2' }, { minute: 495, rest: '' }, undefined, undefined, undefined])
  })
  it('is the last time it was that late', () => {
    const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0)
    expect([lastAt(8 * 60, NOW, midnight), lastAt(23 * 60, NOW, midnight)]).toEqual([new Date('2026-06-15T08:00').getTime(), new Date('2026-06-14T23:00').getTime()])
  })
})

describe('what nobody said', () => {
  it('is not made up', () => {
    // One coffee is one. One out of five, or one millilitre, is not what anybody meant.
    const total = day('#coffee #mood #water #weight #walked')
    expect(['coffee', 'mood', 'water', 'weight', 'walked'].map(total)).toEqual([1, undefined, undefined, undefined, 1])
  })
  it('is not the same as none', () => {
    const ix = new Index([['#water(200)', 2], ['#water', 1], ['#coffee', 0]].map(([text, back], i) => ({ id: `n${i}`, at: NOW - HOUR - Number(back) * DAY, off: 120, text: String(text) })), [], all, NOW)
    expect([...ix.daily('water').values()]).toEqual([200, 0])
    expect(day('#water(0)')('water')).toBe(0)
    expect(day('#coffee(none)')('coffee')).toBe(0)
  })
  it('is left out if it cannot be read', () => {
    const total = day('#water(lots)', '#water(200)', '#distance(28:00)', '#distance(3)', '#coffee(8:15)', '#coffee(latte)')
    expect([total('water'), total('distance'), total('coffee')]).toEqual([200, 3, 2])
    expect(day('#bp(120/80/60)')('bp')).toBe(1)
  })
  it('and a no is a no', () => {
    expect(['no', 'nope', 'skipped', 'yes', '0', 'perhaps'].map((x) => day(`#walked(${x})`)('walked'))).toEqual([0, 0, 0, 1, 0, undefined])
  })
  it('takes a number alone for minutes, as the control does', () => {
    expect([day('#sleep(90)')('sleep'), day('#sleep(2d)')('sleep'), day('#screen(1h 30m)')('screen'), day('#sleep(23:10-6:50)')('sleep')]).toEqual([90 * MIN, 2 * DAY, 90, 460 * MIN])
  })
})
