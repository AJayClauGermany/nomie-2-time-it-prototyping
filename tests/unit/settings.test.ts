import { expect, test } from 'vitest'
import { isPin, makePin, waitAfter } from '../../src/core/pin'
import { inSystem, other, roundStep } from '../../src/core/system'
import { packs } from '../../src/core/library'

const named = (tag: string) => packs.flatMap((p) => p.trackers).find((t) => t.tag === tag)!

test('what is added follows the system of units, with round steps and ends', () => {
  expect(inSystem(named('weight'), 'imperial')).toMatchObject({ unit: 'lb', min: 0, max: 440, step: 5 })
  expect(inSystem(named('body_weight'), 'imperial')).toMatchObject({ unit: 'lb', step: 0.2, max: 660 })
  expect(inSystem(named('odometer'), 'imperial')).toMatchObject({ unit: 'mi', step: 1, max: 1_200_000 })
  expect(inSystem(named('milk'), 'imperial')).toMatchObject({ unit: 'fl oz', step: 0.5 })
  expect(inSystem({ tag: 't', label: 'T', emoji: '', colour: 'blue', type: 'value', unit: '°C', min: 35, max: 42, step: 0.1 }, 'imperial')).toMatchObject({ unit: '°F', min: 95, max: 110, step: 0.2 })
  // Nothing to change: theirs already, food, and what is counted.
  for (const tag of ['caffeine', 'grounds', 'mood']) expect(inSystem(named(tag), 'imperial')).toBe(named(tag))
  expect(inSystem(named('weight'), 'metric')).toBe(named('weight'))
  expect([other('stone', 'metric'), other('lb', 'metric'), other('glasses', 'metric'), other(undefined, 'metric')]).toEqual(['kg', 'kg', undefined, undefined])
  expect([0.31, 1.69, 5.5, 14].map(roundStep)).toEqual([0.2, 2, 5, 10])
})
test('a PIN can be checked but not read, and guessing gets slow', async () => {
  const p = await makePin('1234', 1000)
  expect(JSON.stringify(p)).not.toContain('1234')
  expect([await isPin('1234', p), await isPin('1235', p)]).toEqual([true, false])
  expect((await makePin('1234', 1000)).hash).not.toBe(p.hash)
  expect([4, 5, 6, 30].map(waitAfter)).toEqual([0, 30_000, 60_000, 1_800_000])
})
