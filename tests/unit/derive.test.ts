import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { derive, regive, ungive, type Rule } from '../../src/core/derive'
import { parse } from '../../src/core/formula'
import { Index, PACKETS } from '../../src/core/index'
import { packs } from '../../src/core/library'
import { countable, packetText, readPacket, repack, unpack } from '../../src/core/packet'
import { tokens } from '../../src/core/text'
import type { Give, Note, Tracker } from '../../src/core/types'
import { counted, type Same } from '../../src/core/units'

const NOW = new Date('2026-06-15T18:00').getTime()
const rules = (...list: string[]): Rule[] => list.map((x) => ({ name: x.split(' = ')[0], is: parse(x.split(' = ')[1])! }))
const from = (list: Rule[], known: Record<string, number>, guesses?: [string, number][]) => Object.fromEntries(derive(list, new Map(Object.entries(known)), guesses))
const tracker = (tag: string, f: Partial<Tracker> = {}): Tracker => ({ id: tag, tag, label: tag, emoji: '•', colour: 'blue', type: 'value', ...f })
const index = (trackers: Tracker[], ...texts: (string | Partial<Note>)[]) =>
  new Index(texts.map((t, i) => ({ id: `n${i}`, at: NOW - 3_600_000 + i * 1000, off: 120, text: '', ...(typeof t === 'string' ? { text: t } : t) })), [], trackers, NOW)
const total = (ix: Index, tag: string) => ix.daily(tag).get(ix.today)

describe('one value from others', () => {
  const coffee = rules('caffeine = grounds * 10')
  it('goes both ways', () => {
    expect(from(coffee, { grounds: 18 })).toEqual({ grounds: 18, caffeine: 180 })
    expect(from(coffee, { caffeine: 95 })).toEqual({ grounds: 9.5, caffeine: 95 })
    expect(from(coffee, {})).toEqual({})
  })
  it('gives the third from any two', () => {
    const speed = rules('speed = distance / time')
    const all = { speed: 10, distance: 5, time: 0.5 }
    for (const gone of Object.keys(all)) expect(from(speed, Object.fromEntries(Object.entries(all).filter(([k]) => k !== gone)))).toEqual(all)
    expect(from(speed, { speed: 10 })).toEqual({ speed: 10 })
  })
  it('goes on from what it found, in whatever order the rules are', () => {
    const chain = ['b = a + 1', 'c = 2 * (b - 3)', 'd = 10 - c / 4']
    for (const list of [rules(...chain), rules(...chain.toReversed())]) {
      expect(from(list, { a: 5 })).toEqual({ a: 5, b: 6, c: 6, d: 8.5 })
      expect(from(list, { d: 8.5 })).toEqual({ a: 5, b: 6, c: 6, d: 8.5 })
    }
  })
  it('never changes what is known, nor makes up what cannot be', () => {
    expect(from(coffee, { grounds: 18, caffeine: 100 })).toEqual({ grounds: 18, caffeine: 100 })
    expect(from(rules('a = b * 0'), { a: 5 })).toEqual({ a: 5 })
    expect(from(rules('a = b * b'), { a: 4 })).toEqual({ a: 4 })
    // Fat and carbs alone are more than all of it.
    expect(from(rules('calories = fat * 9 + carbs * 4 + protein * 4'), { calories: 100, fat: 10, carbs: 10 })).toEqual({ calories: 100, fat: 10, carbs: 10 })
  })
  it('guesses only what does not follow', () => {
    expect(from(rules('calories = n * 80'), { calories: 240 }, [['n', 1]])).toEqual({ calories: 240, n: 3 })
    expect(from(rules('calories = n * 80'), {}, [['n', 1]])).toEqual({ calories: 80, n: 1 })
  })
  it('comes back to where it started', () => {
    const n = fc.double({ min: 0.1, max: 1000, noNaN: true })
    fc.assert(fc.property(n, n, n, (a, k, m) => {
      const list = rules('b = a * k + m', 'c = b / k')
      const there = from(list, { a, k, m })
      expect(from(list, { c: there.c, k, m }).a).toBeCloseTo(a, 5)
    }))
  })
})

const SAME: Same[] = [{ n: 3, unit: 'cookies' }, { n: 1, unit: 'serving' }, { n: 34, unit: 'g' }, { n: 160, unit: 'kcal', tag: 'calories' }, { n: 7, unit: 'g', tag: 'fat' }, { n: 2, unit: 'g', tag: 'fat.saturated' }, { n: 135, unit: 'mg', tag: 'sodium' }]
const cookies = tracker('cookies', { type: 'tick', same: SAME })
const nutrients = [tracker('calories', { unit: 'kcal' }), tracker('fat', { unit: 'g' }), tracker('sodium', { unit: 'g' })]
const all = [cookies, ...nutrients]

describe('what stands on a packet', () => {
  it.each(['#cookies(6)', '#cookies(6 cookies)', '#cookies(2 servings)', '#cookies(68g)', '#cookies(0.068 kg)', '#cookies(320kcal)', '#cookies(1338.88kJ)', '#cookies(#calories(320))', '#cookies(#fat(14g))', '#cookies(#sodium(270mg))'])('%s is all the same', (text) => {
    const ix = index(all, text)
    expect(['cookies', 'calories', 'fat', 'fat.saturated', 'sodium'].map((t) => total(ix, t))).toEqual([6, 320, 14, 4, 0.27].map((n) => expect.closeTo(n, 6)))
  })
  it('counts a tap as one of what comes first', () => {
    expect(total(index(all, '#cookies'), 'calories')).toBeCloseTo(160 / 3)
    const servings = { ...cookies, same: [SAME[1], SAME[0], ...SAME.slice(2)] }
    expect([total(index([servings, ...nutrients], '#cookies'), 'calories'), total(index([servings, ...nutrients], '#cookies(3 cookies)'), 'cookies')]).toEqual([160, 1])
  })
  it('works for something in grams, and says nothing without an amount', () => {
    const granola = tracker('granola', { unit: 'g', same: [{ n: 100, unit: 'g' }, { n: 400, unit: 'kcal', tag: 'calories' }] })
    const ix = index([granola, ...nutrients], '#granola(50)', '#granola(#calories(100))')
    expect([total(ix, 'granola'), total(ix, 'calories')]).toEqual([75, 300])
    expect(index([granola, ...nutrients], '#granola').of('calories')).toEqual([])
  })
  it('does not guess how much something was if the packet cannot say', () => {
    expect(index(all, '#cookies(250ml)').of('calories')).toEqual([])
    const per100 = tracker('spread', { type: 'tick', same: [{ n: 100, unit: 'g' }, { n: 540, unit: 'kcal', tag: 'calories' }] })
    const ix = index([per100, ...nutrients], '#spread', '#spread(15g)')
    expect([total(ix, 'spread'), total(ix, 'calories')]).toEqual([2, 81])
  })
  it('believes what was said over what would follow, and counts it once', () => {
    const ix = index(all, '#cookies(3 #calories(150))')
    expect([total(ix, 'calories'), total(ix, 'fat'), ix.of('calories').length]).toEqual([150, 7, 1])
    expect(ix.of('fat')[0].estimate).toBe(true)
    expect(ix.of('calories')[0].estimate).toBeUndefined()
  })
  it('does not add what is in a meal to what the meal was said to have', () => {
    expect(total(index(all, '#lunch(#calories(800) #cookies(3))'), 'calories')).toBe(800)
    expect(total(index(all, '#lunch(#cookies(3) #cookies.oreo(3))'), 'calories')).toBe(320)
  })
  it('holds for all kinds of it, until one has its own', () => {
    const oreo = tracker('cookies.oreo', { type: 'tick', same: [{ n: 1, unit: 'cookie' }, { n: 53, unit: 'kcal', tag: 'calories' }] })
    expect(total(index(all, '#cookies.digestive(2 servings)'), 'cookies')).toBe(6)
    expect(total(index([...all, oreo], '#cookies.oreo(2)', '#cookies.other(3)'), 'calories')).toBeCloseTo(106 + 160)
  })
  it('is not counted again when someone goes on with the same one', () => {
    expect(total(index(all, '#cookies(3)', { text: '#cookies', more: 'n0' }), 'calories')).toBe(160)
  })
  it('carries on what is not exact', () => {
    const [s] = index(all, '#cookies(2-4 servings)').of('calories')
    expect([s.value, s.by]).toEqual([480, 160])
    expect(index(all, '#cookies(3)').of('calories')[0].by).toBeUndefined()
  })
  it('keeps the parts to itself if asked to, but not what follows', () => {
    const coffee = tracker('coffee', { type: 'tick', apart: true, gives: [{ tag: 'caffeine', formula: 'grounds * 10' }] })
    const ix = index([coffee], '#coffee(#caffeine(95))', '#coffee(#grounds(10))')
    expect([total(ix, 'caffeine'), total(ix, 'grounds')]).toEqual([195, undefined])
  })
  it('works together with formulas', () => {
    const ix = index([{ ...cookies, gives: [{ tag: 'walk', formula: 'calories / 50' }] }, ...nutrients], '#cookies(#walk(6.4))')
    expect(ix.follows(tokens('#cookies(#walk(6.4))')[0]).get(PACKETS)!.value).toBeCloseTo(2)
    expect(total(ix, 'fat')).toBeCloseTo(14)
  })
})

describe('a packet that changes', () => {
  // Notes are a second apart, from here on.
  const START = NOW - 3_600_000
  const next: Same[] = [{ n: 1, unit: 'serving' }, { n: 2, unit: 'cookies' }, { n: 30, unit: 'g' }, { n: 200, unit: 'kcal', tag: 'calories' }]
  const eaten = ['#cookies', '#cookies(2)', '#cookies(30g)', '#cookies(#calories(200))']
  const each = (list: Tracker[], ...texts: string[]) => index(list, ...texts).of('calories').map((s) => Math.round(s.value))
  it('leaves what was logged as it was', () => {
    const now = { ...cookies, ...repack(cookies, next, START + 3500, false) }
    expect(each([now, ...nutrients], ...eaten, ...eaten)).toEqual([...each(all, ...eaten), 200, 400, 200, 200])
    const ix = index([now, ...nutrients], '#cookies(160kcal)', '#x', '#x', '#x', '#cookies(200kcal)')
    // Three cookies then, and one serving now.
    expect(ix.of('cookies').map((s) => s.value)).toEqual([3, 1])
  })
  it('changes that too if asked to, then or later', () => {
    const want = [200, 400, 200, 200]
    expect(each([{ ...cookies, ...repack(cookies, next, START + 9000, true) }, ...nutrients], ...eaten)).toEqual(want)
    const kept = { ...cookies, ...repack(cookies, next, START + 9000, false) }
    expect(each([{ ...kept, ...unpack(kept, START + 9000) }, ...nutrients], ...eaten)).toEqual(want)
  })
  it('keeps each one it ever was, and lets go of one without touching the others', () => {
    const third: Same[] = [{ n: 1, unit: 'serving' }, { n: 300, unit: 'kcal', tag: 'calories' }]
    const two = repack(cookies, next, START + 500, false)
    const three = { ...cookies, ...repack(two, third, START + 1500, false) }
    const eat = ['#cookies(1 serving)', '#cookies(1 serving)', '#cookies(1 serving)']
    expect(each([three, ...nutrients], ...eat)).toEqual([160, 200, 300])
    expect(each([{ ...three, ...unpack(three, START + 1500) }, ...nutrients], ...eat)).toEqual([160, 300, 300])
    expect(each([{ ...three, ...unpack(three, START + 500) }, ...nutrients], ...eat)).toEqual([200, 200, 300])
    // Without any from now on.
    expect(each([{ ...three, ...repack(three, [], START + 2000, false) }, ...nutrients], ...eat)).toEqual([160, 200])
  })
  it('counts for its kinds as well, and one that gets its own keeps what it had until then', () => {
    const now = { ...cookies, ...repack(cookies, next, START + 500, false) }
    expect(each([now, ...nutrients], '#cookies.oreo(1 serving)', '#cookies.oreo(1 serving)')).toEqual([160, 200])
    const ix = index([now, ...nutrients])
    const oreo = { ...tracker('cookies.oreo', { type: 'tick' }), ...repack(ix.def('cookies.oreo')!, [{ n: 1, unit: 'serving' }, { n: 50, unit: 'kcal', tag: 'calories' }], START + 1500, false) }
    expect(each([now, oreo, ...nutrients], '#cookies.oreo(1 serving)', '#cookies.oreo(1 serving)', '#cookies.oreo(1 serving)')).toEqual([160, 200, 50])
  })
})

describe('a formula that changes', () => {
  const START = NOW - 3_600_000
  const ten = { tag: 'caffeine', formula: 'grounds * 10' }
  const coffee = (gives: Give[] | undefined) => [tracker('coffee', { type: 'tick', gives }), tracker('grounds', { unit: 'g' }), tracker('caffeine', { unit: 'mg' })]
  const cup = '#coffee(#grounds(10g))'
  const of = (gives: Give[] | undefined, ...texts: string[]) => index(coffee(gives), ...texts).of('caffeine').map((s) => s.value)
  it('leaves what was logged as it was, also backwards', () => {
    const two = regive([ten], ten, 'grounds * 12', START + 500, false)!
    expect(of(two, cup, cup)).toEqual([100, 120])
    expect(index(coffee(two), '#coffee(#caffeine(120mg))', '#coffee(#caffeine(120mg))').of('grounds').map((s) => s.value)).toEqual([12, 10])
    const three = regive(two, two[1], 'grounds * 15', START + 1500, false)!
    expect(of(three, cup, cup, cup)).toEqual([100, 120, 150])
    expect(of(ungive(three, three[1]), cup, cup, cup)).toEqual([100, 150, 150])
    expect(of(ungive(three, three[0]), cup, cup, cup)).toEqual([120, 120, 150])
    expect(of(regive(three, three[2], undefined, START + 2500, false), cup, cup, cup, cup)).toEqual([100, 120, 150])
  })
  it('changes that too if asked to', () => {
    expect(of(regive([ten], ten, 'grounds * 12', START + 500, true), cup, cup)).toEqual([120, 120])
    expect(regive([ten], ten, undefined, START, true)).toBeUndefined()
  })
  it('says which entries go by an earlier one', () => {
    const ix = index([...coffee(regive([ten], ten, 'grounds * 12', START + 500, false)), { ...cookies, ...repack(cookies, [], START + 900, false) }])
    expect([ix.until('coffee', START), ix.until('coffee', START + 500), ix.until('cookies.oreo', START), ix.until('grounds', START)]).toEqual([START + 500, undefined, START + 900, undefined])
    const kind = index([...coffee(regive([ten], ten, 'grounds * 12', START + 500, false)), tracker('coffee.decaf', { type: 'tick', gives: [{ tag: 'caffeine', formula: 'grounds' }] })])
    expect([kind.until('coffee.decaf', START), kind.until('coffee.filter', START)]).toEqual([undefined, START + 500])
  })
  it('works out a day with the formula of that day', () => {
    const day = 86_400_000
    const notes = [2, 1, 0].map((d) => ({ id: `d${d}`, text: '#calories(500)', at: NOW - d * day, off: 0 }))
    const left = tracker('left', { formula: '2500 - calories', formulaWas: [{ until: NOW - day, formula: '2000 - calories' }], unit: 'kcal' })
    expect([...new Index(notes, [], [...nutrients, left], NOW).daily('left').values()]).toEqual([1500, 2000, 2000])
  })
})

describe('reading a label', () => {
  const say = (text: string, name = '') => packetText(readPacket(text, [], name), (t) => t)
  it.each([
    ['1 serving = 3 cookies = 34 g = 160 kcal, fat 7 g, sodium 135 mg', '3 cookies = 1 serving = 34 g, 160 kcal, fat 7 g, sodium 135 mg'],
    ['Serving Size: 1 oz. (28g/About 15 chips)\nCalories 160 Calories from Fat 90\nTotal Fat 10g 16%  Saturated Fat 1.5g 8%', '1 serving = 28 g = 15 chips, 160 kcal, fat.saturated 1.5 g, fat 10 g'],
    ['Per 100 g: Energy 2252 kJ / 539 kcal, Fat 30.9 g, of which saturates 10.6 g, Salt 0,107 g\nPortion 20 g', '100 g = 5 serving, 539 kcal, fat 30.9 g, fat.saturated 10.6 g, salt 0.107 g'],
    ['Typical values per 100g per 30g serving\nEnergy 1500kJ 450kJ\nFat 2.0g 0.6g', '100 g, 1500 kJ, fat 2 g'],
    ['1 medium banana = 118 g = 105 kcal, magnesium 32 mg', '1 banana = 118 g, 105 kcal, magnesium 32 mg'],
    ['160 kcal, 7 g fat, 25 g carbs', '1 serving, 160 kcal, fat 7 g, carbs 25 g'], ['1 can = 330 ml = 0 kcal', '1 can = 330 ml, 0 kcal'],
    ['hello there', ''], ['Best before 2027', ''], ['', ''],
  ])('%s', (text, want) => expect(say(text, 'cookies')).toBe(want))
  it('takes a whole one, as a phone copies it out of a photo', () => {
    const label = `Nutrition Facts\nabout 8 servings per container\nServing size ⅔ cup (55g)\nAmount per serving\nCalories 230\n% Daily Value*\nTotal Fat 8g 10%\nSaturated Fat 1g 5%\nTrans Fat 0g\nCholesterol 0mg 0%\nSodium 160mg 7%\nTotal Carbohydrate 37g 13%\nDietary Fiber 4g 14%\nTotal Sugars 12g\nIncludes 10g Added Sugars 20%\nProtein 3g\nVitamin D 2mcg 10%\nCalcium 260mg 20%\nIron 8mg 45%\nPotassium 240mg 6%\n* The % Daily Value (DV) tells you how much a nutrient in a serving of food contributes to a daily diet. 2,000 calories a day is used for general nutrition advice.`
    expect(say(label)).toBe('1 serving = 0.667 cup = 55 g, 230 kcal, fat 8 g, fat.saturated 1 g, sodium 160 mg, carbs 37 g, carbs.fiber 4 g, carbs.sugar 12 g, carbs.sugar.added 10 g, protein 3 g, vitamin_d 2 mcg, calcium 260 mg, iron 8 mg, potassium 240 mg')
  })
  it('uses the trackers there are', () => {
    expect(readPacket('1 bar = 200 kcal, protein 20 g', [{ tag: 'kcal_in', label: 'Calories' }, { tag: 'prot', label: 'Protein' }]).map((s) => s.tag)).toEqual([undefined, 'kcal_in', 'prot'])
  })
  it('can be read again as it is written', () => {
    const pack = packs.find((p) => p.id === 'packet')!
    const { same } = pack.trackers[0]
    const label = (tag: string) => pack.trackers.find((t) => t.tag === tag)!.label
    expect(readPacket(packetText(same!, label), [], 'cookies')).toEqual(same)
    expect(countable(same).map((s) => counted(1, s.unit))).toEqual(['1 cookie', '1 serving'])
  })
})
