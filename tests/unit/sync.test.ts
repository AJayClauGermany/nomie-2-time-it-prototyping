import { describe, expect, it, vi } from 'vitest'
import { randomKey, sha256, utf8 } from '../../src/core/crypto'
import { Hlc, latest, merge, write, type Row } from '../../src/core/rows'
import { sync, type Host, type Pipe } from '../../src/core/sync'

type Bytes = Uint8Array<ArrayBuffer>

class Device implements Host {
  rows = new Map<string, { row: Row; rev: number; from?: string }>()
  blobs = new Map<string, { type: string; data: Bytes }>()
  cursors = new Map<string, { epoch: string; rev: number }>()
  confirmed: string[] = []
  rev = 0
  epoch = crypto.randomUUID()
  clock: Hlc
  constructor(readonly device: string, readonly keepsMedia = true) {
    this.clock = new Hlc(device)
  }
  get name() {
    return this.device
  }
  put(id: string, f: Record<string, unknown>) {
    this.rows.set(id, { row: write(this.rows.get(id)?.row, 'media' in f ? 'note' : 'note', id, f, this.clock.stamp()), rev: ++this.rev })
  }
  async attach(id: string, body: string) {
    const data = utf8(body)
    const hash = await sha256(data)
    this.blobs.set(hash, { type: 'audio/mp4', data })
    this.put(id, { text: 'voice', media: [hash] })
    return hash
  }
  changes(rev: number, except: string) {
    return { rows: [...this.rows.values()].filter((r) => r.rev > rev && r.from !== except).map((r) => r.row), rev: this.rev }
  }
  async apply(rows: Row[], from: string) {
    for (const r of rows) {
      this.clock.see(latest(r))
      const old = this.rows.get(r.id)
      const row = merge(old?.row, r)
      if (row !== old?.row) this.rows.set(r.id, { row, rev: ++this.rev, ...(JSON.stringify(row) === JSON.stringify(r) ? { from } : {}) })
    }
  }
  cursor = (p: string) => this.cursors.get(p)
  async setCursor(p: string, epoch: string, rev: number) {
    this.cursors.set(p, { epoch, rev })
  }
  async missing() {
    if (!this.keepsMedia) return []
    return [...new Set([...this.rows.values()].flatMap((r) => (r.row.f.media as string[]) ?? []))].filter((id) => !this.blobs.has(id))
  }
  blob = async (id: string) => this.blobs.get(id)
  async store(id: string, type: string, data: Bytes) {
    this.blobs.set(id, { type, data })
  }
  async held(id: string) {
    this.confirmed.push(id)
  }
  view() {
    return JSON.stringify([...this.rows].sort().map(([id, r]) => [id, Object.entries(r.row.f).sort()]))
  }
}

/** Two ends in one process. `spy` sees and may change what passes, as a relay could. */
function wire(spy: (d: Bytes, from: string) => Bytes | null | Bytes[] = (d) => d, lateB = 0): [Pipe, Pipe] {
  const make = (): Pipe => ({ send() {}, onmessage: null, onclose: null, close() {} })
  const [a, b] = [make(), make()]
  let bIsThere = !lateB
  if (lateB) setTimeout(() => (bIsThere = true), lateB)
  const link = (from: Pipe, to: Pipe, name: string) => {
    from.send = async (d) => {
      const out = spy(d.slice(), name)
      await Promise.resolve()
      if ((name === 'a' && !bIsThere) || !out) return
      for (const x of Array.isArray(out) ? out : [out]) queueMicrotask(() => to.onmessage?.(x))
    }
    from.close = () => to.onclose?.()
  }
  link(a, b, 'a')
  link(b, a, 'b')
  return [a, b]
}
const run = (a: Device, b: Device, [x, y] = wire(), key = randomKey(), other = key) => Promise.all([sync(x, a, key, 'a', undefined, 1500), sync(y, b, other, 'b', undefined, 1500)])

describe('two devices', () => {
  it('end up with the same, and send only what is new the next time', async () => {
    const [phone, laptop] = [new Device('phone'), new Device('laptop')]
    for (let i = 0; i < 900; i++) phone.put(`p${i}`, { text: `#coffee ${i}` })
    laptop.put('l1', { text: 'from the laptop' })
    const [first] = await run(phone, laptop)
    expect(first).toMatchObject({ state: 'done', sent: 900, received: 1 })
    expect(laptop.view()).toBe(phone.view())

    phone.put('p5', { text: 'changed' })
    laptop.put('p5', { at: 5 })
    const [again] = await run(phone, laptop)
    expect(again).toMatchObject({ sent: 1, received: 1 })
    expect(laptop.view()).toBe(phone.view())
    expect(phone.rows.get('p5')!.row.f).toEqual({ text: 'changed', at: 5 })
    const [last] = await run(phone, laptop)
    expect(last.sent + last.received).toBeLessThanOrEqual(2)
  })
  it('move recordings, and confirm each before the phone lets go of it', async () => {
    const [phone, laptop] = [new Device('phone', false), new Device('laptop')]
    const id = await phone.attach('v', 'a voice note')
    await run(phone, laptop)
    expect(laptop.blobs.has(id)).toBe(true)
    expect(phone.confirmed).toEqual([id])
    phone.blobs.clear()
    await run(phone, laptop)
    expect(phone.blobs.size).toBe(0)
    expect(laptop.blobs.has(id)).toBe(true)
  })
  it('start over when one of them was emptied', async () => {
    const [phone, laptop] = [new Device('phone'), new Device('laptop')]
    phone.put('p', { text: 'x' })
    await run(phone, laptop)
    const fresh = new Device('phone')
    await run(fresh, laptop)
    // The laptop got the row from this phone, so it has to know that the phone lost it.
    expect(fresh.view()).toBe(laptop.view())
  })
  it('keep the order of their messages, also when sealing the first one takes longest', async () => {
    const [phone, laptop] = [new Device('phone'), new Device('laptop')]
    phone.put('p', { text: 'x' })
    const real = crypto.subtle.encrypt.bind(crypto.subtle)
    let n = 0
    const slow = vi.spyOn(crypto.subtle, 'encrypt').mockImplementation(async (...a) => {
      const wait = Math.max(0, 40 - 20 * n++)
      const out = await real(...a)
      await new Promise((r) => setTimeout(r, wait))
      return out
    })
    try {
      const [done] = await run(phone, laptop)
      expect(done).toMatchObject({ state: 'done', sent: 1 })
    } finally {
      slow.mockRestore()
    }
    expect(laptop.view()).toBe(phone.view())
  })
  it('find each other when one comes later', async () => {
    const [phone, laptop] = [new Device('phone'), new Device('laptop')]
    phone.put('p', { text: 'x' })
    const [x, y] = wire(undefined, 60)
    const key = randomKey()
    const first = sync(x, phone, key, 'a', undefined, 2000)
    await new Promise((r) => setTimeout(r, 120))
    await Promise.all([first, sync(y, laptop, key, 'b', undefined, 2000)])
    expect(laptop.view()).toBe(phone.view())
  })
})

describe('someone in between', () => {
  const secret = 'the dream about the harbour'
  const pair = () => {
    const [phone, laptop] = [new Device('phone'), new Device('laptop')]
    for (let i = 0; i < 5; i++) phone.put(`p${i}`, { text: secret })
    return [phone, laptop] as const
  }
  it('sees nothing readable', async () => {
    let seen = ''
    await run(...pair(), wire((d) => ((seen += new TextDecoder('latin1').decode(d)), d)))
    expect(seen.length).toBeGreaterThan(500)
    expect(seen).not.toContain('dream')
    expect(seen).not.toContain('phone')
  })
  it('cannot change a message', async () => {
    let n = 0
    const [phone, laptop] = pair()
    const [x, y] = wire((d, from) => {
      if (from === 'a' && d[0] === 1 && ++n === 3) d[d.length - 1] ^= 1
      return d
    })
    const key = randomKey()
    const ends = await Promise.allSettled([sync(x, phone, key, 'a', undefined, 500), sync(y, laptop, key, 'b', undefined, 500)])
    expect(ends[1]).toMatchObject({ status: 'rejected', reason: { message: expect.stringContaining('could not be opened') } })
    expect(laptop.rows.size).toBe(0)
  })
  it('gains nothing from repeating messages', async () => {
    const [phone, laptop] = pair()
    await run(phone, laptop, wire((d) => [d, d.slice()]))
    expect(laptop.view()).toBe(phone.view())
  })
  it('cannot play an old meeting back', async () => {
    const [phone, laptop] = pair()
    const key = randomKey()
    const old: Bytes[] = []
    await run(phone, laptop, wire((d, from) => (from === 'a' ? (old.push(d.slice()), d) : d)), key)
    const target = new Device('target')
    const pipe: Pipe = { send() {}, onmessage: null, onclose: null, close() {} }
    const failed = expect(sync(pipe, target, key, 'b', undefined, 300)).rejects.toThrow()
    await new Promise((r) => setTimeout(r, 20))
    for (const d of old) pipe.onmessage?.(d)
    await failed
    expect(target.rows.size).toBe(0)
  })
  it('gets nowhere with another code', async () => {
    const [phone, laptop] = pair()
    await expect(run(phone, laptop, wire(), randomKey(), randomKey())).rejects.toThrow()
    expect(laptop.rows.size).toBe(0)
  })
})
