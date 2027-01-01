/**
 * The language of the app. The source is written in plain English, and the build looks up every text in `de.json` and
 * the others (see `scripts/texts.mjs`), so nobody has to write `t()` around it. It is known before anything else is
 * loaded, and changing it loads the page again.
 */
export const LANGS = { en: 'English', de: 'Deutsch', it: 'Italiano', zh: '中文' }
export type Lang = keyof typeof LANGS

let now: Lang = 'en'
let table: Record<string, string> | undefined
/** What the browser would use, if it fits the language. So someone in Vienna gets "Jänner", and someone in Dublin 24 hours. */
let own = ''

export const lang = () => now
/** For dates and numbers. Without a wish of their own, English ones look as the browser wants. */
export const locale = (english?: string) => (now === 'en' ? english : own || now)

/** The first language of the browser that there is, or English. */
export const guess = (wanted: readonly string[]): Lang => (wanted.map((w) => w.slice(0, 2).toLowerCase()).find((w) => w in LANGS) as Lang | undefined) ?? 'en'

export function speak(to: Lang, words: Record<string, string> | undefined, wanted: readonly string[] = []) {
  now = to
  table = words
  own = wanted.find((w) => w.toLowerCase().startsWith(to)) ?? ''
}

/** Looks up a text, and puts the rest in. What is not there yet stays English. */
export function t(key: string, ...put: unknown[]): string {
  let text = key
  if (table) {
    const found = table[key.trim()]
    if (found !== undefined) text = key.replace(/^(\s*)[\s\S]*?(\s*)$/, (_, a: string, b: string) => a + found + b)
  }
  return put.length ? text.replace(/\{(\d)\}/g, (_, i: string) => String(put[Number(i)] ?? '')) : text
}

/** A name in the middle of a sentence: "start sleep". German and Chinese leave it as it is. */
export const low = (name: string) => (now === 'de' || now === 'zh' ? name : name.toLowerCase())
