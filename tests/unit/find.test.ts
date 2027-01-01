import { expect, test } from 'vitest'
import { fitting, partOf, promptFor } from '../../src/core/prompts'

test('questions fit the time of day, and own ones come first', () => {
  expect([0, 300, 800, 1100, 1400].map(partOf)).toEqual(['night', 'morning', 'afternoon', 'evening', 'night'])
  const own = [{ text: 'Mine', at: 'evening' as const }, { text: 'Always' }]
  expect(fitting(own, 1100).map((p) => p.text)).toEqual(['Mine', 'Always'])
  expect(fitting(own, 600).map((p) => p.text)).toEqual(['Always'])
  // Nothing of theirs for now: one of ours.
  expect(fitting([own[0]], 600).every((p) => !p.at || p.at === 'morning')).toBe(true)
  expect(promptFor([], '2026-05-01', 600)).toEqual(promptFor([], '2026-05-01', 660))
  expect(promptFor([], '2026-05-01', 600, 1)).not.toEqual(promptFor([], '2026-05-01', 600))
})
