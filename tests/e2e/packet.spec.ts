import type { Page } from '@playwright/test'
import { atTime, button, expect, hold, open, test } from './app'

const note = (page: Page) => page.getByRole('textbox', { name: 'Note' })
const sheet = (page: Page) => page.getByRole('dialog')
const tile = (page: Page, name: string) => page.locator('.tile', { hasText: name }).first()
async function write(page: Page, text: string) {
  await note(page).fill(text)
  await button(page, 'Save').click()
  await expect(note(page)).toHaveValue('')
}

test('however much is said, the rest follows from the packet', async ({ page }) => {
  await atTime(page)
  await open(page)
  await button(page, 'Add').first().click()
  await button(page, /From the packet/).click()
  await expect(sheet(page)).toBeHidden()

  // By weight, while it is being written.
  await note(page).fill('#cookies(68g)')
  await expect(page.getByText('Cookies: 68g = 6 cookies, 2 servings, 320 kcal, 14 g fat')).toBeVisible()
  await button(page, 'Save').click()
  await expect(tile(page, 'Cookies')).toContainText('6 today')
  await expect(tile(page, 'Calories')).toContainText('320 kcal')
  // By calories, and by servings.
  await write(page, '#cookies(160 kcal)')
  await write(page, '#cookies(1 serving)')
  await expect(tile(page, 'Cookies')).toContainText('12 today')
  await expect(tile(page, 'Calories')).toContainText('640 kcal')

  // The same with the control.
  await hold(page, tile(page, 'Cookies').getByRole('button').first())
  const field = sheet(page).getByRole('textbox', { name: 'Cookies' })
  await field.fill('320kcal')
  await field.press('Enter')
  await expect(field).toHaveValue('6')
  await expect(sheet(page).getByText(/^about 2 servings, 68 g, 320 kcal, 14 g fat/)).toBeVisible()
  await button(page, 'Log it').click()
  await expect(tile(page, 'Calories')).toContainText('960 kcal')
})

test('a pasted label sets up everything that is on it', async ({ page }) => {
  await atTime(page)
  await open(page)
  await button(page, 'Add').first().click()
  await button(page, /^Count One tap/).click()
  await sheet(page).getByLabel('What is it called?').fill('Granola')
  await button(page, 'Add Granola').click()
  await sheet(page).getByText('On the packet').click()
  await sheet(page).getByLabel('What stands on the packet').fill('Nutrition Facts\n8 servings per container\nServing size 2/3 cup (55g)\nCalories 230\nTotal Fat 8g 10%\nIncludes 10g Added Sugars 20%\nProtein 3g')
  await expect(sheet(page).getByLabel('Understood')).toContainText('230 kcal')
  await button(page, 'Use this').click()
  await sheet(page).getByRole('radio', { name: '1 serving' }).click()
  await page.keyboard.press('Escape')
  await note(page).fill('#granola(1 cup)')
  await expect(page.getByText(/Granola: 1 cup = 1.5 servings, 82.5 g, 345 kcal/)).toBeVisible()
  await button(page, 'Save').click()
  await expect(tile(page, 'Granola')).toContainText('1.5 today')
})
