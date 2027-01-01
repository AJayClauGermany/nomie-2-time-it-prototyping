import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Browser, Page } from '@playwright/test'
import { start } from '../../relay/server.mjs'
import { button, expect, open } from './app'

export const list = (page: Page) => page.getByRole('list').first()
/** Without loading the page again, which needs a connection. */
export const go = (page: Page, path: string) => page.evaluate((p) => void (location.hash = `#/${p}`), path)
export async function write(page: Page, text: string, tag = '') {
  await go(page, 'now')
  await page.getByRole('textbox', { name: 'Note' }).fill(text + tag)
  await button(page, 'Save').click()
  await expect(list(page).getByText(text)).toBeVisible()
}
export async function remove(page: Page, text: string) {
  await go(page, 'now')
  await list(page).getByText(text).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(list(page).getByText(text)).toHaveCount(0)
}

async function device(browser: Browser, url: string, name: string) {
  const context = await browser.newContext({ baseURL: url, permissions: ['clipboard-read', 'clipboard-write'], viewport: { width: 420, height: 860 } })
  const page = await context.newPage()
  await open(page, 'more/devices')
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByLabel('Name', { exact: true }).blur()
  return { page, context }
}

/** Two devices that keep in step over a relay. The phone goes its own way from the start, if it has one. */
export async function pair(browser: Browser, set: (phone: Page) => Promise<void>, work: (mac: Page, phone: Page) => Promise<void>) {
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
    await set(p)
    await work(m, p)
  } finally {
    await Promise.all([mac.context.close(), phone.context.close()])
    relay.stop()
    await rm(data, { recursive: true })
  }
}
