import * as fc from 'fast-check'
import { expect, it } from 'vitest'
import { Days } from '../../src/core/days'
import { Index } from '../../src/core/index'
import { DAY, HOUR } from '../../src/core/time'
import { demoIndex, NOW, trackers } from './made-up'

it('is the same whether it is worked out at once or in two parts', async () => {
  await fc.assert(
    fc.property(fc.integer({ min: 1, max: 50 }), fc.integer({ min: 0, max: 62 * 24 }), fc.boolean(), (seed, back, bySleep) => {
      const all = demoIndex(60, seed)
      const edge = NOW - back * HOUR
      const calendar = new Days(4, bySleep ? all.spans.filter((s) => s.tag === 'sleep') : undefined, NOW)
      const part = (old: boolean) => [all.notes.filter((n) => n.at < edge === old), all.spans.filter((s) => (s.end ?? Infinity) < edge === old)] as const
      const whole = new Index(all.notes, all.spans, trackers, NOW, 4, bySleep)
      const before = new Index(...part(true), trackers, NOW, 4, bySleep, { calendar })
      const both = new Index(...part(false), trackers, NOW, 4, bySleep, { calendar, before })
      expect(both.notes).toEqual(whole.notes)
      expect(both.spans).toEqual(whole.spans)
      expect(both.days).toEqual(whole.days)
      expect(new Map([...both.bySpan].sort())).toEqual(new Map([...whole.bySpan].sort()))
      expect([...both.samples.keys()].sort()).toEqual([...whole.samples.keys()].sort())
      for (const tag of whole.samples.keys()) {
        expect(both.of(tag)).toEqual(whole.of(tag))
        expect(both.daily(tag)).toEqual(whole.daily(tag))
      }
      for (let d = 0; d < 4; d++) {
        const day = whole.dayOf(edge + d * DAY - DAY)
        const flat = (x: Index) => [x.on(day).notes.map((n) => n.id).sort(), x.on(day).spans.map((s) => s.id).sort()]
        expect(flat(both)).toEqual(flat(whole))
      }
    }),
    { numRuns: 60 },
  )
})
