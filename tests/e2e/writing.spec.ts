import { atTime, button, expect, madeUp, open, test } from './app'

test('plain words become values, once accepted', async ({ page }) => {
  await atTime(page)
  await madeUp(page, 3)
  await open(page, 'now', 'said.while')
  await page.getByRole('textbox', { name: 'Note' }).fill('Slept about 7 hours, two coffees')
  await button(page, '😴 Sleep about 7 h').click()
  await button(page, '☕ Coffee 2').click()
  await expect(page.getByRole('textbox', { name: 'Note' })).toHaveValue('Slept about 7 hours, two coffees #sleep(~7h) #coffee(2)')
  await button(page, 'Save').click()
  const today = page.getByRole('list').last()
  await expect(today.getByRole('button', { name: /Sleep about 7 h/ })).toBeVisible()
  await expect(today.getByText('Coffee 2')).toBeVisible()
})

test('a tag brings up its own control', async ({ page }) => {
  await madeUp(page, 3)
  await open(page)
  await page.getByRole('textbox', { name: 'Note' }).pressSequentially('Long walk #moo')
  await page.keyboard.press('Enter')
  await page.getByRole('radio', { name: '4' }).click()
  await expect(page.getByRole('textbox', { name: 'Note' })).toHaveValue('Long walk #mood(4) ')
})

test('a new tag can be made while writing', async ({ page }) => {
  await open(page)
  await page.getByRole('textbox', { name: 'Note' }).pressSequentially('#guitar')
  await page.getByRole('option', { name: 'New: guitar' }).click()
  await button(page, 'Save').click()
  await expect(page.getByText('• Guitar')).toBeVisible()
})

test('Markdown works, and nothing written can run', async ({ page }) => {
  await open(page)
  await page.getByRole('textbox', { name: 'Note' }).fill('# Plans\n- [ ] call **mum**\n- [x] tea\n<img src=x onerror=alert(1)> [x](javascript:alert(1)) https://example.com/a')
  await button(page, 'Save').click()
  const box = page.getByRole('checkbox', { name: 'Done' }).first()
  await box.check()
  await page.reload()
  await expect(box).toBeChecked()
  await expect(page.getByText('<img src=x onerror=alert(1)>')).toBeVisible()
  await expect(page.locator('a[href^="javascript"]')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'example.com/a' })).toHaveAttribute('rel', 'noopener noreferrer')
})

test('a picture loses what is hidden in it', async ({ page }) => {
  await open(page)
  // A real JPEG with a note in its header, where cameras put the place it was taken.
  const jpeg = await page.evaluate(async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 400, height: 300 })
    c.getContext('2d')!.fillRect(0, 0, 200, 300)
    const b = new Uint8Array(await (await new Promise<Blob>((r) => c.toBlob((x) => r(x!), 'image/jpeg'))).arrayBuffer())
    const secret = new TextEncoder().encode('GPS 52.5200 13.4050')
    return [...b.slice(0, 2), 0xff, 0xfe, 0, secret.length + 2, ...secret, ...b.slice(2)]
  })
  await page.getByLabel('Add a picture').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg) })
  await button(page, 'Save').click()
  await expect(page.getByAltText('Attached')).toBeVisible()
  const stored = await page.evaluate(
    () =>
      new Promise<string>((ok) => {
        const r = indexedDB.open('time-it')
        r.onsuccess = () => {
          const g = r.result.transaction('blobs').objectStore('blobs').getAll()
          g.onsuccess = () => ok(new TextDecoder('latin1').decode(g.result[0].data))
        }
      }),
  )
  expect(stored.length).toBeGreaterThan(500)
  expect(stored).not.toContain('GPS')
})

test('a voice note is recorded, kept and can be played', async ({ page }) => {
  await open(page)
  await button(page, 'Record').click()
  await expect(page.getByText('0:01')).toBeVisible()
  await button(page, 'Stop recording').click()
  await page.getByRole('textbox', { name: 'Note' }).fill('Said it out loud')
  await button(page, 'Save').click()
  await page.reload()
  const audio = page.locator('audio')
  await expect(audio).toBeVisible()
  expect(await audio.evaluate(async (a: HTMLAudioElement) => (await a.play(), await new Promise((r) => setTimeout(r, 300)), a.currentTime))).toBeGreaterThan(0)
})

test('what was being written and said survives a closed app', async ({ page }) => {
  await open(page)
  await page.getByRole('textbox', { name: 'Note' }).fill('Half a thought')
  await button(page, 'Record').click()
  await expect(page.getByText('0:04')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Note' })).toHaveValue('Half a thought')
  await expect(page.getByText('This much is left')).toBeVisible()
  // Going to another screen puts it aside too.
  await button(page, 'Record').click()
  await expect(page.getByText('0:01')).toBeVisible()
  await page.getByRole('link', { name: 'Days' }).click()
  await page.getByRole('link', { name: 'Now', exact: true }).click()
  await expect(button(page, 'Remove attachment')).toHaveCount(2)
  await button(page, 'Save').click()
  await expect(page.getByRole('textbox', { name: 'Note' })).toHaveValue('')
  await page.reload()
  await expect(page.locator('audio')).toHaveCount(2)
  await expect(page.getByRole('textbox', { name: 'Note' })).toHaveValue('')
})

test('deleting can be undone, and leaves nothing behind after 30 days', async ({ page }) => {
  const left = () =>
    page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((ok) => (indexedDB.open('time-it').onsuccess = (e) => ok((e.target as IDBOpenDBRequest).result)))
      const all = (s: string) => new Promise<unknown[]>((ok) => (db.transaction(s).objectStore(s).getAll().onsuccess = (e) => ok((e.target as IDBRequest).result)))
      const [rows, blobs] = [[...(await all('rows')), ...(await all('packs'))], await all('blobs')]
      db.close()
      return { text: JSON.stringify(rows) + JSON.stringify(localStorage), blobs: blobs.length }
    })
  await open(page)
  await button(page, 'Record').click()
  await expect(page.getByText('0:01')).toBeVisible()
  await button(page, 'Stop recording').click()
  await page.getByRole('textbox', { name: 'Note' }).fill('Nobody should read this')
  await button(page, 'Save').click()
  const remove = async () => {
    await page.getByText('Nobody should read this').click()
    await button(page, 'Delete').click()
    await expect(page.getByText('Nobody should read this')).toHaveCount(0)
  }
  await remove()
  await button(page, 'Undo').click()
  await expect(page.locator('audio')).toBeVisible()
  expect(await left()).toMatchObject({ text: expect.stringContaining('Nobody should'), blobs: 1 })
  await remove()
  await page.reload()
  expect(await left()).toMatchObject({ text: expect.stringContaining('Nobody should'), blobs: 1 })
  const days = (n: number) => new Date(Date.now() + n * 86_400_000)
  await page.clock.setSystemTime(days(29))
  await page.reload()
  await page.waitForTimeout(500)
  expect(await left()).toMatchObject({ text: expect.stringContaining('Nobody should'), blobs: 1 })
  await page.clock.setSystemTime(days(31))
  await page.reload()
  await expect.poll(async () => (await left()).text).not.toContain('Nobody should')
  await expect.poll(async () => (await left()).blobs).toBe(0)
})

test('a tap counts even if the app is closed in the same moment', async ({ page, context }) => {
  await open(page)
  await page.getByLabel('Add a picture').setInputFiles('public/icon-192.png')
  await page.getByRole('textbox', { name: 'Note' }).fill('Just in time')
  await expect(button(page, 'Remove attachment')).toBeVisible()
  // What went wrong once, on a slow machine: the picture was written first, and the note would have come after it.
  await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 10 })
  await page.evaluate(() => {
    ;[...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Save' || b.innerText.trim() === 'Save')!.click()
    // As early as anything can happen after a tap.
    setTimeout(() => location.reload())
  })
  await expect(page.getByText('Just in time')).toBeVisible()
  await expect(page.getByAltText('Attached')).toBeVisible()
})
