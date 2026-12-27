import { describe, expect, it } from 'vitest'
import { asked } from '../../src/models/find'
import { Meanings, phrases } from '../../src/models/meanings'
import { RATE, stretches, withoutPauses } from '../../src/models/speech'
import { trackers } from './made-up'

/** What surrounds the models. The models themselves are measured in `tests/bench` and tried in `tests/e2e`. */
describe('related words', () => {
  // Three words in two dimensions: food points one way, music the other.
  const words = ['[UNK]', 'sweet', '##s', 'candy', 'guitar', 'back', 'pain']
  const table = [[0, 0], [100, 0], [10, 0], [90, 20], [0, 100], [70, 70], [70, -70]]
  const bytes = new Uint8Array(words.length * 4 + words.length * 2)
  new Float32Array(bytes.buffer, 0, words.length).fill(0.01)
  new Int8Array(bytes.buffer, words.length * 4).set(table.flat())
  const m = new Meanings(words, bytes.buffer)
  it('finds the closest words, and where they stand', () => {
    const [sweets, guitar] = m.closest('way too much candy', ['Sweets', 'guitar'])
    expect(sweets).toMatchObject({ text: 'candy', from: 13, to: 18 })
    expect(sweets.sure).toBeGreaterThan(0.9)
    expect(guitar.sure).toBeLessThan(0.3)
  })
  it('does not take half of a name for the whole', () => {
    expect(m.closest('I am back', ['back pain'])[0].sure).toBe(0)
  })
  it('does not begin or end with words that say nothing', () => {
    expect(phrases('I had the soup').map((p) => p.text)).toEqual(['soup'])
  })
})
it('asks models only about what no list of words covers', () => {
  const tags = asked([...trackers, { id: 'g', tag: 'guitar', label: 'Guitar', emoji: '🎸', colour: 'blue', type: 'timer' }]).map((t) => t.tag)
  expect(tags).toContain('guitar')
  for (const t of ['coffee', 'sleep', 'mood', 'checkin', 'plan']) expect(tags).not.toContain(t)
})
it('cuts long recordings where it is quiet', () => {
  const sound = new Float32Array(RATE * 40).fill(0.5)
  sound.fill(0, RATE * 20, RATE * 20.4)
  const parts = stretches(sound)
  expect(parts.map((p) => Math.round(p.length / RATE))).toEqual([20, 20])
  expect(parts.reduce((n, p) => n + p.length, 0)).toBe(sound.length)
})
it('leaves out long pauses, whatever noise there is in the room', () => {
  const noise = (secs: number, loud: number) => Float32Array.from({ length: RATE * secs }, (_, i) => Math.sin(i * i) * loud)
  const sound = new Float32Array([...noise(1, 0.01), ...noise(3, 0.3), ...noise(4, 0.01), ...noise(2, 0.3), ...noise(7, 0.01)])
  const left = withoutPauses(sound).length / RATE
  expect(left).toBeGreaterThan(5.5)
  expect(left).toBeLessThan(6.5)
  expect(withoutPauses(noise(3, 0.3))).toHaveLength(RATE * 3)
})
