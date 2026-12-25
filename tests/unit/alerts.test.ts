import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { start } from '../../relay/server.mjs'
import { fromBase64, text, toBase64, utf8 } from '../../src/core/crypto'
import { envelope, newSender, sealPush } from '../../src/core/push'
import { bells, wav } from '../../src/platform/ring.svelte'

describe('a push to oneself', () => {
  it('is sealed as in the example of RFC 8291', async () => {
    const jwk = (d: string, pub: string) => ({ kty: 'EC', crv: 'P-256', d, x: toBase64(fromBase64(pub).slice(1, 33)), y: toBase64(fromBase64(pub).slice(33)) })
    const pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'
    const curve = { name: 'ECDH', namedCurve: 'P-256' }
    const keys = {
      privateKey: await crypto.subtle.importKey('jwk', jwk('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', pub), curve, false, ['deriveBits']),
      publicKey: await crypto.subtle.importKey('raw', fromBase64(pub), curve, true, []),
    }
    const to = { endpoint: '', p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }
    const sealed = await sealPush(to, utf8('When I grow up, I want to be a watermelon'), { salt: fromBase64('DGv6ra1nlYgDCS1FRnbzlw'), keys, size: 0 })
    expect(toBase64(sealed)).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    )
  })
  it('is signed for one place, and always as long as any other', async () => {
    const sender = await newSender()
    const someone = await newSender()
    const to = { endpoint: 'https://push.example/abc', p256dh: someone.public, auth: toBase64(new Uint8Array(16)) }
    const make = (title: string) => envelope(to, sender, 'https://app.example', { title, body: '', tag: 't', navigate: 'https://app.example/', actions: [] }, 1e12)
    const [a, b] = [await make('Tea'), await make('A much longer title, which nobody should be able to tell')]
    expect(a.body.length).toBe(b.body.length)
    const [, head, claims, signature] = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=/.exec(a.authorization)!
    expect(JSON.parse(text(fromBase64(claims)))).toEqual({ aud: 'https://push.example', exp: 1e9 + 3600, sub: 'https://app.example' })
    const key = await crypto.subtle.importKey('raw', fromBase64(sender.public), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, fromBase64(signature), utf8(`${head}.${claims}`))).toBe(true)
  })
})

describe('the relay as an alarm clock', () => {
  const setup = async () => {
    const got: { url: string; body: string; headers: Record<string, unknown>; at: number }[] = []
    const post = createServer((req, res) => {
      let body = ''
      req.setEncoding('base64url').on('data', (d) => (body += d)).on('end', () => (got.push({ url: req.url!, body, headers: req.headers, at: Date.now() }), res.writeHead(201).end()))
    })
    await new Promise<void>((ok) => post.listen(0, ok))
    const port = (post.address() as { port: number }).port
    const data = await mkdtemp(join(tmpdir(), 'time-it-'))
    const open = () => start({ port: 0, data, mayPost: (u: URL) => u.port === String(port) })
    return { got, data, open, to: `http://localhost:${port}`, end: async () => (post.close(), await rm(data, { recursive: true })) }
  }
  const name = (c: string) => c.repeat(22)
  const wake = (port: number, n: string, wait: number, endpoint: string, method = 'PUT') =>
    fetch(`http://localhost:${port}/relay/wake/${n}`, { method, ...(method === 'PUT' ? { body: JSON.stringify({ wait, endpoint, authorization: 'vapid t=a.b.c, k=d', body: 'c2VhbGVk' }) } : {}) })

  it('posts on time, only once, and not what was taken back or moved', async () => {
    const s = await setup()
    const relay = await s.open()
    const from = Date.now()
    await Promise.all([wake(relay.port, name('a'), 250, `${s.to}/a`), wake(relay.port, name('b'), 250, `${s.to}/b`), wake(relay.port, name('c'), 100, `${s.to}/early`)])
    await wake(relay.port, name('b'), 0, '', 'DELETE')
    await wake(relay.port, name('c'), 400, `${s.to}/moved`)
    await expect.poll(() => s.got.length, { timeout: 3000 }).toBe(2)
    expect(s.got.map((g) => g.url)).toEqual(['/a', '/moved'])
    expect(s.got[0].at - from).toBeGreaterThanOrEqual(245)
    expect(s.got[0]).toMatchObject({ body: 'c2VhbGVk', headers: { authorization: 'vapid t=a.b.c, k=d', ttl: '120', urgency: 'high', 'content-encoding': 'aes128gcm' } })
    await expect.poll(() => readdir(join(s.data, '.wake'))).toEqual([])
    relay.stop()
    await s.end()
  })
  it('remembers through a restart', async () => {
    const s = await setup()
    const first = await s.open()
    await wake(first.port, name('a'), 300, `${s.to}/a`)
    first.stop()
    const second = await s.open()
    await expect.poll(() => s.got.map((g) => g.url), { timeout: 3000 }).toEqual(['/a'])
    second.stop()
    await s.end()
  })
  it('posts to nobody but the services of browsers', async () => {
    const data = await mkdtemp(join(tmpdir(), 'time-it-'))
    const relay = await start({ port: 0, data })
    const ask = async (url: string) => (await wake(relay.port, name('x'), 60_000, url)).status
    for (const good of ['https://fcm.googleapis.com/fcm/send/x', 'https://web.push.apple.com/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) expect(await ask(good), good).toBe(204)
    for (const bad of ['http://fcm.googleapis.com/x', 'https://localhost/x', 'http://169.254.169.254/latest', 'https://evil.example/push.apple.com', 'https://push.apple.com.evil.example/', 'https://fcm.googleapis.com:8443/x', 'nonsense']) expect(await ask(bad), bad).toBe(400)
    expect((await wake(relay.port, name('x'), 1e12, 'https://web.push.apple.com/x')).status).toBe(400)
    for (const odd of ['short', '..%2f..%2f..%2f..%2fetc%2fpasswd1', 'a.b']) expect((await wake(relay.port, odd, 1, 'https://web.push.apple.com/x')).status, odd).toBeGreaterThanOrEqual(400)
    relay.stop()
    await rm(data, { recursive: true })
  })
})

describe('the recording for the lock screen', () => {
  it('is silent until the very second, and then rings', async () => {
    const b = new Uint8Array(await wav(90, bells(2), 1).arrayBuffer())
    const size = new DataView(b.buffer)
    expect([size.getUint32(4, true) + 8, size.getUint32(40, true) + 44]).toEqual([b.length, b.length])
    const first = b.findIndex((x, i) => i >= 44 && x !== 128)
    expect((first - 44) / 8000).toBeCloseTo(90, 2)
    expect((b.length - 44) / 8000).toBeCloseTo(90 + 2 * 2.6 + 1, 2)
    // Loud enough to hear, and never cut off.
    expect(Math.max(...b.subarray(first))).toBeGreaterThan(190)
    expect(b.subarray(first).filter((x) => x === 0 || x === 255).length).toBe(0)
  })
})
