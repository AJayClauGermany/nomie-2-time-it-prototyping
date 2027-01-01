import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Browser, Page } from '@playwright/test'
import { start } from '../../relay/server.mjs'
import { atTime, button, expect, open, test } from './app'

const list = (page: Page) => page.getByRole('list').first()
/** Without loading the page again, which needs a connection. */
const go = (page: Page, path: string) => page.evaluate((p) => void (location.hash = `#/${p}`), path)
async function write(page: Page, text: string, tag = '') {
  await go(page, 'now')
  await page.getByRole('textbox', { name: 'Note' }).fill(text + tag)
  await button(page, 'Save').click()
  await expect(list(page).getByText(text)).toBeVisible()
}
async function remove(page: Page, text: string) {
  await go(page, 'now')
  await list(page).getByText(text).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(list(page).getByText(text)).toHaveCount(0)
}
const card = (page: Page, text: string) => page.getByRole('region', { name: text })

test('what was deleted can be brought back, with its picture, until it is deleted for good', async ({ page }) => {
  await atTime(page)
  await open(page)
  await page.getByLabel('Add a picture').setInputFiles('public/icon-192.png')
  await expect(page.getByRole('button', { name: 'Remove attachment' })).toBeVisible()
  // With a tag it is taken as it is. Otherwise the picture stays with the words as they were said.
  await write(page, 'A walk by the sea', ' #outside')
  await expect(page.getByAltText('Attached')).toBeVisible()
  await remove(page, 'A walk by the sea')
  await page.reload()
  await open(page, 'more/deleted')
  await expect(card(page, 'A walk by the sea')).toContainText('30 days left')
  await expect(page.getByRole('region')).toHaveCount(1)
  await button(page, 'Bring back').click()
  await expect(page.getByText('Nothing was deleted lately.')).toBeVisible()
  await go(page, 'now')
  await expect(list(page).getByText('A walk by the sea')).toBeVisible()
  await expect(page.getByAltText('Attached')).toBeVisible()

  await remove(page, 'A walk by the sea')
  await go(page, 'more/deleted')
  await button(page, 'Delete for good').click()
  await button(page, 'Yes, for good').click()
  await expect(page.getByText('Nothing was deleted lately.')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Nothing was deleted lately.')).toBeVisible()
  // Nothing of it is left in the storage either.
  await page.waitForTimeout(2500)
  const left = await page.evaluate(() => new Promise<string>((ok) => {
    const r = indexedDB.open('time-it')
    r.onsuccess = () => {
      const tx = r.result.transaction(['rows', 'packs'])
      const all = ['rows', 'packs'].map((s) => tx.objectStore(s).getAll())
      tx.oncomplete = () => (r.result.close(), ok(JSON.stringify(all.map((a) => a.result))))
    }
  }))
  expect(left).not.toContain('by the sea')
})

async function device(browser: Browser, url: string, name: string) {
  const context = await browser.newContext({ baseURL: url, permissions: ['clipboard-read', 'clipboard-write'], viewport: { width: 420, height: 860 } })
  const page = await context.newPage()
  await open(page, 'more/devices')
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByLabel('Name', { exact: true }).blur()
  return { page, context }
}

/** Two devices that keep in step over a relay, and the phone only collects. */
async function pair(browser: Browser, work: (mac: Page, phone: Page) => Promise<void>) {
  const data = await mkdtemp(join(tmpdir(), 'time-it-'))
  const relay = await start({ port: 0, data })
  const url = `http://localhost:${relay.port}`
  const [mac, phone] = await Promise.all([device(browser, url, 'Mac'), device(browser, url, 'Phone')])
  const [m, p] = [mac.page, phone.page]
  try {
    await button(m, /^Over your own relay/).click()
    await button(m, 'Use this relay').click()
    await button(m, 'Copy instead').click()
    await p.goto(await m.evaluate(() => navigator.clipboard.readText()))
    await button(p, 'Yes, connect').click()
    await expect(m.getByText('Connected with Phone.')).toBeVisible()
    await go(p, 'more/devices')
    await p.getByLabel(/^Deleting here stays here/).check()
    await work(m, p)
  } finally {
    await Promise.all([mac.context.close(), phone.context.close()])
    relay.stop()
    await rm(data, { recursive: true })
  }
}

test('a phone that only collects deletes for itself, and the computer for both', async ({ browser }) => {
  await pair(browser, async (m, p) => {
    for (const text of ['Tea', 'Soup']) await write(p, text)
    await go(m, 'now')
    for (const text of ['Tea', 'Soup']) await expect(list(m).getByText(text)).toBeVisible()
    // So that the phone has heard that they arrived.
    await p.waitForTimeout(2000)

    // Deleted on the phone, it stays on the computer.
    await remove(p, 'Tea')
    await expect(p.getByText('Deleted here. Your other devices keep it.')).toBeVisible()
    // What was never sent is never heard of.
    await p.context().setOffline(true)
    await write(p, 'A secret')
    await remove(p, 'A secret')
    await p.context().setOffline(false)
    await write(p, 'After that')
    await expect(list(m).getByText('After that')).toBeVisible()
    await m.waitForTimeout(1500)
    await expect(list(m).getByText('Tea')).toBeVisible()
    await expect(list(m).getByText('A secret')).toHaveCount(0)
    await go(m, 'more/deleted')
    await expect(m.getByText('Nothing was deleted lately.')).toBeVisible()
    await go(p, 'more/deleted')
    await expect(card(p, 'Tea')).toContainText('Your other devices still have it.')
    await expect(card(p, 'A secret')).not.toContainText('Your other devices still have it.')

    // Changed on the computer, it does not come back to the phone.
    await go(p, 'now')
    await write(m, 'From the computer')
    await expect(list(p).getByText('From the computer')).toBeVisible()
    await expect(list(p).getByText('Tea')).toHaveCount(0)

    // Deleted on the computer, it is deleted on the phone.
    await remove(m, 'Soup')
    await expect(list(p).getByText('Soup')).toHaveCount(0)
    await go(p, 'more/deleted')
    await expect(card(p, 'Soup')).toBeVisible()
    await expect(card(p, 'Soup')).not.toContainText('Your other devices still have it.')

    // And if it is meant, the phone can do it for both as well.
    await card(p, 'Tea').getByRole('button', { name: 'Delete everywhere' }).click()
    await card(p, 'Tea').getByRole('button', { name: 'Yes, on every device' }).click()
    await go(m, 'now')
    await expect(list(m).getByText('Tea')).toHaveCount(0)
    // Brought back on the computer, it is back on both.
    await go(m, 'more/deleted')
    await card(m, 'Soup').getByRole('button', { name: 'Bring back' }).click()
    await go(p, 'now')
    await expect(list(p).getByText('Soup')).toBeVisible()
  })
})

test('deleted on the phone while it is on its way, both agree on who still has it', async ({ browser }) => {
  await pair(browser, async (m, p) => {
    const waits = [0, 300, 500, 600, 700, 900, 1400]
    for (const ms of waits) {
      await write(p, `Waited ${ms}!`)
      await p.waitForTimeout(ms)
      await remove(p, `Waited ${ms}!`)
    }
    await go(m, 'now')
    await write(p, 'The last one')
    await expect(list(m).getByText('The last one')).toBeVisible()
    await go(p, 'more/deleted')
    await expect(async () => {
      for (const ms of waits) {
        const there = await list(m).getByText(`Waited ${ms}!`).count()
        expect([ms, await card(p, `Waited ${ms}!`).getByText('Your other devices still have it.').count()]).toEqual([ms, there])
      }
    }).toPass({ timeout: 8000 })
  })
})
