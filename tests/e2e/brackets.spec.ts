import type { Page } from '@playwright/test'
import { atTime, button, expect, hold, open, test } from './app'

const note = (page: Page) => page.getByRole('textbox', { name: 'Note' })
const list = (page: Page) => page.getByRole('list').first()
const tile = (page: Page, name: string) => page.locator('.tile', { hasText: name }).first()
async function start(page: Page) {
  await atTime(page)
  await open(page)
  await button(page, 'Add').first().click()
  await button(page, /Several numbers at once/).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}
async function write(page: Page, text: string) {
  await note(page).fill(text)
  await button(page, 'Save').click()
  await expect(note(page)).toHaveValue('')
}

test('several values in one bracket are told apart, shown while typing, and saved under their own names', async ({ page }) => {
  await start(page)
  // Before the bracket is closed.
  await note(page).pressSequentially('#pressure(120/80')
  await expect(page.getByText('Blood pressure: 120/80 = Upper 120 mmHg, Lower 80 mmHg')).toBeVisible()
  await note(page).pressSequentially(')')
  await button(page, 'Save').click()
  await expect(list(page)).toContainText('Upper 120 mmHg')
  await expect(list(page)).toContainText('Lower 80 mmHg')

  await note(page).fill('#lift(3x8 40kg)')
  await expect(page.getByText('= 3, Reps 24, Weight 40 kg')).toBeVisible()
  await button(page, 'Save').click()
  await expect(tile(page, 'Lifting')).toContainText('3 today')

  await note(page).fill('#lift(40kg heavy)')
  await expect(page.getByText('“heavy” fits nowhere in it')).toBeVisible()
})

test('a jog with its distance becomes a stretch of time that is not asked about again', async ({ page }) => {
  await start(page)
  await note(page).fill('Along the river #jog(5km 28:00)')
  await expect(page.getByText('= 28 min, Distance 5 km')).toBeVisible()
  await button(page, 'Save').click()
  await expect(list(page)).toContainText('Jog')
  await expect(list(page)).toContainText('28 min')
  await expect(list(page)).toContainText('Distance 5 km')
  await expect(list(page)).toContainText('Along the river')
  await expect(page.getByText(/How was jog/i)).toBeHidden()
})

test('a time of day puts it there, alone or out of a longer note', async ({ page }) => {
  await start(page)
  await note(page).fill('Forgot this #meds(2 at 8:15)')
  await expect(page.getByText('Meds: 2 at 8:15 = 2 at 08:15')).toBeVisible()
  await button(page, 'Save').click()
  await expect(page.getByText('Saved at 08:15')).toBeVisible()
  await expect(list(page)).toContainText('08:15')
  await write(page, 'Good day #tea(9am) #tea')
  await expect(list(page)).toContainText('09:00')
  await expect(list(page)).toContainText('Good day')
  // In one go, and back in one go.
  await button(page, 'Undo').click()
  await expect(list(page)).not.toContainText('09:00')
  await expect(list(page)).not.toContainText('Good day')
})

test('a card and the details of a tile take one line', async ({ page }) => {
  await start(page)
  await tile(page, 'Blood pressure').getByRole('button').first().click()
  const sheet = page.getByRole('dialog')
  await sheet.getByLabel('All in one line').fill('118/76')
  await sheet.getByLabel('All in one line').press('Enter')
  await expect(list(page)).toContainText('Upper 118 mmHg')
  await expect(list(page)).toContainText('Lower 76 mmHg')

  await hold(page, tile(page, 'Lifting').getByRole('button').first())
  await sheet.getByLabel('All in one line').fill('8 42.5kg')
  await expect(sheet.getByLabel('How much weight')).toHaveValue('42.5kg')
  await expect(sheet.getByLabel('How much reps')).toHaveValue('8')
  await button(page, 'Log it').click()
  await expect(list(page)).toContainText('Weight 42.5 kg')
})

test('what cannot be read is said, and not counted', async ({ page }) => {
  await start(page)
  await note(page).fill('#distance(far)')
  await expect(page.getByText('Distance: far cannot be read, so it is not counted')).toBeVisible()
  await button(page, 'Save').click()
  await expect(list(page).getByText('not added up')).toBeAttached()
  await write(page, '#distance(3-5km)')
  await write(page, '#distance(1,5)')
  await open(page, 'now')
  await expect(list(page)).toContainText('Distance 3-5km')
})
