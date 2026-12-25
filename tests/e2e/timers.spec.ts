import { atTime, button, expect, later, madeUp, open, test, timer } from './app'

const HOUR = 3_600_000

test('a night: start, close the app, stop in the morning, answer one question', async ({ page }) => {
  await atTime(page)
  await open(page)
  await expect(page.getByText('Start with tonight')).toBeVisible()
  await timer(page, 'Sleep').getByRole('button', { name: 'Start', exact: true }).click()
  await expect(timer(page, 'Sleep').getByRole('button', { name: 'Stop' })).toBeVisible()

  await later(page, 7.5 * HOUR)
  await expect(timer(page, 'Sleep').getByRole('timer')).toHaveText(/^7:30:0\d$/)
  await timer(page, 'Sleep').getByRole('button', { name: 'Stop' }).click()

  const sheet = page.getByRole('dialog', { name: 'How was sleep?' })
  await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled()
  await sheet.getByRole('slider', { name: 'Rested' }).press('End')
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('7 h 30 min').first()).toBeVisible()
  await expect(page.getByText('Rested 5')).toBeVisible()
})

test('stopping can be undone, and the timer goes on as if nothing had happened', async ({ page }) => {
  await atTime(page)
  await open(page, 'now', 'stop.later')
  await timer(page, 'Sleep').getByRole('button', { name: 'Started earlier' }).click()
  await button(page, '1 h ago').click()
  await expect(timer(page, 'Sleep').getByRole('timer')).toHaveText(/^1:00:0\d$/)
  await timer(page, 'Sleep').getByRole('button', { name: 'Stop' }).click()
  await expect(button(page, /How was sleep/)).toBeVisible()
  await button(page, 'Undo').click()
  await expect(timer(page, 'Sleep').getByRole('timer')).toHaveText(/^1:00:0\d$/)
})

test('a workout: plan at the start, sets as laps, effort at the end, all from the tile', async ({ page }) => {
  await atTime(page)
  await madeUp(page, 10)
  await open(page, 'now', 'stop.inline,form.card')
  const tile = timer(page, 'Workout')
  await tile.getByRole('button', { name: 'Start', exact: true }).click()
  await tile.getByRole('radio', { name: 'legs' }).click()
  await tile.getByRole('button', { name: 'Save', exact: true }).click()

  await tile.getByRole('button', { name: 'Lap', exact: true }).click()
  await expect(tile.getByText('Lap 1', { exact: true })).toBeVisible()
  await tile.getByRole('textbox', { name: 'Reps' }).fill('12')
  await tile.getByRole('textbox', { name: 'Weight' }).fill('62,5')
  await tile.getByRole('button', { name: 'Save lap 1' }).click()

  await tile.getByRole('button', { name: 'Lap', exact: true }).click()
  await tile.getByRole('button', { name: 'Same as last: 12 × 62.5 kg' }).click()

  await tile.getByRole('button', { name: 'Pause' }).click()
  await expect(tile.getByText('Paused')).toBeVisible()
  await expect(tile.getByRole('button', { name: 'Lap', exact: true })).toBeDisabled()
  await tile.getByRole('button', { name: 'Resume' }).click()

  await tile.getByRole('button', { name: 'Stop' }).click()
  await tile.getByRole('slider', { name: 'Effort' }).press('End')
  await tile.getByRole('button', { name: 'Save', exact: true }).click()

  await tile.getByRole('button', { name: 'Workout, details' }).click()
  await button(page, 'Close').click()
  const log = page.getByRole('list').filter({ hasText: 'Workout' }).last()
  await expect(log.getByText('Plan: legs')).toBeVisible()
  await expect(log.getByText('Weight 62.5 kg')).toHaveCount(2)
  await expect(log.getByText('Effort 10')).toBeVisible()
})

test('timers in the same lane replace each other, others run side by side', async ({ page }) => {
  await atTime(page)
  await madeUp(page, 3)
  await open(page, 'now', 'stop.later')
  for (const name of ['Sleep', 'Focus', 'Meetings']) await timer(page, name).getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByText('Meetings started, Focus stopped')).toBeVisible()
  await expect(timer(page, 'Sleep').getByRole('button', { name: 'Stop' })).toBeVisible()
  await expect(timer(page, 'Focus').getByRole('button', { name: 'Start', exact: true })).toBeVisible()
})

test('a forgotten timer is noticed, with the likely end as one tap', async ({ page }) => {
  await atTime(page)
  await madeUp(page, 30)
  await open(page, 'now', 'stop.later')
  await timer(page, 'Workout').getByRole('button', { name: 'Start', exact: true }).click()
  await later(page, 5 * HOUR)
  await expect(page.getByText('Did you forget to stop it?')).toBeVisible()
  await button(page, /^It ended/).click()
  await expect(page.getByText('Did you forget to stop it?')).toBeHidden()
})

test('nightstand: tap for awake, hold to get up', async ({ page }) => {
  await atTime(page)
  await open(page, 'now', 'stop.later')
  await timer(page, 'Sleep').getByRole('button', { name: 'Start', exact: true }).click()
  await button(page, 'Nightstand').click()
  const pad = button(page, /Tap when you are awake/)
  await pad.click()
  await expect(page.getByText('awake 1×')).toBeVisible()
  await pad.hover()
  await page.mouse.down()
  await expect(button(page, /How was sleep/)).toBeVisible()
  await page.mouse.up()
})

test('two tabs show the same thing', async ({ page, context }) => {
  await open(page)
  const other = await context.newPage()
  await open(other)
  await timer(page, 'Sleep').getByRole('button', { name: 'Start', exact: true }).click()
  await expect(timer(other, 'Sleep').getByRole('button', { name: 'Stop' })).toBeVisible()
})

test('links start and stop timers, but only fill in text', async ({ page }) => {
  await open(page, 'do/start/sleep', 'stop.later')
  await expect(timer(page, 'Sleep').getByRole('button', { name: 'Stop' })).toBeVisible()
  await page.goto('./?x=stop.later#/do/toggle/sleep')
  await expect(timer(page, 'Sleep').getByRole('button', { name: 'Start', exact: true })).toBeVisible()
  await page.goto('./#/do/note?text=Hello%20%23sleep')
  await expect(page.getByRole('textbox', { name: 'Note' })).toHaveValue('Hello #sleep')
  await page.goto('./#/now')
  await expect(page.getByRole('listitem').filter({ hasText: 'Hello' })).toHaveCount(0)
})

test('going to another screen closes what was open', async ({ page }) => {
  await open(page, 'more')
  await open(page)
  await button(page, 'Add').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.evaluate(() => history.back())
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
