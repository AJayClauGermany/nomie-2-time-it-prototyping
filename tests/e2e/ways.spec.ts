import type { Page } from '@playwright/test'
import { button, expect, open, test } from './app'
import { go, list, pair, remove, write } from './pair'

const turn = (name: string) => async (page: Page) => {
  await go(page, 'more/devices')
  await page.getByRole('radio', { name: new RegExp(`^${name}`) }).click()
  await expect(page.getByRole('radio', { name: new RegExp(`^${name}`) })).toBeChecked()
}
/** Everything written down on the device, as it is in its storage. */
const stored = (page: Page) =>
  page.evaluate(() => new Promise<string>((ok) => {
    const r = indexedDB.open('time-it')
    r.onsuccess = () => {
      const tx = r.result.transaction(['rows', 'packs'])
      const all = ['rows', 'packs'].map((s) => tx.objectStore(s).getAll())
      tx.oncomplete = () => (r.result.close(), ok(JSON.stringify(all.map((a) => a.result))))
    }
  }))
const addTab = async (page: Page, name: string) => {
  await go(page, 'now')
  await button(page, /^Arrange/).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByLabel('New tab').fill(name)
  await sheet.getByRole('button', { name: 'Add tab' }).click()
  await page.keyboard.press('Escape')
}

test('a phone that only sends: what it logs goes out, and nothing logged elsewhere is on it', async ({ browser }) => {
  await pair(browser, turn('Only send'), async (m, p) => {
    await write(m, 'Only for the computer')
    await write(p, 'From the convention')
    await go(m, 'now')
    await expect(list(m).getByText('From the convention')).toBeVisible()
    await go(m, 'more/devices')
    await expect(m.getByText(/Only sends/)).toBeVisible()
    // How people track comes all the same.
    await addTab(m, 'Convention')
    await expect(p.getByRole('button', { name: 'Convention' })).toBeVisible()
    await p.waitForTimeout(1500)
    await expect(p.getByText('Only for the computer')).toHaveCount(0)
    expect(await stored(p)).not.toContain('Only for the computer')

    // Cleared away on the phone, it stays on the computer. Deleted there, it goes.
    await write(p, 'Second talk')
    await go(m, 'now')
    await expect(list(m).getByText('Second talk')).toBeVisible()
    await p.waitForTimeout(2000)
    await remove(p, 'From the convention')
    await remove(m, 'Second talk')
    await expect(list(p).getByText('Second talk')).toHaveCount(0)
    await expect(list(m).getByText('From the convention')).toBeVisible()

    // After loading it again, and both ways again: what was left out comes after all.
    await p.reload()
    await expect(p.getByText('Only for the computer')).toHaveCount(0)
    await turn('Send and receive')(p)
    await go(p, 'now')
    await expect(list(p).getByText('Only for the computer')).toBeVisible()
  })
})

test('one that only receives: everything comes, and nothing done on it goes out until it may', async ({ browser }) => {
  await pair(browser, turn('Only receive'), async (m, p) => {
    await write(m, 'For all to see')
    await write(p, 'Just here')
    await expect(list(p).getByText('For all to see')).toBeVisible()
    // Deleted on it, the other one keeps it.
    await remove(p, 'For all to see')
    await write(m, 'And this')
    await expect(list(p).getByText('And this')).toBeVisible()
    await m.waitForTimeout(1500)
    await expect(list(m).getByText('For all to see')).toBeVisible()
    await expect(list(m).getByText('Just here')).toHaveCount(0)
    await p.reload()
    await expect(list(p).getByText('Just here')).toBeVisible()

    await go(p, 'more/devices')
    await expect(button(p, /^As a file/)).toHaveCount(0)
    await turn('Send and receive')(p)
    await expect(list(m).getByText('Just here')).toBeVisible()
    await expect(list(m).getByText('For all to see')).toBeVisible()
  })
})

test('a device carries only the tabs it needs, and the other one keeps all', async ({ browser }) => {
  await pair(browser, async () => {}, async (m, p) => {
    await write(m, 'Packing')
    await addTab(m, 'Convention')
    await go(p, 'more/devices')
    const tabs = p.getByRole('group', { name: 'Tabs on this device' })
    await expect(tabs.getByRole('button')).toHaveCount(2)
    await tabs.getByRole('button', { name: 'Now' }).click()
    // One has to stay.
    await expect(tabs.getByRole('button', { name: 'Convention' })).toBeDisabled()
    await p.reload()
    await open(p)
    await expect(p.getByRole('button', { name: /^Sleep/ })).toHaveCount(0)
    await go(m, 'more/devices')
    await expect(m.getByRole('group', { name: 'Tabs on this device' }).locator('[aria-pressed=true]')).toHaveCount(2)
    await go(p, 'more/devices')
    await tabs.getByRole('button', { name: 'Now' }).click()
    await go(p, 'now')
    await expect(p.getByRole('button', { name: 'Convention' })).toBeVisible()
  })
})
