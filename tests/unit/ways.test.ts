import { describe, expect, it } from 'vitest'
import { stubOf, sumOf, unlike, partsOf } from '../../src/core/compare'
import { bare, binned, Hlc, latest, merge, readRows, write, type Row } from '../../src/core/rows'
import { comes, isAbout, stubFor } from '../../src/core/ways'

const clock = new Hlc('a')
const row = (kind: Row['kind'], id: string, f: Record<string, unknown>) => write(undefined, kind, `${kind}:${id}`, f, clock.stamp(), 5)
const none = () => false

describe('only sending', () => {
  it('takes how people track, and not what they logged', () => {
    for (const kind of ['tracker', 'board', 'setting', 'noun', 'context', 'day', 'theme'] as const) expect(comes(row(kind, 'x', {}), none), kind).toBe(true)
    for (const kind of ['note', 'span', 'said', 'media', 'goal', 'dashboard'] as const) expect(comes(row(kind, 'x', {}), none), kind).toBe(false)
  })
  it('hears what became of things that are here', () => {
    const has = (id: string) => ['note:mine', 'span:run'].includes(id)
    expect(comes(row('note', 'mine', { text: 'changed' }), has)).toBe(true)
    expect(comes(row('note', 'pause', { text: '', span: 'run' }), has)).toBe(true)
    expect(comes(row('note', 'pause', { text: '', span: 'other' }), has)).toBe(false)
    expect(comes(bare(binned(row('note', 'x', { text: 'x' }), clock.stamp())), none)).toBe(true)
  })
  it('knows of the rest without having it, so nothing looks lost', () => {
    const [a, b] = [row('note', 'a', { text: 'a secret' }), row('tracker', 'b', { tag: 'b' })]
    const stub = stubFor(a, undefined)!
    expect(JSON.stringify(stub)).not.toContain('secret')
    expect(sumOf([stub, b])).toBe(sumOf([a, b]))
    expect(unlike([a, b], partsOf([stub, b]))).toEqual([])
    // It cannot be asked for what it does not have.
    expect(unlike([stub, b], partsOf([]))).toEqual([b])
    expect(readRows([stub])).toEqual([])
  })
  it('follows changes, and does not go back to an older one', () => {
    const a = row('note', 'a', { text: 'x' })
    const later = merge(a, write(a, 'note', a.id, { text: 'y' }, clock.stamp()))
    const stub = stubFor(a, undefined)!
    expect(stubFor(a, stub)).toBeUndefined()
    const next = stubFor(later, stub)!
    expect([latest(next), next.stub]).toEqual([latest(later), stubOf(later).stub])
    expect(stubFor(a, next)).toBeUndefined()
  })
})
it('says its name and which pictures it holds, if it only receives', () => {
  expect([row('setting', 'device:me', {}), row('setting', 'device:you', {}), row('media', 'm', {}), row('note', 'n', {})].map((r) => isAbout(r, 'me'))).toEqual([true, false, true, false])
})
