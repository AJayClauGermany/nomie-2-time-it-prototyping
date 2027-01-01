import { expect, it } from 'vitest'
import { bundles, wordsOf } from '../../src/core/bin'

const one = (kind: 'note' | 'span' | 'media' | 'said' | 'tracker', id: string, value: object, at = 1000) => ({ kind, id, at, value })

it('puts together what was deleted in one go', () => {
  const run = one('span', 's', { tag: 'run', said: 'q' })
  const list = [run, one('note', 'lap', { text: '', span: 's', media: ['m'] }), one('media', 'm', {}), one('said', 'q', { text: 'I ran' }), one('note', 'other', { text: 'Hello', span: 'x' })]
  const got = bundles(list).map((b) => [b.first.id, b.with.map((x) => x.id).sort()])
  expect(got).toEqual([['s', ['lap', 'm', 'q']], ['other', []]])
})
it('keeps apart what was deleted another day', () => {
  const list = [one('note', 'lap', { text: 'x', span: 's' }, 1000), one('span', 's', { tag: 'run' }, 90_000)]
  expect(bundles(list)).toHaveLength(2)
})
it('goes round in no circle', () => {
  expect(bundles([one('note', 'a', { text: 'x', said: 'q', media: ['m', 'm'] }), one('said', 'q', { text: 'x', media: ['m'] }), one('media', 'm', {})])).toHaveLength(1)
})
it('says which one it was', () => {
  expect([one('note', 'a', { text: ' Hi ' }), one('tracker', 't', { label: 'Tea' }), one('media', 'm', {})].map(wordsOf)).toEqual(['Hi', 'Tea', 'm'])
})
