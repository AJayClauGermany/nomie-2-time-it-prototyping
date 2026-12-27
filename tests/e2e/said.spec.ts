import { existsSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { atTime, button, expect, madeUp, open, test } from './app'

const note = (page: Page) => page.getByRole('textbox', { name: 'Note' })
const today = (page: Page) => page.locator('ol').last()
const sorted = (page: Page) => page.getByRole('region', { name: 'Sorted for you' })
async function say(page: Page, text: string) {
  await note(page).fill(text)
  await button(page, 'Save').click()
}
/** A tracker of one's own: a name, and nothing about how one talks about it. */
async function own(page: Page, name: string) {
  await note(page).fill(`#${name}`)
  await page.getByRole('option', { name: `New: ${name}` }).click()
  await note(page).fill('')
}

test('one long breath becomes entries at their times, and the words are kept', async ({ page }) => {
  await atTime(page)
  await madeUp(page, 3)
  await open(page)
  const text = 'Um so I had a coffee at nine and another one around three. I need to call the dentist tomorrow. Mood is good'
  await say(page, text)
  await button(page, 'Look over').click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('region', { name: 'Before' })).toContainText(text)
  const after = sheet.locator('[aria-label=After] > ul > li')
  await expect(after).toHaveCount(4)
  await expect(after.nth(0)).toContainText(/09:00\s*I had a coffee at nine.*Coffee/s)
  await expect(after.nth(1)).toContainText(/15:00\s*Another one around three.*Coffee/s)
  await expect(after.nth(2).getByRole('checkbox')).toBeVisible()
  await expect(after.nth(3)).toContainText(/Mood is good.*Mood 4/s)
  await button(page, 'Looks right').click()
  await expect(sorted(page)).toBeHidden()
  await expect(today(page).getByText('Another one around three')).toBeVisible()
  // The way back to the words is on each entry.
  await today(page).getByRole('button', { name: 'Edit note from 15:00' }).click()
  await button(page, /From what you said at/).click()
  await button(page, 'Leave it as I said it').click()
  await expect(today(page).getByText(text)).toBeVisible()
  await expect(today(page).getByRole('button', { name: 'Edit note from 15:00' })).toBeHidden()
})

test('taking the sorting back leaves one note', async ({ page }) => {
  await atTime(page)
  await madeUp(page, 3)
  await open(page)
  await say(page, 'coffee at nine, and mood is good')
  await expect(page.getByText('Sorted into 2 entries')).toBeVisible()
  await button(page, 'Undo').click()
  await expect(today(page).getByText('coffee at nine, and mood is good')).toBeVisible()
  await expect(sorted(page)).toBeHidden()
})

test('what was said goes with the last thing made from it', async ({ page }) => {
  await atTime(page)
  await madeUp(page, 3)
  await open(page)
  await say(page, 'had a coffee at nine, and mood is good, a secret')
  await button(page, 'Look over').click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: 'Remove' }).first().click()
  await sheet.getByRole('button', { name: 'Remove' }).first().click()
  await expect(sheet).toBeHidden()
  await expect(sorted(page)).toBeHidden()
  await page.waitForTimeout(300)
  const kept = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('time-it'); r.onsuccess = () => ok(r.result) })
    const all = (s: string) => new Promise<unknown[]>((ok) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result) })
    return JSON.stringify([await all('rows'), await all('packs')])
  })
  expect(kept).not.toContain('a secret')
})

test('someone who tracks nothing yet is offered what they talk about', async ({ page }) => {
  await atTime(page)
  await open(page)
  await say(page, 'Slept seven hours and had a coffee at nine')
  await button(page, 'Look over').click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('button', { name: /Sleep 7 h/ })).toBeVisible()
  await button(page, 'Track coffee').click()
  await expect(sheet.getByRole('listitem').filter({ hasText: '09:00' })).toContainText('Coffee')
  await button(page, 'Looks right').click()
  await expect(page.getByText('1 today')).toBeVisible()
})

test('words can be taught, and corrected', async ({ page }) => {
  await atTime(page)
  await madeUp(page, 3)
  await open(page)
  await say(page, 'had a cuppa joe and mood is god')
  // Nothing in it is known, so it is a note like any other.
  await expect(sorted(page)).toBeHidden()
  await say(page, 'had a flatty at nine and mood is god. Stress is a four')
  await button(page, 'Look over').click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: 'flatty', exact: true }).click()
  await sheet.getByRole('combobox', { name: /“flatty” means/ }).selectOption({ label: '☕ Coffee' })
  await button(page, 'Remember it').click()
  await expect(sheet.getByRole('listitem').first()).toContainText('Coffee')
  await button(page, 'Correct the words').click()
  await sheet.getByRole('textbox', { name: 'What you said' }).fill('had a flatty at nine and mood is good. Stress is a four')
  await button(page, 'Sort again').click()
  await expect(sheet.getByText('Mood 4')).toBeVisible()
  await button(page, 'Looks right').click()
  await say(page, 'flatty at ten')
  await expect(page.getByText('Sorted into 1 entry')).toBeVisible()
  await expect(today(page).getByText('10:00')).toBeVisible()
})

// `npm run models` gets them. Where everything has to be tried, not having them is an error.
test.describe('with models', () => {
  test.skip(!existsSync('dist/models/manifest.json') && !process.env.CI, 'built without models')
  const get = async (page: Page, name: string) => {
    await page.goto('./#/more/sorting')
    const g = page.getByRole('group', { name })
    await button(page, 'Get').and(g.getByRole('button')).click()
    await expect(g.getByRole('button', { name: 'Remove' })).toBeVisible({ timeout: 15_000 })
    await page.goto('./#/now')
  }

  test('a tracker nobody described is found by meaning, asked about, and learned', async ({ page, context }) => {
    await atTime(page)
    await open(page)
    await own(page, 'sweets')
    await get(page, 'Related words')
    // From here on without a connection.
    await page.waitForFunction(() => navigator.serviceWorker.ready)
    await context.setOffline(true)
    await say(page, 'way too much candy at three')
    await button(page, 'Look over').click()
    const sheet = page.getByRole('dialog')
    const ask = sheet.getByRole('group', { name: 'Is it Sweets?' })
    await expect(ask).toContainText('Is “candy” • Sweets?')
    await ask.getByRole('button', { name: 'Yes' }).click()
    await expect(ask).toBeHidden()
    await expect(sheet.getByRole('listitem')).toContainText(/15:00.*Sweets/s)
    await button(page, 'Looks right').click()
    await page.goto('./#/more/sorting')
    await button(page, 'Remove').click()
    await page.goto('./#/now')
    await say(page, 'more candy at five')
    await expect(today(page).getByText('17:00')).toBeVisible()
  })

  test('a model reads the sentence, also after the app was closed', async ({ page }) => {
    test.slow()
    await atTime(page)
    await open(page)
    await own(page, 'takeaway')
    await get(page, 'Words in a sentence')
    await say(page, 'Got a pizza delivered around five')
    await page.reload()
    await expect(sorted(page)).toContainText(/1 entry/, { timeout: 20_000 })
    await sorted(page).getByRole('button', { name: /Got a pizza/ }).click()
    await expect(page.getByRole('group', { name: 'Is it Takeaway?' })).toBeVisible()
    await button(page, 'No').click()
    await expect(page.getByRole('dialog').getByRole('listitem')).not.toContainText('Takeaway')
  })

  test('a recording is never lost, whatever the model hears in it', async ({ page }) => {
    test.slow()
    await atTime(page)
    await open(page)
    await get(page, 'Speech')
    await button(page, 'Record').click()
    // The microphone of the test browser beeps.
    await page.waitForTimeout(2500)
    await button(page, 'Stop recording').click()
    await expect(sorted(page)).toContainText('A recording')
    await expect(sorted(page).getByText('Listening')).toBeHidden({ timeout: 40_000 })
    if (await sorted(page).isVisible()) await sorted(page).getByRole('button').first().click()
    await expect(page.locator('audio').first()).toBeVisible()
  })
})
