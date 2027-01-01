import { globSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { texts, wanted, wrap } from '../../scripts/texts.mjs'
import { guess, low, speak, t } from '../../src/lang/lang'

const lists = Object.fromEntries(['de', 'it', 'zh'].map((l) => [l, JSON.parse(readFileSync(`src/lang/${l}.json`, 'utf8')) as Record<string, string>]))
const keys = (code: string, file = 'src/a.svelte') => texts(code, file).map((x) => x.key)
const known = (code: string, file = 'src/a.svelte') => wrap(code, file, new Set(keys(code, file)), './l')
afterEach(() => speak('en', undefined))

describe('the lists', () => {
  const all = new Map(globSync('src/**/*.{svelte,ts}').filter(wanted).flatMap((f) => texts(readFileSync(f, 'utf8'), f).map((x) => [x.key.trim(), f] as const)))
  for (const [lang, list] of Object.entries(lists)) {
    it(`have every text in ${lang}, and nothing that is gone`, () => {
      expect([...all].filter(([k]) => !list[k]).map(([k, f]) => `${f}: ${k}`)).toEqual([])
      expect(Object.keys(list).filter((k) => !all.has(k))).toEqual([])
    })
    it(`put in the same things in ${lang}`, () => {
      const holes = (s: string) => [...s.matchAll(/\{\d\}/g)].map(String).sort().join()
      expect(Object.entries(list).filter(([k, v]) => holes(k) !== holes(v))).toEqual([])
    })
  }
})

describe('finding texts', () => {
  it('takes a sentence with what is put in as one', () => {
    expect(keys(`<p>Seen {n} {n === 1 ? 'day' : 'days'} ago <b>in all</b></p>`)).toEqual(['Seen {0} {1} ago', 'day', 'days', 'in all'])
  })
  it('leaves names of icons, classes, comparisons and keys alone', () => {
    expect(keys(`<script lang="ts">const a = x === 'Some thing' ? load('My key', 1) : { 'Not me': 2 }</script><Icon name="Big plus" /><p class="Not this" aria-label="But this">{a}</p>`)).toEqual(['But this'])
  })
  it('puts a lookup around them, also within each other', () => {
    expect(known(`<p title="Up to {n}">Hi {ok ? 'dear friend' : ''}!</p>`)).toBe(`<script lang="ts">import { t as __t } from './l';</script><p title="{__t("Up to {0}", n)}">{__t("Hi {0}!", ok ? __t("dear friend") : '')}</p>`)
    expect(known('const a = `${n} days left`\n', 'src/a.ts')).toBe('import { t as __t } from \'./l\';const a = __t("{0} days left", n)\n')
  })
})

describe('looking up', () => {
  it('keeps the spaces around, and puts things where the sentence wants them', () => {
    expect(t(' {0} of {1}', 1, 2)).toBe(' 1 of 2')
    speak('de', { '{0} of {1}': 'von {1} {0}', Sleep: 'Schlaf' })
    expect(t(' {0} of {1}', 1, undefined)).toBe(' von  1')
    expect(t('Nobody knows this')).toBe('Nobody knows this')
    expect([low('Schlaf'), (speak('it', {}), low('Sonno'))]).toEqual(['Schlaf', 'sonno'])
  })
  it('follows the browser', () => {
    expect([guess(['fr-FR', 'de-AT', 'en']), guess(['zh-Hans-CN']), guess(['fr'])]).toEqual(['de', 'zh', 'en'])
  })
  it('keeps the tags English, so that what belongs together still finds each other', async () => {
    vi.resetModules()
    const fresh = await import('../../src/lang/lang')
    fresh.speak('de', lists.de)
    const { singles } = await import('../../src/core/singles')
    expect(singles[0].list.find((x) => x.tag === 'anxiety')?.label).toBe('Angst')
  })
})
