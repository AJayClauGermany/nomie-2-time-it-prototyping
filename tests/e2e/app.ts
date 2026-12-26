import { expect, test as base, type Locator, type Page } from '@playwright/test'

/**
 * Every test also checks two promises: no page may log an error, and none may contact anything but its own server.
 */
export const test = base.extend<{ watch: { errors: string[]; outside: string[] } }>({
  watch: [
    async ({ context, baseURL }, use) => {
      const watch = { errors: [] as string[], outside: [] as string[] }
      context.on('console', (m) => {
        // The Lab tries to reach an address that cannot exist, to show that it is refused.
        // `webrtc 'block'` is in the standard, but Chromium does not know it yet.
        if (m.text().includes('nobody.invalid') || m.text().includes("directive 'webrtc'")) return
        if (m.type() === 'error' || m.type() === 'warning') watch.errors.push(m.text())
      })
      context.on('weberror', (e) => watch.errors.push(String(e.error().stack)))
      context.on('request', (r) => {
        if (!r.url().startsWith(baseURL!) && !/^(blob|data):/.test(r.url())) watch.outside.push(r.url())
      })
      await use(watch)
      expect(watch.errors, 'errors in the console').toEqual([])
      expect(watch.outside, 'requests to somewhere else').toEqual([])
    },
    { auto: true },
  ],
})
export { expect }

export const timer = (page: Page, name: string) => page.getByRole('article', { name, exact: true })
/** A finger, or a mouse button, that stays down for a while. */
export async function hold(page: Page, what: Locator) {
  await what.scrollIntoViewIfNeeded()
  await what.hover()
  await page.mouse.down()
  await page.waitForTimeout(600)
  await page.mouse.up()
  // The next press of a person is never this soon.
  await page.waitForTimeout(80)
}
export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })

/** Fixed to a Thursday evening, so that tests do not depend on when they run. */
export const NOW = new Date('2026-05-14T18:00:00+02:00').getTime()

export async function open(page: Page, path = 'now', x = '') {
  await page.goto(`./?x=${x}#/${path}`)
  await page.getByRole('heading').or(page.locator('.zen')).first().waitFor()
}
export async function atTime(page: Page, ms = NOW) {
  await page.addInitScript(
    // Also runs in the frames of plugins, which have no storage.
    (app) => origin === 'null' || localStorage.getItem('time-it:clock') || localStorage.setItem('time-it:clock', JSON.stringify({ real: Date.now(), app, rate: 1 })),
    ms,
  )
}
/** Moves the app's clock, as the time machine in the Lab does. */
export async function later(page: Page, ms: number) {
  await page.evaluate((by) => {
    const s = JSON.parse(localStorage.getItem('time-it:clock')!)
    localStorage.setItem('time-it:clock', JSON.stringify({ ...s, app: s.app + by }))
  }, ms)
  await page.reload()
  // The nightstand has no heading, only a clock.
  await page.getByRole('heading').or(page.getByRole('timer')).or(page.locator('.night')).first().waitFor()
}
export async function madeUp(page: Page, days: number) {
  await open(page, 'lab/time')
  await button(page, `${days} days`).click()
  await expect(page.getByText(`${days} days made up`)).toBeVisible()
}
