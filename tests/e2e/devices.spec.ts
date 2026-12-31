import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from '@playwright/test'
import { start } from '../../relay/server.mjs'
import { button, expect, open, test, timer } from './app'

/** Another device: its own storage, its own identity. */
async function device(browser: Browser, name: string, url = 'http://localhost:4173') {
  const context = await browser.newContext({ baseURL: url, permissions: ['clipboard-read', 'clipboard-write'], viewport: { width: 420, height: 860 } })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  await open(page, 'more/devices')
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByLabel('Name', { exact: true }).blur()
  return { page, context, errors }
}
async function note(page: Page, text: string) {
  await open(page)
  await page.getByRole('textbox', { name: 'Note' }).fill(text)
  await button(page, 'Save').click()
  await expect(page.getByRole('list').getByText(text)).toBeVisible()
}
async function copied(page: Page) {
  await button(page, 'Copy instead').click()
  return page.evaluate(() => navigator.clipboard.readText())
}
const has = (page: Page, text: string) => expect(page.getByRole('list').getByText(text)).toBeVisible()

test('directly: one code each way, then both have everything', async ({ browser }) => {
  const [a, b] = await Promise.all([device(browser, 'Laptop'), device(browser, 'Phone')])
  await note(a.page, 'Written on the laptop')
  await note(b.page, 'Written on the phone')

  await open(a.page, 'more/devices')
  await button(a.page, /^Next to each other/).click()
  const first = await copied(a.page)
  expect(first.length).toBeLessThan(330)
  await b.page.goto(first)
  await expect(b.page.getByText('Is the device that shows this code yours?')).toBeVisible()
  await button(b.page, 'Yes, connect').click()
  const second = await copied(b.page)
  await a.page.getByLabel('Or paste the code').fill(second)
  await expect(a.page.getByText('Phone and this device now have the same.')).toBeVisible()
  await expect(b.page.getByText('Laptop and this device now have the same.')).toBeVisible()

  await open(a.page)
  await has(a.page, 'Written on the phone')
  await open(b.page)
  await has(b.page, 'Written on the laptop')
  expect([...a.errors, ...b.errors]).toEqual([])
  await Promise.all([a.context.close(), b.context.close()])
})

test('directly from another network: the address of the VPN, typed on one side', async ({ browser }) => {
  const address = Object.values(networkInterfaces()).flat().find((i) => i?.family === 'IPv4' && !i.internal)?.address
  test.skip(!address, 'This computer is in no network')
  const [a, b] = await Promise.all([device(browser, 'Laptop'), device(browser, 'Phone')])
  await note(a.page, 'Written far away')
  await open(a.page, 'more/devices')
  await button(a.page, /^Next to each other/).click()
  await a.page.getByText('On a VPN, or in different networks?').click()
  await a.page.getByLabel(/^Or type the address/).fill(address!)
  await button(a.page, 'New code').click()
  await expect(a.page.getByText('This code has the real address of this device in it.')).toBeVisible()
  await b.page.goto(await copied(a.page))
  await button(b.page, 'Yes, connect').click()
  await a.page.getByLabel('Or paste the code').fill(await copied(b.page))
  await expect(b.page.getByText('Laptop and this device now have the same.')).toBeVisible()
  expect([...a.errors, ...b.errors]).toEqual([])
  await Promise.all([a.context.close(), b.context.close()])
})

test('over a relay: by itself, even when one is asleep, and the relay cannot read it', async ({ browser }) => {
  const data = await mkdtemp(join(tmpdir(), 'time-it-'))
  const relay = await start({ port: 0, data })
  const url = `http://localhost:${relay.port}`
  try {
    const [a, b] = await Promise.all([device(browser, 'Laptop', url), device(browser, 'Phone', url)])
    await note(a.page, 'Before they met')
    await open(a.page, 'more/devices')
    await button(a.page, /^Over your own relay/).click()
    await expect(a.page.getByLabel('Its address')).toHaveValue(url)
    await button(a.page, 'Use this relay').click()
    await b.page.goto(await copied(a.page))
    await button(b.page, 'Yes, connect').click()
    await expect(a.page.getByText('Connected with Phone.')).toBeVisible()
    await expect(b.page.getByText('Connected with Laptop.')).toBeVisible()
    await open(b.page)
    await has(b.page, 'Before they met')

    // Live: a stopwatch started on the phone runs on the laptop.
    await open(a.page)
    await timer(b.page, 'Sleep').getByRole('button', { name: 'Start', exact: true }).click()
    await expect(timer(a.page, 'Sleep').getByRole('button', { name: 'Stop' })).toBeVisible()

    // The laptop is closed while the phone writes, and the phone is closed when the laptop wakes up.
    await a.page.goto('about:blank')
    await note(b.page, 'While the laptop was asleep')
    await b.page.getByLabel('Add a picture').setInputFiles('public/icon-192.png')
    await button(b.page, 'Save').click()
    await expect.poll(async () => (await readdir(join(data, (await readdir(data))[0]))).some((n) => n.startsWith('m-'))).toBe(true)
    await b.page.waitForTimeout(700)
    await b.page.goto('about:blank')
    await a.page.goto(url)
    await has(a.page, 'While the laptop was asleep')
    await expect(a.page.getByAltText('Attached')).toBeVisible()
    await expect(a.page.locator('img[src^="blob:"]')).toBeVisible()

    const [room] = await readdir(data)
    let read = 0
    for (const name of await readdir(join(data, room))) {
      // The relay may just have replaced it with a newer one.
      const raw = await readFile(join(data, room, name), 'latin1').catch(() => '')
      read += raw.length
      for (const word of ['laptop', 'Laptop', 'asleep', 'tracker', 'JFIF']) expect(raw).not.toContain(word)
    }
    expect(read).toBeGreaterThan(1000)
    expect([...a.errors, ...b.errors]).toEqual([])
    await Promise.all([a.context.close(), b.context.close()])
  } finally {
    relay.stop()
    await rm(data, { recursive: true })
  }
})

test('over a relay: an entry that got lost on one side comes back', async ({ browser }) => {
  const data = await mkdtemp(join(tmpdir(), 'time-it-'))
  const relay = await start({ port: 0, data })
  const url = `http://localhost:${relay.port}`
  try {
    const [a, b] = await Promise.all([device(browser, 'Laptop', url), device(browser, 'Phone', url)])
    await note(a.page, 'Almost forgotten')
    await open(a.page, 'more/devices')
    await button(a.page, /^Over your own relay/).click()
    await button(a.page, 'Use this relay').click()
    await b.page.goto(await copied(a.page))
    await button(b.page, 'Yes, connect').click()
    await expect(a.page.getByText('Connected with Phone.')).toBeVisible()
    await open(b.page)
    await has(b.page, 'Almost forgotten')
    await b.page.waitForTimeout(2500)

    // Behind the back of the app, as if it had never been saved. The phone still believes that it has read everything.
    await b.page.goto(`${url}/icon-192.png`)
    const lost = await b.page.evaluate(() => new Promise<number>((ok) => {
      const r = indexedDB.open('time-it')
      r.onsuccess = () => {
        let n = 0
        const tx = r.result.transaction(['rows', 'packs'], 'readwrite')
        const isIt = (x: { row: { f: { text?: string } } }) => x.row.f.text === 'Almost forgotten' && ++n > 0
        const rows = tx.objectStore('rows')
        rows.getAll().onsuccess = (e) => (e.target as IDBRequest).result.filter(isIt).forEach((x: { id: string }) => rows.delete(x.id))
        const packs = tx.objectStore('packs')
        packs.getAll().onsuccess = (e) => (e.target as IDBRequest).result.forEach((p: { rows: [] }) => packs.put({ ...p, rows: p.rows.filter((x) => !isIt(x)) }))
        tx.oncomplete = () => (r.result.close(), ok(n))
      }
    }))
    expect(lost).toBe(1)
    await open(b.page)
    await has(b.page, 'Almost forgotten')
    expect([...a.errors, ...b.errors]).toEqual([])
    await Promise.all([a.context.close(), b.context.close()])
  } finally {
    relay.stop()
    await rm(data, { recursive: true })
  }
})

test('capture only: the phone lets go of a picture once the laptop has it', async ({ browser }) => {
  const data = await mkdtemp(join(tmpdir(), 'time-it-'))
  const relay = await start({ port: 0, data })
  const url = `http://localhost:${relay.port}`
  const stored = (p: Page) =>
    p.evaluate(() => new Promise<number>((ok) => {
      const r = indexedDB.open('time-it')
      r.onsuccess = () => {
        const g = r.result.transaction('blobs').objectStore('blobs').count()
        g.onsuccess = () => (r.result.close(), ok(g.result))
      }
    }))
  try {
    const [a, b] = await Promise.all([device(browser, 'Laptop', url), device(browser, 'Phone', url)])
    await b.page.getByLabel(/^Capture only/).check()
    await open(b.page)
    await b.page.getByLabel('Add a picture').setInputFiles('public/icon-192.png')
    await button(b.page, 'Save').click()
    await expect(b.page.getByAltText('Attached')).toBeVisible()
    expect(await stored(b.page)).toBe(1)

    await button(a.page, /^Over your own relay/).click()
    await button(a.page, 'Use this relay').click()
    await b.page.goto(await copied(a.page))
    await button(b.page, 'Yes, connect').click()
    await expect.poll(() => stored(a.page)).toBe(1)
    await expect.poll(() => stored(b.page)).toBe(0)
    await open(b.page)
    // The preview stays, and says where the original is.
    await expect(b.page.getByText('On Laptop')).toBeVisible()
    await expect(b.page.getByAltText('Attached')).toBeVisible()
    // Nothing is left behind in the box.
    await expect.poll(async () => (await readdir(join(data, (await readdir(data))[0]))).filter((n) => n.startsWith('m-'))).toEqual([])
    await Promise.all([a.context.close(), b.context.close()])
  } finally {
    relay.stop()
    await rm(data, { recursive: true })
  }
})

test('as a file: with words the first time', async ({ browser }) => {
  const [a, b] = await Promise.all([device(browser, 'Phone'), device(browser, 'Laptop')])
  await note(a.page, 'In a file')
  await open(a.page, 'more/devices')
  await button(a.page, /^As a file/).click()
  const words = await a.page.locator('output').innerText()
  const [file] = await Promise.all([a.page.waitForEvent('download'), button(a.page, 'Send').click()])
  const bytes = await readFile(await file.path())
  expect(bytes.toString('latin1')).not.toContain('In a file')
  await b.page.getByLabel('Open a file').setInputFiles({ name: 'x.timeit', mimeType: 'application/octet-stream', buffer: bytes })
  const field = b.page.getByLabel('The words the other device shows')
  await field.fill('wrong-words-here')
  await button(b.page, 'Open').click()
  await expect(b.page.getByText('Wrong passphrase')).toBeVisible()
  await field.fill(words)
  await button(b.page, 'Open').click()
  await expect(b.page.getByText(/from Phone$/)).toBeVisible()
  await open(b.page)
  await has(b.page, 'In a file')
  await Promise.all([a.context.close(), b.context.close()])
})

test('a link cannot connect anyone by itself', async ({ page }) => {
  const code = `r${Buffer.concat([Buffer.alloc(32, 7), Buffer.from('http://localhost:9')]).toString('base64url')}`
  for (const end of ['', '?yes', '?agreed=1']) {
    await page.goto(`./?x=${Math.random()}#/pair/${code}${end}`)
    await expect(page.getByText('Is the device that shows this code yours?')).toBeVisible()
    await expect(page).not.toHaveURL(/pair\/r/)
  }
  await button(page, 'No').click()
  await open(page, 'more/devices')
  await expect(page.getByText('Connected')).toHaveCount(0)
})

/** Films the screen of another device: held at an angle, not quite sharp, in poor light. */
async function film(browser: Browser, png: Buffer, file: string) {
  const page = await browser.newPage()
  const [w, h] = [1280, 720]
  const y = await page.evaluate(async ([src, w, h]) => {
    const img = new Image()
    img.src = src
    await img.decode()
    const g = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d')!
    g.fillStyle = '#6b6b6b'
    g.fillRect(0, 0, w, h)
    g.translate(w / 2, h / 2)
    g.rotate(0.14)
    g.filter = 'blur(0.8px) contrast(0.6)'
    const k = 430 / Math.max(img.width, img.height)
    g.drawImage(img, (-img.width * k) / 2, (-img.height * k) / 2, img.width * k, img.height * k)
    const { data } = g.getImageData(0, 0, w, h)
    let out = ''
    for (let i = 0; i < data.length; i += 4) out += String.fromCharCode(Math.max(16, Math.min(235, data[i] * 0.86 + 16 + Math.random() * 12)))
    return btoa(out)
  }, [`data:image/png;base64,${png.toString('base64')}`, w, h] as const)
  await page.close()
  const frame = Buffer.concat([Buffer.from('FRAME\n'), Buffer.from(y, 'base64'), Buffer.alloc((w * h) / 2, 128)])
  await writeFile(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${h} F10:1 Ip A1:1 C420jpeg\n`), frame, frame]))
}

test('with the camera: one device films the code on the other', async ({ browser }) => {
  const data = await mkdtemp(join(tmpdir(), 'time-it-'))
  const relay = await start({ port: 0, data })
  const url = `http://localhost:${relay.port}`
  const a = await device(browser, 'Laptop', url)
  await button(a.page, /^Over your own relay/).click()
  await button(a.page, 'Use this relay').click()
  const code = a.page.getByRole('img', { name: /code/i })
  await expect(code).toBeVisible()
  await film(browser, await code.screenshot(), join(data, 'camera.y4m'))
  const phone = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${join(data, 'camera.y4m')}`] })
  try {
    const b = await device(phone, 'Phone', url)
    await b.page.getByRole('button', { name: 'Scan a code', exact: true }).click()
    await expect(b.page.getByText('Is the device that shows this code yours?')).toBeVisible()
    await button(b.page, 'Yes, connect').click()
    await expect(a.page.getByText('Connected with Phone.')).toBeVisible()
    expect(b.errors).toEqual([])
  } finally {
    await phone.close()
    await a.context.close()
    relay.stop()
    await rm(data, { recursive: true, force: true })
  }
})
