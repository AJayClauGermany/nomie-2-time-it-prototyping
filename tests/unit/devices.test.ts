import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { isPaired, pack, phrase, unpack } from '../../src/core/bundle'
import { randomKey, sha256, utf8 } from '../../src/core/crypto'
import { receive, receiveMedia, send, sendMedia, type Box, type Mate } from '../../src/core/letters'
import { Hlc, latest, merge, write, type Row } from '../../src/core/rows'
import type { Host } from '../../src/core/sync'
import { isAddress, read, squeeze, unsqueeze, withTyped, write as sdp } from '../../src/platform/rtc'
import { start } from '../../relay/server.mjs'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

type Bytes = Uint8Array<ArrayBuffer>

function device(name: string) {
  const rows = new Map<string, { row: Row; rev: number; from?: string }>()
  const blobs = new Map<string, Bytes>()
  const cursors = new Map<string, { epoch: string; rev: number }>()
  const clock = new Hlc(name)
  let rev = 0
  const host: Host = {
    device: name, name, epoch: `${name}-1`,
    changes: (since, except) => ({ rows: [...rows.values()].filter((r) => r.rev > since && (!except || r.from !== except)).map((r) => r.row), rev }),
    apply: async (list, from) => {
      for (const r of list) {
        clock.see(latest(r))
        const old = rows.get(r.id)
        const row = merge(old?.row, r)
        if (row !== old?.row) rows.set(r.id, { row, rev: ++rev, ...(JSON.stringify(row) === JSON.stringify(r) ? { from } : {}) })
      }
    },
    cursor: (p) => cursors.get(p),
    setCursor: async (p, epoch, r) => void cursors.set(p, { epoch, rev: r }),
    missing: async () => [...rows.values()].flatMap((r) => (r.row.f.media as string[]) ?? []).filter((id) => !blobs.has(id)),
    blob: async (id) => (blobs.has(id) ? { type: 'audio/mp4', data: blobs.get(id)! } : undefined),
    store: async (id, _, data) => void blobs.set(id, data),
    held: async () => {},
  }
  const put = (id: string, f: Record<string, unknown>) => rows.set(id, { row: write(rows.get(id)?.row, 'note', id, f, clock.stamp()), rev: ++rev })
  const texts = () => [...rows].sort().map(([id, r]) => `${id}=${r.row.f.text}`)
  /** As after a crash: the last changes are gone, and their numbers are given out again. */
  const lose = (id: string, last = rev) => (rows.delete(id), (rev = last))
  return { host, put, texts, blobs, lose }
}
function box(): Box & { all: Map<string, Bytes> } {
  const all = new Map<string, Bytes>()
  return { all, put: async (n, d) => void all.set(n, d), get: async (n) => all.get(n), drop: async (n) => void all.delete(n) }
}

describe('letters', () => {
  it('bring two devices together that are never awake at the same time', async () => {
    const [a, b, shared, secret] = [device('phone'), device('laptop'), box(), randomKey()]
    let ma: Mate = { secret, role: 'a' }
    let mb: Mate = { secret, role: 'b' }
    a.put('1', { text: 'slept' })
    await send(shared, a.host, ma)
    mb = (await receive(shared, b.host, mb))!.mate
    b.put('2', { text: 'typed on the laptop' })
    await send(shared, b.host, mb)
    ma = (await receive(shared, a.host, ma))!.mate
    a.put('1', { text: 'slept well' })
    // Only what is new, now that the laptop said how far it has read.
    expect((await send(shared, a.host, ma)).rows).toBe(1)
    await receive(shared, b.host, mb)
    expect(b.texts()).toEqual(['1=slept well', '2=typed on the laptop'])
    expect(a.texts()).toEqual(b.texts())
  })

  it('end up the same in whatever order they are written, lost and read', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.record({ who: fc.boolean(), what: fc.constantFrom('write', 'send', 'receive', 'lose'), id: fc.constantFrom('x', 'y', 'z') }), { maxLength: 30 }), async (steps) => {
        const [a, b, shared, secret] = [device('a'), device('b'), box(), randomKey()]
        const mates: Record<string, Mate> = { a: { secret, role: 'a' }, b: { secret, role: 'b' } }
        const get = async (n: 'a' | 'b') => (mates[n] = (await receive(shared, (n === 'a' ? a : b).host, mates[n]))?.mate ?? mates[n])
        for (const [i, s] of steps.entries()) {
          const [n, d] = s.who ? (['a', a] as const) : (['b', b] as const)
          if (s.what === 'write') d.put(s.id, { text: `${i}` })
          else if (s.what === 'send') await send(shared, d.host, mates[n])
          else if (s.what === 'receive') await get(n)
          else shared.all.delete(n)
        }
        for (let i = 0; i < 2; i++) {
          await send(shared, a.host, mates.a)
          await get('b')
          await send(shared, b.host, mates.b)
          await get('a')
        }
        expect(a.texts()).toEqual(b.texts())
      }),
      { numRuns: 40 },
    )
  })

  describe('notice what got lost', () => {
    /** Both read and answer until neither has anything to say, as the app does. */
    const settle = async (a: ReturnType<typeof device>, b: ReturnType<typeof device>, shared: Box, mates: Mate[], rounds = 4) => {
      let rows = 0
      for (let i = 0; i < rounds * 2; i++) {
        const d = [a, b][i % 2]
        const got = await receive(shared, d.host, mates[i % 2])
        if (got) mates[i % 2] = got.mate
        rows = (await send(shared, d.host, mates[i % 2], { parts: got?.parts, ask: got?.same === false })).rows
      }
      return rows
    }
    const met = async () => {
      const [a, b, shared, secret] = [device('phone'), device('laptop'), box(), randomKey()]
      const mates: Mate[] = [{ secret, role: 'a' }, { secret, role: 'b' }]
      for (let i = 0; i < 40; i++) a.put(`a${i}`, { text: `${i}` })
      b.put('b', { text: 'b' })
      await settle(a, b, shared, mates)
      expect(a.texts()).toEqual(b.texts())
      return { a, b, shared, mates }
    }
    it('on the side that read it', async () => {
      const { a, b, shared, mates } = await met()
      b.lose('a3')
      expect(await settle(a, b, shared, mates)).toBe(0)
      expect(b.texts()).toEqual(a.texts())
      expect(b.texts()).toHaveLength(41)
    })
    it('and what a device wrote after a crash, with numbers it had used before', async () => {
      const { a, b, shared, mates } = await met()
      a.lose('a39', 39)
      a.put('after', { text: 'the crash' })
      await settle(a, b, shared, mates)
      expect(a.texts()).toEqual(b.texts())
      expect(a.texts()).toHaveLength(42)
    })
    it('and leave out what the other one said it has', async () => {
      const [a, b, shared, secret] = [device('phone'), device('laptop'), box(), randomKey()]
      for (let i = 0; i < 40; i++) a.put(`a${i}`, { text: `${i}` })
      await send(shared, a.host, { secret, role: 'a' })
      const got = (await receive(shared, b.host, { secret, role: 'b' }))!
      expect((await send(shared, b.host, got.mate, { parts: got.parts })).rows).toBe(0)
    })
  })

  it('carry recordings without showing which ones, and reject swapped ones', async () => {
    const [a, b, shared, secret] = [device('a'), device('b'), box(), randomKey()]
    const data = utf8('a voice')
    const id = await sha256(data)
    a.blobs.set(id, data)
    a.put('1', { text: 'voice', media: [id] })
    const mate: Mate = { secret, role: 'a' }
    await sendMedia(shared, a.host, mate, [id])
    await send(shared, a.host, mate)
    expect([...shared.all.keys()].join()).not.toContain(id.slice(0, 12))
    await receive(shared, b.host, { secret, role: 'b' })
    const [name, sealed] = [...shared.all].find(([n]) => n.startsWith('m-'))!
    shared.all.set(name, shared.all.get('a')!)
    expect(await receiveMedia(shared, b.host, { secret, role: 'b' }, () => 'audio/mp4')).toEqual([])
    shared.all.set(name, sealed)
    expect(await receiveMedia(shared, b.host, { secret, role: 'b' }, () => 'audio/mp4')).toEqual([id])
    expect(shared.all.has(name)).toBe(false)
  })

  it('mean nothing without the key', async () => {
    const [a, b, shared] = [device('a'), device('b'), box()]
    a.put('1', { text: 'private' })
    await send(shared, a.host, { secret: randomKey(), role: 'a' })
    await expect(receive(shared, b.host, { secret: randomKey(), role: 'b' })).rejects.toThrow('could not be opened')
    expect(b.texts()).toEqual([])
  })
})

describe('files', () => {
  it('for a connected device need no words', async () => {
    const secret = randomKey()
    const file = await pack({ device: 'a', name: 'Phone', rows: [], media: [] }, secret)
    expect(isPaired(file)).toBe(true)
    expect((await unpack(file, secret)).name).toBe('Phone')
    await expect(unpack(file, randomKey())).rejects.toThrow()
  })
  it('get words that can be read out loud', () => {
    for (let i = 0; i < 50; i++) expect(phrase()).toMatch(/^([b-z][aiou][b-z][aiou][b-z]-){2}[b-z][aiou][b-z][aiou][b-z]$/)
  })
})

describe('session descriptions', () => {
  const chromium = 'v=0\r\no=- 46 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\na=group:BUNDLE 0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\nc=IN IP4 0.0.0.0\r\na=candidate:1 1 udp 2113937151 192.168.1.7 50123 typ host generation 0\r\na=candidate:2 1 udp 2113937151 0f3b5bd5-9b8c-4e13-93a8-b1d1f7f0c001.local 50124 typ host\r\na=candidate:3 1 udp 2113939711 fd00::1c2:3 50125 typ host\r\na=candidate:4 1 tcp 1518214911 192.168.1.7 9 typ host tcptype active\r\na=ice-ufrag:Ab+/\r\na=ice-pwd:abcdefghijklmnopqrstuv12\r\na=fingerprint:sha-256 ' + Array.from({ length: 32 }, (_, i) => (i * 7 % 256).toString(16).padStart(2, '0').toUpperCase()).join(':') + '\r\na=setup:actpass\r\na=mid:0\r\na=sctp-port:5000\r\n'
  it('fit into a code that is easy to scan, and come back', () => {
    const w = read(chromium)
    const small = squeeze(w)
    expect(small.length).toBeLessThan(140)
    const back = unsqueeze(small)
    expect(back.hosts.map((h) => h.port)).toEqual([50123, 50124, 50125])
    expect(back.hosts[2].host).toBe('fd00:0000:0000:0000:0000:0000:01c2:0003')
    expect(read(sdp(back))).toEqual(back)
  })
  it('say where a device is on a VPN, if someone typed it, and put that first', () => {
    const hidden = { ...read(chromium), hosts: [{ host: '0f3b5bd5-9b8c-4e13-93a8-b1d1f7f0c001.local', port: 50124 }] }
    expect(unsqueeze(squeeze(withTyped(hidden, ['100.101.102.103']))).hosts).toEqual([{ host: '100.101.102.103', port: 50124 }, ...hidden.hosts])
    expect(withTyped(hidden, ['example.com', '1.2.3.999'])).toEqual(hidden)
    expect(['100.64.0.1', 'fd7a:115c:a1e0::1', '256.1.1.1', 'mac.local', ''].map(isAddress)).toEqual([true, true, false, false, false])
  })
  it('cannot smuggle in lines of their own', () => {
    const w = read(chromium)
    expect(() => unsqueeze(squeeze({ ...w, ufrag: 'abcd\r\na=evil:1' }))).toThrow('damaged')
    fc.assert(fc.property(fc.uint8Array({ maxLength: 200 }), (b) => {
      try {
        expect(sdp(unsqueeze(Uint8Array.from(b))).split('\r\n').every((l) => /^(\w=.*)?$/.test(l))).toBe(true)
      } catch (e) {
        expect(e).toBeInstanceOf(Error)
      }
    }))
  })
})

describe('the relay', () => {
  it('keeps letters, tells the other device, and refuses to leave its folder', async () => {
    const data = await mkdtemp(join(tmpdir(), 'time-it-'))
    const { port, stop } = await start({ port: 0, data, app: join(data, 'none') })
    const url = `http://localhost:${port}`
    const room = 'abcdefghijklmnopqrstuv'
    try {
      expect(await (await fetch(`${url}/relay`)).text()).toBe('time-it')
      expect((await fetch(`${url}/relay/${room}/a`)).status).toBe(204)
      const events = await fetch(`${url}/relay/${room}`)
      const reader = events.body!.pipeThrough(new TextDecoderStream()).getReader()
      await reader.read()
      expect((await fetch(`${url}/relay/${room}/a`, { method: 'PUT', body: utf8('sealed') })).status).toBe(204)
      expect((await reader.read()).value).toBe('data: a\n\n')
      await reader.cancel()
      expect(await (await fetch(`${url}/relay/${room}/a`)).text()).toBe('sealed')
      expect(await readdir(join(data, room))).toEqual(['a'])
      for (const bad of [`/relay/short/a`, `/relay/${room}/..%2f..%2fx`, `/relay/${room}/a.b`]) expect((await fetch(url + bad, { method: 'PUT', body: 'x' })).ok).toBe(false)
      for (const bad of ['/..%2f..%2fpackage.json', '/%2e%2e/%2e%2e/package.json', '/....//package.json']) expect((await fetch(url + bad)).status).toBe(404)
      expect(await readFile(join(data, room, 'a'), 'utf8')).toBe('sealed')
    } finally {
      stop()
      await rm(data, { recursive: true })
    }
  })
})
