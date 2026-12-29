import type { Page } from '@playwright/test'
import { years } from '../nomie-years'
import { atTime, button, expect, open, test } from './app'

const log = (id: string, at: string, note: string) => ({ _id: id, note, end: at, start: at, offset: -120, lat: null, lng: null })
const tracker = (tag: string, type: string, more = {}) => ({ tag, type, label: tag[0].toUpperCase() + tag.slice(1), emoji: '⭐', color: '#369DD3', math: 'sum', uom: 'num', ...more })
/** Someone who made Nomie do time and surveys. */
const backup = (extra: object[] = []) => ({
  name: 'n6.1-2026-05-04.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify({
    version: '6.1', created: '2026-05-04T08:00:00Z',
    files: {
      'data/books/2026-05-0': [
        log('a', '2026-05-03T05:00:00Z', '#sleep(27913.4)'),
        ...[1, 2, 3].flatMap((d) => [log(`b${d}`, `2026-05-0${d}T07:00:00Z`, '#work_start'), log(`c${d}`, `2026-05-0${d}T15:00:00Z`, '#work_end')]),
        log('d', '2026-05-03T19:00:00Z', '#survey #mood(7)  #sleep(1)  #read(40)'),
        log('e', '2026-05-03T12:00:00Z', 'Lunch with @ada #coffee'),
        ...extra,
      ],
      'trackers.json': Object.fromEntries([
        tracker('sleep', 'timer', { uom: 'timer', emoji: '😴' }), tracker('mood', 'range', { min: 1, max: 10, math: 'mean' }), tracker('coffee', 'tick'), tracker('read', 'value', { uom: 'min' }),
        tracker('survey', 'note', { note: '#mood #sleep #read' }),
      ].map((t) => [t.tag, t])),
      'boards.json': [{ id: 'main', label: 'Main', elements: ['#sleep', '#mood', '#survey'] }],
    },
  })),
})
const tryIt = async (page: Page, file = backup()) => {
  await open(page, 'more/nomie')
  await page.getByLabel('Choose the file').setInputFiles(file)
  await button(page, 'Try it with a copy').click()
  await expect(page.getByRole('heading', { name: 'This is a trial' })).toBeVisible({ timeout: 30_000 })
}
const tile = (page: Page, name: string) => page.getByRole('article', { name, exact: true }).first()

test('time and surveys from Nomie become timers and cards, first as a trial', async ({ page, context }) => {
  await atTime(page)
  await open(page)
  await page.getByRole('textbox', { name: 'Note' }).fill('Mine from before')
  await button(page, 'Save').click()

  const other = await context.newPage()
  await open(other)

  await open(page, 'more/nomie')
  await page.getByLabel('Choose the file').setInputFiles(backup())
  await expect(page.getByRole('heading', { name: /^9 logs, 1 May 2026 to 3 May 2026/ })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /Work, from #work_start to #work_end/ })).toBeChecked()
  await expect(page.getByRole('combobox', { name: 'What Read is' })).toHaveValue('m')
  await button(page, 'Try it with a copy').click()

  await expect(page.getByText('9 logs became 2 notes and 4 times.')).toBeVisible()
  // Another window would otherwise go on writing to the other data.
  await expect(other.getByText('A trial with your data from Nomie')).toBeVisible()
  await expect(page.getByText('It does.')).toBeVisible()
  await expect(page.getByText('😴 Sleep 23:14 to 07:00, 7 h 45 min')).toBeVisible()
  await expect(page.getByText('#survey #mood(7) #read(0:40:00)')).toBeVisible()

  await open(page, 'days/2026-05-03')
  await expect(page.getByText('Lunch with @ada').first()).toBeVisible()
  await page.getByRole('link', { name: 'Keep it?' }).click()
  await button(page, 'Throw it away').click()
  await button(page, 'Throw it away').last().click()
  await expect(page.getByRole('heading', { name: '1. Save a backup in Nomie' })).toBeVisible()
  await open(page)
  await expect(page.getByText('Mine from before')).toBeVisible()
  await expect(tile(page, 'Work')).toHaveCount(0)
  await expect(other.getByText('A trial with your data from Nomie')).toHaveCount(0)
  expect(await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))).toEqual(['time-it'])
})

test('what was tried and lived with can be kept, and a newer backup adds only what is new', async ({ page }) => {
  await atTime(page)
  await tryIt(page)
  await open(page)
  await button(page, /^Survey \d questions/).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('radio', { name: '4', exact: true }).click()
  await sheet.getByRole('textbox', { name: /^Sleep, hours and minutes/ }).fill('7:30')
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('7 h 30 min').first()).toBeVisible()
  // Nomie notes that the survey was filled in, so it goes on being counted.
  await expect(page.locator('main')).toContainText('⭐ Survey')

  await open(page, 'more/nomie')
  await button(page, 'Keep it').click()
  await expect(page.getByText('A trial with your data')).toHaveCount(0)
  await expect(tile(page, 'Work')).toBeVisible()
  await expect(page.getByText('7 h 30 min').first()).toBeVisible()
  await open(page, 'days/2026-05-03')
  await page.getByText('Lunch with').first().click()
  await page.getByRole('dialog').getByRole('textbox').first().fill('Lunch with @ada, changed here')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()

  await tryIt(page, backup([log('new', '2026-05-03T13:00:00Z', 'Only in the newer one')]))
  await button(page, 'Keep it').click()
  await expect(page.getByText('A trial with your data')).toHaveCount(0)
  await open(page, 'days/2026-05-03')
  await expect(page.getByText('changed here').first()).toBeVisible()
  await expect(page.getByText('Only in the newer one').first()).toBeVisible()

  await open(page, 'more/nomie')
  await button(page, 'Remove everything from Nomie').click()
  await button(page, 'Remove them').click()
  await button(page, 'Undo').click()
  await expect(page.getByRole('heading', { name: 'From Nomie already' })).toBeVisible()
  await button(page, 'Remove everything from Nomie').click()
  await button(page, 'Remove them').click()
  await open(page)
  await expect(page.getByText('7 h 30 min').first()).toBeVisible()
  await open(page, 'days/2026-05-03')
  await expect(page.getByText('Only in the newer one')).toHaveCount(0)
})

test('the report says what happened and nothing about the person', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await atTime(page)
  await tryIt(page)
  await page.getByRole('article', { name: /#survey/ }).getByRole('button', { name: 'Not right' }).click()
  await button(page, 'Copy the report').click()
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toMatch(/Marked as wrong\n1× #t\d+ #t\d+\(0\) #t\d+\(0\) #t\d+\(0\)$/)
  expect(text).not.toMatch(/mood|sleep|lunch|ada|27913/i)
})

test('what is not a Nomie backup says so', async ({ page }) => {
  await open(page, 'more/nomie')
  await page.getByLabel('Choose the file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') })
  await expect(page.getByRole('alert')).toContainText('not a Nomie backup')
})

test('years of logs come in, and the app stays quick', async ({ page }) => {
  test.slow()
  await atTime(page, Date.parse('2026-06-15T08:00:00Z'))
  const { json, logs } = years(8)
  await tryIt(page, { name: 'n.json', mimeType: 'application/json', buffer: Buffer.from(json) })
  await expect(page.getByText(`${logs.toLocaleString('en')} logs became`)).toBeVisible()
  await expect(page.getByText('It does.')).toBeVisible()
  await open(page)
  await tile(page, 'Commute').getByRole('button', { name: 'Start', exact: true }).click()
  await expect(tile(page, 'Commute').getByRole('button', { name: 'Stop' })).toBeVisible()
  await page.reload()
  await expect(tile(page, 'Commute').getByRole('button', { name: 'Stop' })).toBeVisible()
})

test('data of the version before is still there', async ({ page }) => {
  await page.goto('icon-192.png')
  await page.evaluate(() => new Promise<void>((ok) => {
    const r = indexedDB.open('time-it', 1)
    r.onupgradeneeded = () => {
      r.result.createObjectStore('rows', { keyPath: 'id' }).put({ id: 'note:old', rev: 1, row: { id: 'note:old', kind: 'note', f: { at: Date.now(), off: -new Date().getTimezoneOffset(), text: 'Written long ago' }, t: { at: '0mb000000.0000.x', off: '0mb000000.0000.x', text: '0mb000000.0000.x' } } })
      r.result.createObjectStore('blobs', { keyPath: 'id' })
      r.result.createObjectStore('local')
    }
    r.onsuccess = () => (r.result.close(), ok())
  }))
  await open(page)
  await expect(page.getByText('Written long ago')).toBeVisible()
  await page.waitForTimeout(2500)
  await page.reload()
  await expect(page.getByText('Written long ago')).toBeVisible()
})
