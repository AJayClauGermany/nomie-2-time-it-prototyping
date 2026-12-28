import type { Page } from '@playwright/test'
import { atTime, button, expect, later, open, test } from './app'

const DAY = 86_400_000
const note = (page: Page) => page.getByRole('textbox', { name: 'Note' })
const log = async (page: Page, text: string) => {
  await note(page).fill(text)
  await button(page, 'Save').click()
}
async function start(page: Page) {
  await atTime(page)
  await open(page)
  await button(page, 'Add').click()
  await button(page, /Things you read off/).click()
  await page.keyboard.press('Escape')
}

test('a meter counts how far it went up, and body weight stays what it was', async ({ page }) => {
  await start(page)
  await log(page, '#odometer(12000) #body_weight(72.4)')
  await expect(button(page, /Odometer from/)).toContainText('from 12000 km')
  await later(page, DAY)
  await expect(button(page, /Body weight 72.4/)).toContainText('72.4 kg, 1 d ago')
  await note(page).fill('#odometer(12034')
  await expect(page.getByText('34 km more than last time')).toBeVisible()
  await note(page).fill('#odometer(1203')
  await expect(page.getByText('less than the 12000 km of last time, so it counts from 0 again')).toBeVisible()
  await log(page, '#odometer(12034) #body_weight(72)')
  await expect(button(page, /Odometer 34/)).toContainText('34 km')
  await expect(button(page, /Body weight 72/)).toContainText('72 kg')
  await button(page, 'Body weight, details').click()
  await expect(page.getByLabel('What counts for a day')).toHaveValue('last')
  expect(await page.getByRole('dialog').evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0)
})

test('something new knows by its name how it adds up', async ({ page }) => {
  await atTime(page)
  await open(page)
  await button(page, 'Add').click()
  await button(page, /Amount/).click()
  await page.getByLabel('What is it called?').fill('Bank balance')
  await button(page, 'Add Bank balance').click()
  await expect(page.getByLabel('What counts for a day')).toHaveValue('last')
  await page.getByLabel('What counts for a day').selectOption('max')
  await expect(page.getByText('The heaviest lift, a fever')).toBeVisible()
})
