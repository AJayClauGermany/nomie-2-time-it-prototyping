import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { atTime, button, expect, madeUp, open, test } from './app'

const LANGS = ['de', 'it', 'zh']
const words = (lang: string): Record<string, string> => JSON.parse(readFileSync(`src/lang/${lang}.json`, 'utf8'))
/** What an English sentence can hardly do without. None of them is a word in German or Italian. */
const ENGLISH = /(?:^|[^\p{L}#@+])(the|and|you|your|with|what|when|how|until|from|ago|this|that|are|is|not|for|it|they|every|nothing|usually)(?=$|[^\p{L}])/iu
/** What the made-up person writes. */
const demo = readFileSync('src/core/demo.ts', 'utf8') + readFileSync('src/core/samples.ts', 'utf8')

/** Everything that is still English. What people wrote themselves, and what is code, is in no language of the app. */
async function english(page: Page, lang: string) {
  const list = words(lang)
  const there = new Set(Object.values(list))
  const shown = await page.evaluate(() => {
    const out = new Set<string>()
    const own = '.text, .said, code, pre, textarea, noscript, script, style, kbd, option[lang]'
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (!n.parentElement!.closest(own)) out.add(n.textContent!.trim())
    for (const e of document.querySelectorAll('[aria-label], [title], [placeholder]')) for (const a of ['aria-label', 'title', 'placeholder']) out.add(e.getAttribute(a)?.trim() ?? '')
    return [...out].filter(Boolean)
  })
  return shown.filter((s) => {
    // The Lab is for those who build this, and is English only.
    if (demo.includes(s.split(/[#@+]/)[0].trim()) || /^Lab\b|^https:|^Walk /.test(s)) return false
    return (list[s] !== undefined && list[s] !== s && !there.has(s)) || ENGLISH.test(s.replace(/Time.It|“[^”]*”|„[^“]*“|«[^»]*»/g, ''))
  })
}
async function begin(page: Page, lang: string) {
  const say = (key: string) => words(lang)[key] ?? key
  page.setDefaultTimeout(6000)
  await atTime(page)
  // Before the trackers are made, so that they have names in it.
  await page.addInitScript((l) => origin === 'null' || localStorage.setItem('time-it:lang', JSON.stringify(l)), lang)
  await madeUp(page, 30)
  await expect(page.locator('html')).toHaveAttribute('lang', lang)
  await open(page, 'more/settings')
  for (const s of ['Goals', 'Dashboards', 'Streaks and awards']) await page.getByLabel(say(s)).check()
  return say
}

const PATHS = ['now', 'days', 'insights', 'theme', 'look', 'look/mood', 'look/sleep', 'search', 'back', 'places', 'goals', 'dashboards', 'streaks', 'more', 'more/devices', 'more/data', 'more/deleted', 'more/templates', 'more/plugins', 'more/assistants', 'more/settings', 'more/nouns', 'more/contexts', 'more/todos', 'more/permissions', 'more/alerts', 'more/nomie', 'more/sorting', 'zen/workout']

for (const lang of LANGS) {
  test(`every screen in ${lang}`, async ({ page }) => {
    await begin(page, lang)
    const left: string[] = []
    for (const path of PATHS) {
      await open(page, path)
      await page.waitForTimeout(250)
      left.push(...(await english(page, lang)).map((s) => `${path}: ${s}`))
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} is too wide`).toBeLessThanOrEqual(0)
    }
    expect(left).toEqual([])
  })

  test(`what opens on top in ${lang}`, async ({ page }) => {
    const say = await begin(page, lang)
    const left: string[] = []
    const look = async (what: string) => {
      const sheet = page.getByRole('dialog').last()
      await expect(sheet).toBeVisible()
      for (const d of await sheet.locator('details').all()) await d.evaluate((e: HTMLDetailsElement) => (e.open = true))
      await page.waitForTimeout(200)
      left.push(...(await english(page, lang)).map((s) => `${what}: ${s}`))
      expect.soft(await sheet.evaluate((e) => e.scrollWidth - e.clientWidth), `${what} is too wide`).toBeLessThanOrEqual(0)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
    }
    await open(page)
    for (const t of ['Workout', 'Coffee', 'Mood', 'Cookies', 'Sleep']) {
      await button(page, say('{0}, details').replace('{0}', say(t))).first().click()
      await look(t)
    }
    for (const b of ['Arrange: tabs, groups, sizes', 'Add']) {
      await button(page, say(b)).first().click()
      await look(b)
    }
    for (const [path, name] of [['goals', 'Set a goal'], ['dashboards', 'Make one'], ['more/contexts', 'Sick']]) {
      await open(page, path)
      await page.getByRole('button', { name: say(name) }).first().click()
      if (path === 'dashboards') {
        await page.waitForTimeout(300)
        left.push(...(await english(page, lang)).map((s) => `dashboard: ${s}`))
        await page.getByRole('button', { name: say('Arrange') }).first().click()
        await page.getByRole('button', { name: say('Add something to it') }).first().click()
      }
      await look(path)
    }
    await page.keyboard.press('Control+k')
    await look('find')
    expect(left).toEqual([])
  })
}

test('the language is chosen by the browser, or by hand', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ locale: 'it-IT', baseURL })
  const page = await context.newPage()
  await page.goto('./#/more/settings')
  await expect(page.getByRole('heading', { name: 'Impostazioni' })).toBeVisible()
  await page.getByLabel(/^Lingua/).selectOption('zh')
  await expect(page.getByRole('heading', { name: '设置' })).toBeVisible()
  await page.getByLabel(/^语言/).selectOption('')
  await expect(page.getByRole('heading', { name: 'Impostazioni' })).toBeVisible()
  await context.close()
})
