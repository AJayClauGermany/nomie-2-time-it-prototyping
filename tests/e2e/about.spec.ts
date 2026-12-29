import type { Page } from '@playwright/test'
import { atTime, button, expect, hold, madeUp, open, test, timer } from './app'

const note = (page: Page) => page.getByRole('textbox', { name: 'Note' })
const list = (page: Page) => page.getByRole('list').first()
const tile = (page: Page, name: string) => page.locator('.tile', { hasText: name }).first()
const sheet = (page: Page) => page.getByRole('dialog')
/** Something counted in kilocalories, as someone would set it up. */
async function calories(page: Page) {
  await atTime(page)
  await open(page)
  await button(page, 'Add').first().click()
  await button(page, /Amount/).click()
  await sheet(page).getByLabel('What is it called?').fill('Calories')
  await button(page, 'Add Calories').click()
  await sheet(page).getByLabel('Unit').fill('kcal')
  await sheet(page).getByLabel('Unit').press('Tab')
  await button(page, 'Close').click()
  await expect(sheet(page)).toBeHidden()
}

test('from where to where is a slider with two ends, and stays a range', async ({ page }) => {
  await calories(page)
  await hold(page, tile(page, 'Calories').getByRole('button').first())
  await button(page, '≈ Not exact').click()
  // Nothing was said yet, so nothing can be saved.
  await expect(button(page, 'Log it')).toBeDisabled()
  await sheet(page).getByLabel('Calories, at least').fill('400')
  await sheet(page).getByLabel('Calories, at least').press('Enter')
  await sheet(page).getByLabel('Calories, at most').fill('600')
  await sheet(page).getByLabel('Calories, at most').press('Enter')
  await expect(sheet(page).getByText('Counts as 500 kcal, give or take')).toBeVisible()
  // With the keyboard, and never past the other end.
  const [low, high] = [sheet(page).getByRole('slider', { name: 'Calories, lower end' }), sheet(page).getByRole('slider', { name: 'Calories, upper end' })]
  await low.press('End')
  await expect(sheet(page).getByLabel('Calories, at most')).toHaveValue('600')
  expect(Number(await low.inputValue())).toBeLessThan(Number(await high.inputValue()))
  await sheet(page).getByLabel('Calories, at least').fill('400')
  await sheet(page).getByLabel('Calories, at least').press('Enter')
  await button(page, 'Log it').click()
  await expect(list(page)).toContainText('400-600kcal')
  await expect(tile(page, 'Calories')).toContainText('400 to 600 kcal')

  // Two of them are less far off than both in the same direction would be.
  await note(page).fill('#calories(400-600)')
  await button(page, 'Save').click()
  await expect(tile(page, 'Calories')).toContainText('860 to 1140 kcal')
})

test('both handles can be dragged', async ({ page }) => {
  await calories(page)
  await hold(page, tile(page, 'Calories').getByRole('button').first())
  await button(page, '≈ Not exact').click()
  const track = (await sheet(page).locator('.track').boundingBox())!
  const drag = async (start: number, share: number) => {
    await page.mouse.move(track.x + 14 + (track.width - 28) * start, track.y + track.height / 2)
    await page.mouse.down()
    await page.mouse.move(track.x + 14 + (track.width - 28) * share, track.y + track.height / 2, { steps: 5 })
    await page.mouse.up()
  }
  const share = async (name: string) => {
    const s = sheet(page).getByRole('slider', { name })
    return Number(await s.inputValue()) / Number(await s.getAttribute('max'))
  }
  await drag(await share('Calories, lower end'), 0.2)
  expect(await share('Calories, lower end')).toBeCloseTo(0.2, 1)
  await drag(await share('Calories, upper end'), 0.8)
  expect(await share('Calories, upper end')).toBeCloseTo(0.8, 1)
  expect(await share('Calories, lower end')).toBeCloseTo(0.2, 1)
})

test('roughly is one tap, and one more takes it back', async ({ page }) => {
  await calories(page)
  await note(page).fill('#calories(500)')
  await button(page, '≈ Not exact').click()
  await expect(note(page)).toHaveValue('#calories(~500kcal)')
  await button(page, '≈ Not exact').click()
  await expect(note(page)).toHaveValue('#calories(500kcal)')
  await button(page, '≈ Not exact').click()
  await button(page, 'Save').click()
  await expect(list(page)).toContainText('~500kcal')
})

test('one of several answers can be a range too, and nothing moves away under a finger', async ({ page }) => {
  await atTime(page)
  await madeUp(page, 3)
  await open(page, 'now', 'stop.inline,form.card')
  const tile = timer(page, 'Workout')
  await tile.getByRole('button', { name: 'Start', exact: true }).click()
  await tile.getByRole('button', { name: 'Skip' }).click()
  await tile.getByRole('button', { name: 'Lap', exact: true }).click()
  await tile.getByRole('textbox', { name: 'Reps' }).fill('12')
  await tile.getByRole('textbox', { name: 'Weight' }).fill('40')
  const save = tile.getByRole('button', { name: 'Save lap 1' })
  const before = (await save.boundingBox())!.y
  await tile.getByRole('textbox', { name: 'Weight' }).blur()
  expect((await save.boundingBox())!.y).toBe(before)
  await tile.getByRole('button', { name: 'Weight, not exact' }).click()
  await tile.getByLabel('Weight, at least').fill('35')
  await tile.getByLabel('Weight, at least').press('Enter')
  await tile.getByLabel('Weight, at most').fill('45')
  await tile.getByLabel('Weight, at most').press('Enter')
  await save.click()
  await tile.getByRole('button', { name: 'Stop' }).click()
  await tile.getByRole('button', { name: 'Skip' }).click()
  await expect(list(page)).toContainText('Reps 12')
  await expect(list(page)).toContainText('Weight 35-45kg')
})

test('a stretch of time can be a range, written or said afterwards', async ({ page }) => {
  await atTime(page)
  await open(page)
  await note(page).fill('#sleep(30-40min)')
  await button(page, 'Save').click()
  await expect(list(page)).toContainText('30 to 40 min')
  await list(page).getByRole('button', { name: /Sleep/ }).click()
  await expect(sheet(page).getByLabel('Sleep, at most')).toHaveValue('40 min')
  // Both ends move, since when it was does not change.
  await sheet(page).getByLabel('Sleep, at most').fill('45 min')
  await sheet(page).getByLabel('Sleep, at most').press('Enter')
  await expect(sheet(page).getByLabel('Sleep, at least')).toHaveValue('25 min')
  await button(page, '≈ Not exact').click()
  await page.keyboard.press('Escape')
  await expect(list(page)).toContainText('35 min')
  await expect(timer(page, 'Sleep')).toContainText('35 min, until')
  await page.reload()
  await expect(list(page)).toContainText('35 min')
})

test('when something was written down stays, whatever time it is given', async ({ page }) => {
  // The clock of the device, which is not the one the Lab can move.
  await page.clock.setFixedTime(new Date('2026-05-14T18:00:00+02:00'))
  await open(page)
  await note(page).fill('Lunch #meal(at 12:15)')
  await button(page, 'Save').click()
  const line = () => page.getByRole('button', { name: /Edit note from/ })
  await expect(page.getByText('14 May 2026')).toBeHidden()
  await line().click()
  await expect(sheet(page).getByText('14 May 2026')).toBeHidden()
  await sheet(page).getByText('When this was written down').click()
  await expect(sheet(page).getByText('5 h 45 min after it was')).toBeVisible()
  await expect(sheet(page).getByText(/14 May 2026.*18:00:00/)).toBeVisible()

  await page.clock.setFixedTime(new Date('2026-05-14T20:30:00+02:00'))
  await sheet(page).getByLabel('When', { exact: true }).fill('2026-05-14T09:00')
  await button(page, 'Save').last().click()
  await page.reload()
  await line().click()
  await sheet(page).getByText('When this was written down').click()
  await expect(sheet(page).getByText('9 h after it was')).toBeVisible()
  await expect(sheet(page).getByText(/14 May 2026.*18:00:00/)).toBeVisible()
  await expect(sheet(page).getByText(/14 May 2026.*20:30:00/)).toBeVisible()

  // Deleted and taken back, it is as old as before.
  await button(page, 'Delete').click()
  await button(page, 'Undo').click()
  await line().click()
  await sheet(page).getByText('When this was written down').click()
  await expect(sheet(page).getByText(/14 May 2026.*18:00:00/)).toBeVisible()
})

test('what was said to be rough stays rough', async ({ page }) => {
  await atTime(page)
  await madeUp(page, 3)
  await open(page)
  await note(page).fill('Focused for six or seven hours, and had about three coffees')
  await button(page, 'Save').click()
  await button(page, 'Look over').click()
  await expect(sheet(page).getByRole('button', { name: /Focus 6 to 7 h/ })).toBeVisible()
  await expect(sheet(page)).toContainText('Coffee ~3')
  await button(page, 'Looks right').click()
  await expect(page.locator('ol').last()).toContainText('6 to 7 h')
})

test('while typing, what is offered is as rough as what was written', async ({ page }) => {
  await atTime(page)
  await page.addInitScript(() => localStorage.setItem('time-it:picks', JSON.stringify({ said: 'while' })))
  await madeUp(page, 3)
  await open(page)
  await note(page).fill('focused for about two hours, two or three coffees')
  await button(page, /Focus about 2 h/).click()
  await button(page, /Coffee 2-3/).click()
  await expect(note(page)).toHaveValue(/#focus\(~2h\) #coffee\(2-3\)$/)
})
