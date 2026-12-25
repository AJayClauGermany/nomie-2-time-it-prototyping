import { readFile } from 'node:fs/promises'
import { atTime, button, expect, madeUp, open, test } from './app'

test('insights say what was planted in the data, and nothing about what does nothing', async ({ page }) => {
  await atTime(page)
  await madeUp(page, 120)
  await open(page, 'insights')
  await button(page, /^\d+ more$/).click()
  await expect(page.getByText(/^Sleep usually starts around/)).toBeVisible()
  await expect(page.getByText(/^The day after “late coffee”, the start of sleep is at 0/)).toBeVisible()
  await expect(page.getByText(/vitamin.*(averages|typically)/i)).toHaveCount(0)
})

test('with too little data it says what is still to come', async ({ page }) => {
  await atTime(page)
  await open(page, 'insights')
  await expect(page.getByText('What you will see here')).toBeVisible()
  await expect(page.getByText('0 of 3 days')).toBeVisible()
})

test('an insight leads to a nudge, which shows up on Now and reports back', async ({ page }) => {
  await atTime(page)
  await madeUp(page, 120)
  await open(page, 'theme')
  await button(page, 'Add').click()
  await page.getByLabel('What will you try?').fill('Close the laptop')
  await page.getByLabel('Around').fill('17:30')
  await button(page, 'Save').click()
  await open(page)
  await expect(page.getByText('Close the laptop')).toBeVisible()
  await button(page, 'Did it').click()
  await expect(page.getByText('Close the laptop')).toBeHidden()
  await open(page, 'theme')
  await expect(page.getByText('Taken up 1 of 1 times')).toBeVisible()
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, /through my calendar/).click()])
  const ics = await readFile(await file.path(), 'utf8')
  expect(ics).toContain('SUMMARY:Close the laptop')
  expect(ics).toMatch(/DTSTART:\d{8}T173000/)
})

test('a theme: a little, a lot, and back', async ({ page }) => {
  await atTime(page)
  await open(page, 'theme')
  await button(page, /^Season of rest/).click()
  const ideal = button(page, /^Did one slow thing/)
  await ideal.click()
  await expect(ideal).toHaveAccessibleName('Did one slow thing: a little')
  await ideal.click()
  await expect(ideal).toHaveAccessibleName('Did one slow thing: a lot')
  await page.reload()
  await expect(ideal).toHaveAccessibleName('Did one slow thing: a lot')
  await open(page)
  await expect(page.getByRole('link', { name: 'Season of rest' })).toBeVisible()
})

test('a gap in the day can be filled afterwards', async ({ page }) => {
  await atTime(page)
  await madeUp(page, 10)
  await open(page, 'days/2026-05-13', 'day.list')
  const gaps = page.getByText('Not accounted for')
  await expect(gaps).toBeVisible()
  await page.locator('.gap').first().click()
  await button(page, '🎯 Focus').click()
  await expect(page.getByText('Focus added')).toBeVisible()
})

test('Markdown out, everything deleted, Markdown back in', async ({ page }) => {
  await atTime(page)
  await madeUp(page, 10)
  await open(page, 'more/data')
  const count = page.getByText(/\d+ notes, \d+ timers/)
  const before = (await count.textContent())!.match(/\d+ notes, \d+ timers/)![0]
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'Markdown, one part a day').click()])
  const path = await file.path()
  const text = await readFile(path, 'utf8')
  await page.getByLabel(/Type “delete”/).fill('delete')
  await button(page, 'Delete everything here').click()
  await expect(page.getByText('Start with tonight')).toBeVisible()
  await open(page, 'more/data')
  await expect(page.getByText('0 notes, 0 timers')).toBeVisible()
  await page.getByLabel('Nomie backup or Markdown').setInputFiles({ name: 'time-it.md', mimeType: 'text/markdown', buffer: Buffer.from(text) })
  await expect(count).toContainText(before)
})

test('a backup from Nomie comes in with its trackers', async ({ page }) => {
  await open(page, 'more/data')
  await page.getByLabel('Nomie backup or Markdown').setInputFiles('tests/fixtures/nomie6-backup.json')
  await expect(page.getByText(/trackers from Nomie/)).toBeVisible()
})

test('works without a connection after the first visit', async ({ page, context }) => {
  await open(page)
  await page.evaluate(() => navigator.serviceWorker.ready.then((r) => (r.active?.state === 'activated' ? null : new Promise((ok) => r.active!.addEventListener('statechange', ok)))))
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('article', { name: 'Sleep' }).getByRole('button', { name: 'Start', exact: true }).click()
  await page.reload()
  await expect(page.getByRole('article', { name: 'Sleep' }).getByRole('button', { name: 'Stop' })).toBeVisible()
})
