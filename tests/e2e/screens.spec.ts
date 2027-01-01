import { experiments } from '../../src/lab/list'
import { atTime, button, expect, madeUp, open, test, timer } from './app'

// Every option of every open question has to work, on a phone and on a large screen. The fixture fails on any error.
for (const e of experiments) {
  test(`${e.question}`, async ({ page }) => {
    await atTime(page)
    await madeUp(page, 30)
    for (const o of e.options) {
      await open(page, e.at.slice(2), `${e.id}.${o.id}`)
      if (e.at === '#/now') {
        const tile = timer(page, 'Workout')
        const start = tile.getByRole('button', { name: 'Start', exact: true })
        if (await start.isVisible()) await start.click()
        const dialog = page.getByRole('dialog')
        if (e.id === 'stop' && o.id === 'sheet') await expect(dialog).toBeVisible()
        if (await dialog.isVisible()) await page.keyboard.press('Escape')
        await tile.getByRole('button', { name: 'Lap', exact: true }).click()
        await tile.getByRole('button', { name: 'Workout, details' }).click()
        await expect(dialog).toBeVisible()
        await page.keyboard.press('Escape')
        await tile.getByRole('button', { name: 'Stop' }).click()
      }
      // Nothing may be wider than the screen.
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${e.id}.${o.id} is too wide`).toBeLessThanOrEqual(0)
    }
  })
}

for (const path of ['days', 'insights', 'theme', 'look', 'look/mood', 'search', 'back', 'places', 'goals', 'dashboards', 'streaks', 'more', 'more/devices', 'more/data', 'more/deleted', 'more/templates', 'more/plugins', 'more/assistants', 'more/settings', 'more/nouns', 'more/contexts', 'more/todos', 'more/permissions', 'zen/workout', 'lab', 'lab/time', 'lab/controls', 'lab/device', 'lab/inside']) {
  test(`${path} fits the screen`, async ({ page }) => {
    await atTime(page)
    await madeUp(page, 30)
    await open(page, path)
    await page.waitForTimeout(400)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })
}

test('trying another way from the screen itself, with a verdict that ends up in the report', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await atTime(page)
  await madeUp(page, 3)
  await open(page)
  await button(page, 'Lab: try this screen another way').click()
  await button(page, /^Rows/).click()
  await page.getByRole('radio', { name: 'Works' }).click()
  await page.getByLabel('Why').fill('Fits everything')
  await page.getByRole('link', { name: /Time machine/ }).click()
  await open(page, 'lab')
  await button(page, 'Copy what I think').click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('- **Rows**: Works. Fits everything')
})
