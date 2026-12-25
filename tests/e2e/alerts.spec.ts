import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { start } from '../../relay/server.mjs'
import { atTime, button, expect, later, NOW, open, test, timer } from './app'

// The small Chromium that tests use otherwise has no notifications.
test.use({ channel: 'chromium', permissions: ['notifications'] })

const MIN = 60_000
const HOUR = 60 * MIN
const alert = (page: Page) => page.getByRole('alertdialog')
const rounds = async (page: Page) => {
  await button(page, 'Add').click()
  await button(page, /^🍅.*Focus and breaks/).or(button(page, /Focus and breaks/)).first().click()
}
/** Counts what is played, because nobody is here to listen. */
const listen = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { played: number[] }
    w.played = []
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener('loadedmetadata', () => w.played.push(this.duration), { once: true })
      return play.call(this)
    }
  })
const played = (page: Page) => page.evaluate(() => (window as unknown as { played: number[] }).played.filter((s) => s > 1))
const shown = (page: Page) => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body, actions: (n as Notification & { actions: { title: string }[] }).actions.map((a) => a.title) })))
/** As if another window were in front. */
const elsewhere = (page: Page) => page.addInitScript(() => (document.hasFocus = () => false))

test('says when time is up, and leads on to what comes next', async ({ page }) => {
  await listen(page)
  await open(page)
  await rounds(page)
  const round = timer(page, 'Focus round')
  await round.getByLabel('Other length, in minutes').fill('0.1')
  await round.getByRole('button', { name: /^Start 0.1/ }).click()
  await expect(alert(page)).toContainText('Focus round: 6 s are up', { timeout: 8000 })
  await expect(round.getByRole('timer')).toHaveText(/^\+0:0\d$/)
  await expect.poll(() => played(page)).toEqual([expect.closeTo(2.6, 1)])
  await alert(page).getByRole('button', { name: 'Start break' }).click()
  await expect(alert(page)).toHaveCount(0)
  await expect(timer(page, 'Break').getByRole('timer')).toHaveText(/^(5:00|4:5\d)$/)
  await expect(round.getByRole('button', { name: 'Start', exact: true })).toBeVisible()
})

test('with several tabs, one of them says it, once, as a notification with buttons', async ({ page, context }) => {
  const other = await context.newPage()
  for (const p of [page, other]) await elsewhere(p)
  await open(page, 'more/alerts')
  await page.getByLabel(/^Notification/).check()
  await open(page)
  await rounds(page)
  await open(other)
  const round = timer(page, 'Focus round')
  await round.getByLabel('Other length, in minutes').fill('0.1')
  await round.getByRole('button', { name: /^Start 0.1/ }).click()
  await expect(timer(other, 'Focus round').getByRole('timer')).toBeVisible()
  await expect.poll(() => shown(page), { timeout: 9000 }).toEqual([{ title: '🍅 Focus round: 6 s are up', body: expect.stringMatching(/^Still counting since/), actions: ['Stop', '5 more min'] }])
  await page.waitForTimeout(500)
  expect((await alert(page).count()) + (await alert(other).count())).toBe(1)

  // Its button, as the browser would report it.
  const [worker] = context.serviceWorkers()
  await worker.evaluate(async () => {
    const sw = self as unknown as { registration: ServiceWorkerRegistration }
    const [notification] = await sw.registration.getNotifications()
    self.dispatchEvent(new (self as unknown as { NotificationEvent: new (t: string, o: object) => Event }).NotificationEvent('notificationclick', { notification, action: 'more' }))
  })
  await expect(round.getByRole('timer')).toHaveText(/^(5:00|4:5\d)$/)
  expect(await shown(page)).toEqual([])
})

test('nothing is said to someone who does not want it, or about what is long over', async ({ page }) => {
  await listen(page)
  await atTime(page)
  await open(page)
  await rounds(page)
  await timer(page, 'Focus round').getByRole('button', { name: 'Start', exact: true }).click()
  await page.waitForTimeout(300)
  await later(page, 3 * HOUR)
  await page.waitForTimeout(800)
  await expect(alert(page)).toHaveCount(0)

  await open(page, 'more/alerts')
  await page.getByLabel(/^Time is up/).uncheck()
  await open(page)
  await timer(page, 'Break').getByLabel('Other length, in minutes').fill('0.1')
  await timer(page, 'Break').getByRole('button', { name: /^Start 0.1/ }).click()
  await expect(timer(page, 'Break').getByRole('timer')).toHaveText(/^\+0:0\d$/, { timeout: 9000 })
  await expect(alert(page)).toHaveCount(0)
  expect(await played(page)).toEqual([])
})

test('something that runs unusually long, for those who ask for it', async ({ page }) => {
  await atTime(page)
  await open(page, 'more/alerts')
  await page.getByLabel(/^Something runs unusually long/).check()
  await open(page)
  await timer(page, 'Sleep').getByRole('button', { name: 'Start', exact: true }).click()
  // Without a history, sleep is thought to be forgotten after 14 hours.
  await page.waitForTimeout(300)
  await later(page, 14 * HOUR - 2000)
  await expect(alert(page)).toContainText('Sleep is still running')
  await alert(page).getByRole('button', { name: 'It ended earlier' }).click()
  await expect(page.getByRole('dialog', { name: /Sleep/ })).toBeVisible()
})

test('an alarm on the nightstand rings until it is touched', async ({ page }) => {
  await listen(page)
  await atTime(page, NOW + 5 * HOUR)
  await open(page)
  await timer(page, 'Sleep').getByRole('button', { name: 'Start', exact: true }).click()
  await button(page, 'Nightstand').click()
  await button(page, 'Set an alarm').click()
  await page.getByLabel('Wake me at').fill('07:00')
  await button(page, 'Set').click()
  await expect(button(page, 'Alarm at 07:00')).toBeVisible()
  await page.waitForTimeout(300)
  await later(page, 8 * HOUR - 3000)
  await expect(alert(page)).toContainText('Time to get up, it is 07:00')
  await expect.poll(async () => (await played(page))[0]).toBeGreaterThan(55)
  await alert(page).getByRole('button', { name: '5 more minutes' }).click()
  await expect(button(page, 'Alarm at 07:05')).toBeVisible()
})

test('on the lock screen: the recording rings by itself, and moves its bell when more time is added', async ({ page }) => {
  await listen(page)
  await open(page, 'more/alerts')
  await page.getByLabel(/Hold the lock screen/).check()
  await open(page)
  await rounds(page)
  const round = timer(page, 'Focus round')
  await round.getByLabel('Other length, in minutes').fill('0.1')
  await round.getByRole('button', { name: /^Start 0.1/ }).click()
  // Six seconds of silence, the bell, and two more of silence.
  await expect.poll(() => played(page)).toEqual([expect.closeTo(6 + 2.6 + 2, 0)])
  await expect.poll(() => page.evaluate(() => [navigator.mediaSession.metadata?.title, navigator.mediaSession.playbackState])).toEqual(['🍅 Focus round', 'playing'])
  await expect(alert(page)).toBeVisible({ timeout: 9000 })
  // Not a second bell on top.
  expect(await played(page)).toHaveLength(1)
  await alert(page).getByRole('button', { name: '5 more minutes' }).click()
  await expect.poll(async () => (await played(page)).at(-1)).toBeCloseTo(300 + 2.6 + 2, -1)
  // Something else that changes leaves it alone.
  const before = (await played(page)).length
  await page.getByRole('textbox', { name: 'Note' }).fill('Halfway')
  await button(page, 'Save').click()
  await page.waitForTimeout(400)
  expect(await played(page)).toHaveLength(before)
  await round.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect.poll(() => page.evaluate(() => navigator.mediaSession.playbackState)).toBe('none')
})

test('through the own relay: a sealed notification while the app is closed', async ({ browser }) => {
  // Stands in for the service of the browser's maker, which cannot be reached from a test.
  const got: Buffer[] = []
  const service = createServer((req, res) => {
    const parts: Buffer[] = []
    req.on('data', (d: Buffer) => parts.push(d)).on('end', () => (got.push(Buffer.concat(parts)), res.writeHead(201).end()))
  })
  await new Promise<void>((ok) => service.listen(0, ok))
  const post = (service.address() as { port: number }).port
  const data = await mkdtemp(join(tmpdir(), 'time-it-'))
  const relay = await start({ port: 0, data, mayPost: (u: URL) => u.port === String(post) })
  const url = `http://localhost:${relay.port}`
  const context = await browser.newContext({ baseURL: url, permissions: ['notifications'] })
  // The keys a browser would keep, kept here instead.
  const keys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const mine = Buffer.from(await crypto.subtle.exportKey('raw', keys.publicKey))
  const auth = Buffer.from(crypto.getRandomValues(new Uint8Array(16)))
  try {
    const page = await context.newPage()
    await page.addInitScript(
      ([endpoint, p256dh, auth]) => {
        PushManager.prototype.getSubscription = async () => null
        PushManager.prototype.subscribe = async () => ({ endpoint, toJSON: () => ({ endpoint, keys: { p256dh, auth } }) }) as unknown as PushSubscription
      },
      [`http://localhost:${post}/me`, mine.toString('base64url'), auth.toString('base64url')],
    )
    await open(page, 'more/alerts')
    await expect(page.getByLabel('Address of the relay')).toHaveValue(url)
    await button(page, 'Use').click()
    await expect(button(page, 'Stop using it')).toBeVisible()
    await open(page)
    await rounds(page)
    const left = page.waitForResponse((r) => r.url().includes('/relay/wake/') && r.request().method() === 'PUT')
    const round = timer(page, 'Focus round')
    await round.getByLabel('Other length, in minutes').fill('0.2')
    await round.getByRole('button', { name: /^Start 0.2/ }).click()
    const sent = await left
    expect(sent.status()).toBe(204)
    expect(sent.request().postData()).not.toContain('Focus')
    const cdp = await context.newCDPSession(page)
    let registrationId = ''
    cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => (registrationId = e.registrations.at(-1)?.registrationId ?? registrationId))
    await cdp.send('ServiceWorker.enable')
    await expect.poll(() => registrationId).not.toBe('')
    // Closed. In front, the app would ring by itself and take this back.
    await page.goto('about:blank')
    await expect.poll(() => got.length, { timeout: 15_000 }).toBe(1)

    // What a browser does with it before it wakes the service worker.
    const sealed = got[0]
    const [salt, theirs] = [sealed.subarray(0, 16), sealed.subarray(21, 86)]
    const hkdf = async (salt: Uint8Array, secret: ArrayBuffer, info: Uint8Array, n: number) =>
      crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(salt), info: new Uint8Array(info) }, await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']), n * 8)
    const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', new Uint8Array(theirs), { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, keys.privateKey, 256)
    const secret = await hkdf(auth, shared, Buffer.concat([Buffer.from('WebPush: info\0'), mine, theirs]), 32)
    const key = await crypto.subtle.importKey('raw', await hkdf(salt, secret, Buffer.from('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt'])
    const plain = Buffer.from(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await hkdf(salt, secret, Buffer.from('Content-Encoding: nonce\0'), 12) }, key, new Uint8Array(sealed.subarray(86)))).toString().replace(/\u0002\0*$/, '')
    await cdp.send('ServiceWorker.deliverPushMessage', { origin: url, registrationId, data: plain })
    await open(page, 'more')
    await expect.poll(() => shown(page)).toEqual([{ title: '🍅 Focus round: 12 s are up', body: expect.stringMatching(/^Still counting since/), actions: ['Stop', '5 more min'] }])
  } finally {
    await context.close()
    relay.stop()
    service.close()
    await rm(data, { recursive: true, force: true })
  }
})
