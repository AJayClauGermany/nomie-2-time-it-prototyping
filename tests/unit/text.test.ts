import { describe, expect, it } from 'vitest'
import { arithmetic } from '../../src/core/formula'
import { flat, insideOf, prose, toTag, token, tokens } from '../../src/core/text'
import { HOUR, MIN } from '../../src/core/time'

const read = (s: string) => tokens(s).map((t) => [t.type[0] + ':' + t.name, t.value] as const)

describe('tokens', () => {
  it.each([
    ['#coffee', { kind: 'none' }],
    ['#water(2)', { kind: 'number', n: 2 }],
    ['#walk(1.6mile)', { kind: 'number', n: 1.6, unit: 'mile' }],
    ['#lunch($12)', { kind: 'number', n: 12, unit: '$' }],
    ['#water(12 fl oz)', { kind: 'number', n: 12, unit: 'fl oz' }],
    ['#mood(-2)', { kind: 'number', n: -2 }],
    ['#pushups(10+15)', { kind: 'number', n: 25 }],
    ['#sleep(07:45:00)', { kind: 'length', ms: 7.75 * HOUR }],
    ['#sleep(7:45)', { kind: 'length', ms: 7.75 * HOUR }],
    ['#run(35m)', { kind: 'length', ms: 35 * MIN }],
    ['#run(1h 5m)', { kind: 'length', ms: 65 * MIN }],
    ['#run(7:10-7:45)', { kind: 'between', from: 430, to: 465 }],
    ['#sleep(23:10–6:50)', { kind: 'between', from: 1390, to: 410 }],
    ['#plan(legs)', { kind: 'word', word: 'legs' }],
    ['#plan(warm-up only)', { kind: 'word', word: 'warm-up only' }],
  ])('%s', (text, value) => expect(tokens(text)[0].value).toEqual(value))

  it('finds people and contexts, wherever they end', () => {
    expect(read("Lunch (with @alice, @bob's sister) +holiday(3)!").map((x) => x[0])).toEqual(['p:alice', 'p:bob', 'c:holiday'])
  })
  it('leaves look-alikes alone', () => {
    expect(read('bob@example.com issue#42 #1 a+b C# https://x.y/#top 1+1')).toEqual([])
  })
  it('says where each one is', () => {
    const text = 'Good #mood(4) today'
    const [t] = tokens(text)
    expect(text.slice(t.from, t.to)).toBe('#mood(4)')
  })
  it('keeps emoji and accents in names', () => {
    expect(read('#café #👩‍🚀 @zoë').map((x) => x[0])).toEqual(['t:café', 't:👩‍🚀', 'p:zoë'])
  })
  it('reads kinds of things, without taking the end of a sentence for one', () => {
    expect(read('Had #chips.lays.cool_ranch(30g). Then #coffee. And @home.kitchen').map((x) => x[0])).toEqual(['t:chips.lays.cool_ranch', 't:coffee', 'p:home.kitchen'])
    expect(tokens('#v2.5')[0].name).toBe('v2')
  })
  it('reads what something was made of, as deep as it goes', () => {
    const text = 'Lunch #sandwich(2 #bread(2 slices) #sauce(#mayo(10g), #mustard), @sam) and #tea'
    const [s, tea] = tokens(text)
    expect(s).toMatchObject({ name: 'sandwich', value: { kind: 'number', n: 2 }, raw: '2' })
    expect(s.parts!.map((p) => [p.name, p.value.kind, p.parts?.map((q) => q.name)])).toEqual([['bread', 'number', undefined], ['sauce', 'none', ['mayo', 'mustard']], ['sam', 'none', undefined]])
    expect(flat([s, tea]).map((t) => text.slice(t.from, t.to))).toEqual([text.slice(6, text.indexOf(' and')), '#bread(2 slices)', '#sauce(#mayo(10g), #mustard)', '#mayo(10g)', '#mustard', '@sam', '#tea'])
    expect(prose(text)).toBe('Lunch and')
    expect(token('sandwich', 2, insideOf(text, s))).toBe('#sandwich(2 #bread(2 slices) #sauce(#mayo(10g), #mustard) @sam)')
  })
  it('takes a bracket that nobody closed for text', () => {
    expect(read('#water(2 and #tea(1)')).toEqual([['t:water', { kind: 'none' }], ['t:tea', { kind: 'number', n: 1 }]])
  })
  it('gives back what was written', () => {
    expect(tokens(token('plan', 'push (heavy)\nday'))[0].value).toEqual({ kind: 'word', word: 'push  heavy  day' })
  })
})

describe('text', () => {
  it('separates the sentence from the numbers', () => {
    expect(prose('Long walk #walked with @sam, #mood(4) felt good.')).toBe('Long walk with @sam, felt good.')
  })
  it('makes tags from labels', () => {
    expect(['Went well', '  Café au lait ', '5k run', '🧘'].map(toTag)).toEqual(['went_well', 'café_au_lait', '_5k_run', '🧘'])
  })
  it('calculates, and nothing more', () => {
    const names = (n: string) => (n === 'sleep' ? 7 : null)
    expect(arithmetic('8h - sleep', names)).toBe(1)
    expect(arithmetic('(sleep + 30m) * 2', names)).toBe(15)
    for (const bad of ['alert(1)', '1 +', 'nope', '2 ** 3', '', '1/0', 'constructor']) expect(arithmetic(bad, names)).toBeNull()
  })
})
