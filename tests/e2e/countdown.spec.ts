import type { Page } from '@playwright/test'
import { atTime, button, expect, later, NOW, open, test, timer } from './app'

const MIN = 60_000
const HOUR = 60 * MIN

const add = async (page: Page, name: string | RegExp) => {
  await button(page, 'Add').click()
  await page.getByRole('dialog').getByRole('button', { name }).click()
}
const close = async (page: Page) => {
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}
/** A countdown with everything about it set by hand. */
async function countdown(page: Page, name: string, minutes: string, zero?: string) {
  await add(page, /Countdown/)
  await page.getByLabel('What is it called?').fill(name)
  await page.getByLabel(/^How many minutes/).fill(minutes)
  await button(page, `Add ${name}`).click()
  if (zero) await page.getByLabel('At zero').selectOption(zero)
  await close(page)
}
const spans = (page: Page) => page.getByRole('list').getByRole('button', { name: /min|running/ }).allInnerTexts().then((l) => l.map((t) => t.replace(/\s+/g, ' ')))

// Every one of these buttons did nothing in the first version that was published: the sheet that was open kept showing
// what it had opened with, so no sheet could lead to another.
test('every kind can be added from Your own, and is there afterwards', async ({ page }) => {
  await open(page)
  for (const kind of ['Stopwatch', 'Countdown', 'Count One', 'Scale', 'Amount', 'Choice', 'Yes or no', 'Words', 'Card']) {
    const name = `My ${kind.split(' ')[0].toLowerCase()}`
    await add(page, new RegExp(`${kind}`))
    await page.getByLabel('What is it called?').fill(name)
    await button(page, `Add ${name}`).click()
    await expect(page.getByRole('dialog').getByLabel('Name', { exact: true })).toHaveValue(name)
    await close(page)
    await expect(page.getByRole('button', { name: new RegExp(`^${name}`) }).or(page.getByRole('article', { name })).first()).toBeVisible()
  }
})
test('one sheet leads to another: a running timer to its settings, the list of everything to one of them', async ({ page }) => {
  await open(page)
  await timer(page, 'Sleep').getByRole('button', { name: 'Start', exact: true }).click()
  await button(page, 'Sleep, details').click()
  await button(page, 'Sleep settings').click()
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Name' })).toHaveValue('Sleep')
  await close(page)
  await add(page, /Rested/)
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Name' })).toHaveValue('Rested')
})

test('past zero it goes on counting, and offers what may come next', async ({ page }) => {
  await atTime(page)
  await open(page)
  await add(page, /Focus and breaks/)
  const round = timer(page, 'Focus round')
  await round.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(round.getByRole('timer')).toHaveText(/^(25:00|24:5\d)$/)
  await expect(round.getByText('until 18:25')).toBeVisible()

  await later(page, 27 * MIN)
  await expect(round.getByRole('timer')).toHaveText(/^\+2:0\d$/)
  await round.getByRole('button', { name: '5 more minutes' }).click()
  await expect(round.getByRole('timer')).toHaveText(/^(5:00|4:5\d)$/)

  await later(page, 6 * MIN)
  await round.getByRole('button', { name: 'Break', exact: true }).click()
  await expect(timer(page, 'Break').getByRole('timer')).toHaveText(/^(5:00|4:5\d)$/)
  await expect(round.getByRole('button', { name: 'Start', exact: true })).toBeVisible()
  // The focus that went on past zero counts in full.
  expect((await spans(page))[0]).toContain('33 min')
})
test('it can have ended when time was up, even if nobody was looking', async ({ page }) => {
  await atTime(page)
  await open(page)
  await countdown(page, 'Tea', '4, 6')
  await timer(page, 'Tea').getByRole('button', { name: '6 min' }).click()
  await later(page, 20 * MIN)
  await timer(page, 'Tea').getByRole('button', { name: 'Stopped at 18:06' }).click()
  expect(await spans(page)).toEqual([expect.stringMatching(/18:00 .*Tea 6 min 18:06/)])
})
test('it stops by itself at the right moment while the app is closed', async ({ page }) => {
  await atTime(page)
  await open(page)
  await countdown(page, 'Laundry', '45', 'stop')
  await timer(page, 'Laundry').getByRole('button', { name: 'Start', exact: true }).click()
  await page.waitForTimeout(200)
  await later(page, 3 * HOUR)
  await expect(page.getByText('Laundry was over at 18:45')).toBeVisible()
  await expect(timer(page, 'Laundry').getByRole('button', { name: 'Start', exact: true })).toBeVisible()
  expect(await spans(page)).toEqual([expect.stringMatching(/18:00 .*Laundry 45 min 18:45/)])
})
test('a pause moves the end', async ({ page }) => {
  await atTime(page)
  await open(page)
  await countdown(page, 'Plank', '10', 'stop')
  const t = timer(page, 'Plank')
  await t.getByRole('button', { name: 'Start', exact: true }).click()
  await later(page, 4 * MIN)
  await t.getByRole('button', { name: 'Pause' }).click()
  await later(page, 30 * MIN)
  await expect(t.getByRole('timer')).toHaveText(/^(6:00|5:5\d)$/)
  await t.getByRole('button', { name: 'Resume' }).click()
  await later(page, 10 * MIN)
  expect(await spans(page)).toEqual([expect.stringMatching(/Plank 10 min 18:40/)])
})

test.describe('one that starts the next by itself', () => {
  const chain = async (page: Page) => {
    await atTime(page)
    await open(page)
    await add(page, /Focus and breaks/)
    await button(page, 'Focus round, details').click()
    await page.getByLabel('At zero').selectOption('next')
    await close(page)
    await timer(page, 'Focus round').getByRole('button', { name: 'Start', exact: true }).click()
  }
  test('is in the middle of the next when someone comes back in time', async ({ page }) => {
    await chain(page)
    await later(page, 27 * MIN)
    await expect(timer(page, 'Break').getByRole('timer')).toHaveText(/^(3:00|2:5\d)$/)
    expect((await spans(page))[0]).toMatch(/Focus round 25 min 18:25/)
  })
  test('does not make up what happened after that', async ({ page }) => {
    await chain(page)
    await later(page, 3 * HOUR)
    await expect(timer(page, 'Break').getByRole('button', { name: 'Start', exact: true })).toBeVisible()
    expect(await spans(page)).toEqual([expect.stringMatching(/Focus round 25 min 18:25/)])
  })
})

test('any stopwatch can say so after a while, and still counts up', async ({ page }) => {
  await atTime(page)
  await open(page)
  await timer(page, 'Sleep').getByRole('button', { name: 'Start', exact: true }).click()
  await button(page, 'Sleep, details').click()
  await page.getByRole('group', { name: 'Tell me in' }).getByRole('button', { name: '30 min' }).click()
  await expect(page.getByRole('dialog').getByText(', until 18:30', { exact: true })).toBeVisible()
  await close(page)
  await expect(timer(page, 'Sleep').getByRole('timer')).toHaveText(/^0:0\d$/)
  await expect(timer(page, 'Sleep').getByText('of 30 min, until 18:30')).toBeVisible()
})

test('a day goes on until sleep', async ({ page }) => {
  // Half past midnight, and nobody has slept yet.
  await atTime(page, NOW + 6.5 * HOUR)
  await open(page)
  await expect(page.getByRole('heading', { name: 'Thursday 14 May' })).toBeVisible()
  await expect(page.getByText('A new day begins after you sleep')).toBeVisible()
  await page.getByRole('textbox', { name: 'Note' }).fill('Cannot stop reading')
  await button(page, 'Save').click()
  await expect(page.getByText('After midnight')).toBeVisible()
  await timer(page, 'Sleep').getByRole('button', { name: 'Start', exact: true }).click()
  await later(page, 7 * HOUR)
  await timer(page, 'Sleep').getByRole('button', { name: 'Stop' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('heading', { name: 'Friday 15 May' })).toBeVisible()
  await expect(page.getByRole('list').getByText('Cannot stop reading')).toHaveCount(0)
  await page.goto('./#/days/2026-05-14')
  await expect(page.getByRole('list').getByText('Cannot stop reading')).toBeVisible()
  await expect(page.getByText('Until 00:30')).toBeVisible()

  await page.goto('./#/more/settings')
  await page.getByLabel(/A new day begins/).selectOption('At midnight')
  await page.goto('./#/days/2026-05-15')
  await expect(page.getByRole('list').getByText('Cannot stop reading')).toBeVisible()
})
