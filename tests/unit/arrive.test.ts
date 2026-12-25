import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { arrive, type There } from '../../src/core/arrive'
import { Index } from '../../src/core/index'
import { check, migrate, study } from '../../src/core/migrate'
import { readNomie } from '../../src/core/nomie'
import { patterns, report, type Outcome } from '../../src/core/patterns'
import type { Note, Tracker } from '../../src/core/types'
import { years } from '../nomie-years'

const backup = readNomie(years(0.2).json)
const s = study(backup)
const result = migrate(s, s.plan)
const empty: There = { notes: [], spans: [], trackers: [], tiles: [], has: () => false }
const mood: Tracker = { id: 'mood', tag: 'mood', label: 'My mood', emoji: '🙂', colour: 'yellow', type: 'range', min: 1, max: 5, input: 'faces', minLabel: 'bad' }
const own: Note = { id: 'a', at: Date.parse('2026-06-01T10:00Z'), off: 120, text: 'fine #mood(4)' }
const tracker = (there: There, tag: string) => arrive(result, there).write.find((c) => c.kind === 'tracker' && c.id === tag)?.fields as Partial<Tracker> | undefined

describe('what is brought in meets what is here', () => {
  it('goes by Nomie for a tracker nobody has used here', () => {
    expect(tracker({ ...empty, trackers: [mood] }, 'mood')).toMatchObject({ label: 'Mood', min: 1, max: 10, input: undefined, minLabel: undefined })
  })
  it('leaves a tracker alone that is in use, and only makes room for the values', () => {
    expect(tracker({ ...empty, trackers: [mood], notes: [own] }, 'mood')).toEqual({ type: 'range', min: 1, max: 10 })
  })
  it('adds only what is new the second time, and does not bring back what was deleted', () => {
    const [gone, ...kept] = result.notes
    const newest = kept.pop()!
    const there: There = { ...empty, notes: kept, spans: result.spans, trackers: result.trackers.map((t) => ({ ...t, id: t.tag })), has: (kind, id) => id === gone.id || (kind === 'note' ? kept.some((n) => n.id === id) : result.spans.some((x) => x.id === id)) }
    expect(arrive(result, there).write).toEqual([{ kind: 'note', id: newest.id, fields: expect.objectContaining({ text: newest.text }) }])
  })
  it('clears away trackers of an early version, which nothing could find', () => {
    expect(arrive(result, { ...empty, trackers: [{ ...mood, id: 'tracker:mood' }] }).drop).toEqual([{ kind: 'tracker', id: 'tracker:mood' }])
  })
})

describe('years in a few patterns', () => {
  const list = patterns(s, result)
  it('puts every log into one of them', () => {
    expect(list.reduce((n, p) => n + p.n, 0)).toBe(backup.logs.length)
    expect(list.length).toBeLessThan(backup.logs.length / 10)
  })
  it('shows what became of each', () => {
    const sleep = list.find((p) => p.shape === '#sleep(0.0)')!.examples[0]
    expect(sleep).toMatchObject({ before: expect.stringMatching(/^#sleep\(\d+\.\d\)$/), after: undefined, times: [{ tag: 'sleep', end: sleep.at }] })
    expect(list.find((p) => p.shape === '#work_end')!.examples[0].times).toEqual([expect.objectContaining({ tag: 'work' })])
  })

  const { logs, ...rest } = backup
  const index = new Index(result.notes, result.spans, result.trackers.map((t) => ({ ...t, id: t.tag })), logs.at(-1)!.at, 4, true)
  const outcome: Outcome = { plan: s.plan, seen: s.seen, backup: rest, logs: { n: logs.length, first: logs[0].at, last: logs.at(-1)!.at }, notes: result.notes.length, spans: result.spans.length, lengths: 0, renamed: [], differences: check(result, index), patterns: list, rare: 0 }
  it('tells nothing personal in the report', () => {
    const text = report(outcome, new Set([list[0].shape]), false)
    expect(text).toContain(`${logs.length} logs over 74 days`)
    expect(text).toContain('Marked as wrong')
    for (const word of ['mood', 'Mood', 'sleep', 'work', 'coffee', 'ada', 'holiday', 'bridge', 'mum', 'Sunny', '2026']) expect(text, word).not.toMatch(new RegExp(`\\b${word}`))
    const values = [...new Set(logs.flatMap((l) => l.text.match(/\d{2,}(\.\d)?/g) ?? []))].filter((v) => v.length > 3)
    expect(values.filter((v) => text.includes(v))).toEqual([])
    expect(report(outcome, new Set(), true)).toContain('mood')
  })
  it('does the same for a genuine backup', () => {
    const b = readNomie(readFileSync('tests/fixtures/nomie6.1-backup-now.json', 'utf8'))
    const x = study(b)
    expect(patterns(x, migrate(x, x.plan)).reduce((n, p) => n + p.n, 0)).toBe(b.logs.length)
  })
})
