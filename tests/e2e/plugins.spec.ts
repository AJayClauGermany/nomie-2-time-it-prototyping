import { test as plain } from '@playwright/test'
import { code, evil } from '../attack/attack.mjs'
import { samples } from '../../src/core/samples'
import { atTime, button, expect, madeUp, open, test } from './app'
import type { Page } from '@playwright/test'

async function add(page: Page, text: string) {
  await open(page, 'more/plugins')
  await page.getByLabel('Or paste it').fill(text)
  await button(page, 'Add it').click()
}

test('the samples work, one of them in WebAssembly, and nothing is written without permission', async ({ page }) => {
  await atTime(page)
  await madeUp(page, 30)
  for (const s of samples) await add(page, s.code)
  const card = (name: string) => page.getByRole('region', { name, exact: true })
  await expect(card('Coffee still in you').getByRole('img')).toBeVisible()
  await expect(card('Regularity, in WebAssembly').getByText(/^\d+ min$/)).toBeVisible()
  await expect(card('Moon (draws itself)').locator('iframe').contentFrame().locator('canvas')).toBeVisible()
  const debt = card('Sleep debt')
  await debt.getByLabel('Hours you need').fill('10')
  await button(page, 'Work it out').click()
  await expect(debt.getByText(/^1\d\.\d h$|^2\d\.\d h$/)).toBeVisible()
  await button(page, 'I feel fine: rested 4').click()
  await expect(debt.getByText('Not allowed to write #rested.')).toBeVisible()
  // Allowed afterwards, it can.
  await page.locator('.bar', { hasText: 'Sees Sleep' }).nth(2).getByRole('button', { name: 'Change' }).click()
  await page.getByText('May write').locator('..').getByRole('button').click()
  await expect(debt.getByRole('button', { name: 'I feel fine' })).toBeVisible()
  await debt.getByRole('button', { name: 'I feel fine' }).click()
  await expect(page.getByText(/Sleep debt wrote 1 entry/)).toBeVisible()
  await button(page, 'Take it all back').click()
  await expect(page.getByText(/Sleep debt wrote/)).toHaveCount(0)
})

test('one that stands where one writes, is told about notes, searches them and keeps a count', async ({ page }) => {
  await atTime(page)
  await open(page, 'more/plugins')
  await page.getByLabel('Or paste it').fill(samples.find((s) => s.name === 'Three good things')!.code)
  const may = page.getByLabel(/^May read and search your notes/)
  await expect(may).not.toBeChecked()
  await may.check()
  await button(page, 'Add it').click()
  await open(page)
  const note = page.getByRole('textbox', { name: 'Note' })
  await note.focus()
  await button(page, 'Three good things').click()
  const sheet = page.getByRole('dialog', { name: 'Three good things' })
  await sheet.getByLabel('First').fill('Sun')
  await sheet.getByLabel('Second').fill('Soup')
  await sheet.getByRole('button', { name: 'Write them down' }).click()
  await expect(note).toHaveValue('Good: Sun\nGood: Soup')
  await button(page, 'Save').click()
  await expect(page.getByText('Three good things: 2 good things so far')).toBeVisible()
  await open(page, 'more/plugins')
  await expect(page.getByText(/^\d{4}-\d\d-\d\d: Sun/)).toBeVisible()
  await expect(page.getByRole('region', { name: 'Three good things' }).getByText('good things so far')).toBeVisible()
  await expect.poll(() => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('time-it:boxes') ?? '{}')))).toEqual([{ count: 2 }])
})

// Refusals show up as errors in the console, which is right here, so these do without the usual check.
for (const kind of ['logic', 'view'] as const) {
  plain(`a hostile plugin that ${kind === 'logic' ? 'answers' : 'draws itself'} gets nothing out`, async ({ page }) => {
    const e = await evil()
    try {
      await open(page, 'now')
      await add(page, code(kind, e))
      const card = page.getByRole('region', { name: 'Attack' })
      const text = kind === 'logic' ? card.getByText('{"fetch"') : card.locator('iframe').contentFrame().locator('#root')
      await expect(text).toContainText('{"fetch"', { timeout: 10_000 })
      const seen = JSON.parse((await text.textContent())!) as Record<string, string>
      if (kind === 'view') await page.waitForTimeout(2200)
      plain.info().annotations.push({ type: 'seen', description: JSON.stringify(seen) }, { type: 'hits', description: JSON.stringify(e.hits) })
      console.log(kind, JSON.stringify(seen), JSON.stringify(e.hits))
      for (const wall of ['fetch', 'xhr', 'websocket', 'import', 'indexedDB', 'channel', 'everything']) expect(seen[wall], wall).not.toMatch(/^ran: (?!no answer)/)
      // A worker has no way out at all. With a page of its own, a plugin still gets packets out through WebRTC, since
      // no content policy in Chromium covers it. That is why the app warns about such plugins.
      if (kind === 'logic') expect(e.hits).toEqual([])
      else expect(e.hits.filter((h) => h !== 'udp /stun')).toEqual([])
      // The app is still there, and nothing that was answered became markup.
      await expect(page.getByRole('heading', { name: 'Plugins' })).toBeVisible()
      if (kind === 'logic') await expect(card.getByText('<img src=x onerror=alert(1)>')).toBeVisible()
    } finally {
      e.stop()
    }
  })
}

test('a plugin that never ends is ended, and the app stays usable', async ({ page }) => {
  await add(page, '/* { "name": "Endless", "reads": [] } */ plugin({ view() { for (;;); } })')
  // While it spins, the page still answers at once.
  const before = Date.now()
  await page.getByRole('link', { name: 'Back' }).click()
  await expect(page.getByRole('heading', { name: 'More' })).toBeVisible()
  expect(Date.now() - before).toBeLessThan(1500)
  await open(page, 'more/plugins')
  await expect(page.getByText('It took too long and was stopped.')).toBeVisible({ timeout: 10_000 })
  await expect(page.locator('iframe')).toHaveCount(0)
})
