import { isPaired, pack, unpack } from '../core/bundle'
import { fromBase64, join, randomKey, sha256, text, toBase64, utf8 } from '../core/crypto'
import { receive, receiveMedia, send, sendMedia, type Mark, type Mate } from '../core/letters'
import { maySend, roomOf, sync, type Host, type Pipe, type Progress } from '../core/sync'
import { blobIds, dropBlob, getBlob, getLocal, putBlob, putLocal } from '../platform/db'
import { isAbout, type Way } from '../core/ways'
import { load, save } from '../platform/local'
import { RelayBox } from '../platform/relay'
import { store } from './store.svelte'

/** Another device of the same person. Kept on this device only. */
export interface Peer {
  /** Names the letter box. Says nothing about the key. */
  room: string
  secret: string
  role: 'a' | 'b'
  /** Unknown until it was heard from for the first time. */
  device?: string
  name?: string
  /** Address of a relay. Without one, the devices sync when asked to. */
  relay?: string
  read?: Mark
  /** What the last letter was about. `answer` stands for the question it answered. */
  sent?: { rev: number; read: number; ask?: boolean; answer?: string }
  /** What the other device understands. */
  v?: number
  /** Media left in the box. */
  left?: string[]
  last?: number
}

export interface DeviceRow {
  name: string
  /** Whether it keeps recordings and pictures of others. */
  keeps: boolean
  /** Missing if it goes both ways. */
  way?: Way
}

class Peers {
  list = $state.raw<Peer[]>([])
  /** By room: connected, or what went wrong. */
  state = $state<Record<string, { open: boolean; error?: string }>>({})
  /** This device lets go of recordings and pictures once another has them. */
  light = $state(load('light', false))
  #cursors: Record<string, Mark> = {}
  /** By room: how often something was missing without the answer helping, as with an older version that cannot read some of it. */
  #asked = new Map<string, number>()
  #loaded: Promise<void> | undefined

  open() {
    return (this.#loaded ??= (async () => {
      this.list = (await getLocal<Peer[]>('peers')) ?? []
      this.#cursors = (await getLocal<Record<string, Mark>>('cursors')) ?? {}
    })())
  }
  async #keep(list: Peer[]) {
    this.list = list
    await putLocal('peers', list)
  }
  async #edit(room: string, f: Partial<Peer>) {
    await this.#keep(this.list.map((p) => (p.room === room ? { ...p, ...f } : p)))
  }

  async add(secret: Uint8Array<ArrayBuffer>, role: 'a' | 'b', f: Partial<Peer> = {}): Promise<Peer> {
    await this.open()
    const p: Peer = { room: await roomOf(secret), secret: toBase64(secret), role, ...f }
    // Pairing again replaces the old one.
    await this.#keep([...this.list.filter((x) => x.room !== p.room && !(p.device && x.device === p.device && x.relay === p.relay)), p])
    this.introduce()
    this.#restart()
    return p
  }
  async forget(room: string) {
    await this.#keep(this.list.filter((p) => p.room !== room))
    this.#restart()
  }
  introduce() {
    const now = store.get('setting', `device:${store.me.id}`)?.value as DeviceRow | undefined
    const keeps = !this.light && store.way !== 'send'
    if (now?.name !== store.me.name || now.keeps !== keeps || (now.way ?? 'both') !== store.way) store.put('setting', `device:${store.me.id}`, { value: { name: store.me.name, keeps, ...(store.way === 'both' ? {} : { way: store.way }) } satisfies DeviceRow })
  }
  device = (id: string) => store.get('setting', `device:${id}`)?.value as DeviceRow | undefined
  nameOf = (id: string) => (id === store.me.id ? 'this device' : (this.device(id)?.name ?? this.list.find((p) => p.device === id)?.name ?? 'another device'))

  async setLight(on: boolean) {
    this.light = on
    save('light', on)
    this.introduce()
    await this.letGo()
  }

  async setWay(way: Way) {
    await this.open()
    await store.setWay(way)
    // What was read before was read in another way. So both compare from the beginning, and send only what is missing.
    this.#cursors = {}
    await putLocal('cursors', this.#cursors)
    await this.#keep(this.list.map(({ sent: _, ...p }) => p))
    this.#asked.clear()
    this.introduce()
    this.#kick?.(true)
  }

  /** What the core needs to know about this device. */
  readonly host: Host = {
    get device() {
      return store.me.id
    },
    get name() {
      return store.me.name
    },
    get epoch() {
      return store.me.epoch
    },
    changes: (rev, except) => store.changes(rev, except),
    sends: (row) => store.way !== 'receive' || isAbout(row, store.me.id),
    apply: async (rows, from) => void (await store.take(rows, from)),
    cursor: (peer) => this.#cursors[peer],
    setCursor: async (peer, epoch, rev) => {
      this.#cursors = { ...this.#cursors, [peer]: { epoch, rev } }
      await putLocal('cursors', this.#cursors)
    },
    missing: async () => {
      if (this.light || store.way === 'send') return []
      const here = new Set(await blobIds())
      return store.all('media').map((m) => m.id).filter((id) => !here.has(id))
    },
    blob: async (id) => {
      const b = await getBlob(id)
      return b && { type: b.type, data: new Uint8Array(b.data) }
    },
    store: async (id, type, data) => {
      await putBlob({ id, type, data: data.slice().buffer })
      this.#on(id, store.me.id, true)
    },
    held: async (id, by) => this.#on(id, by, true),
  }
  #on(id: string, device: string, has: boolean) {
    const m = store.shared('media').find((x) => x.id === id)
    const on = m?.on ?? []
    if (!m || on.includes(device) === has) return
    store.amend('media', id, { on: has ? [...on, device] : on.filter((d) => d !== device) })
  }

  /** Only what was made here, and only if a device that keeps everything has said that it has it, checked by hash. */
  async letGo() {
    store.sweepSoon()
    if (!this.light) return
    const here = new Set(await blobIds())
    for (const m of store.shared('media')) {
      if (!here.has(m.id) || m.from !== store.me.id || !m.on?.some((d) => d !== store.me.id && this.device(d)?.keeps)) continue
      await dropBlob(m.id)
      this.#on(m.id, store.me.id, false)
    }
  }

  // Directly, over any connection.
  async meet(pipe: Pipe, secret: Uint8Array<ArrayBuffer>, role: 'a' | 'b', report: (p: Progress) => void): Promise<Progress> {
    await this.open()
    this.introduce()
    let device = ''
    const host: Host = Object.create(this.host, { setCursor: { value: (peer: string, epoch: string, rev: number) => ((device = peer), this.host.setCursor(peer, epoch, rev)) } }) as Host
    const { rev } = store.changes(Number.MAX_SAFE_INTEGER)
    const done = await sync(pipe, host, secret, role, report)
    // One that only sends has read it, but does not have it.
    if (this.device(device)?.way !== 'send') store.sentUpTo(rev)
    const known = this.list.find((p) => p.device === device)
    if (known) await this.#edit(known.room, { last: Date.now(), name: done.peer })
    else await this.add(secret, role, { device, name: done.peer, last: Date.now() })
    await this.letGo()
    return done
  }

  // As a file, with whatever the device has for moving files.
  async toFile(lock: string | Peer, media: boolean): Promise<Uint8Array<ArrayBuffer>> {
    this.introduce()
    const peer = typeof lock === 'string' ? undefined : lock
    const have = new Set(media ? await blobIds() : [])
    const list = []
    for (const m of store.shared('media')) {
      if (!have.has(m.id) || (peer?.device && m.on?.includes(peer.device))) continue
      const b = await getBlob(m.id)
      if (b) list.push({ id: m.id, type: b.type, data: new Uint8Array(b.data) })
    }
    return pack({ device: store.me.id, name: store.me.name, rows: store.changes(0).rows.filter((r) => maySend(this.host, r)), media: list }, peer ? fromBase64(peer.secret) : (lock as string))
  }
  /** Returns nothing if it needs a passphrase that was not given. */
  async fromFile(file: Uint8Array<ArrayBuffer>, pass?: string) {
    await this.open()
    let b: Awaited<ReturnType<typeof unpack>> | undefined
    if (isPaired(file)) {
      for (const p of this.list) b ??= await unpack(file, fromBase64(p.secret)).catch(() => undefined)
      if (!b) throw new Error('This file is for a device it was connected with. Send it with a passphrase instead.')
    } else if (!pass) return
    else b = await unpack(file, pass)
    const rows = await store.take(b.rows, b.device)
    let media = 0
    if (!this.light) {
      for (const m of b.media) {
        await this.host.store(m.id, m.type, m.data)
        media++
      }
    }
    this.introduce()
    const peer = this.list.find((p) => p.device === b.device)
    if (peer) await this.#edit(peer.room, { last: Date.now() })
    return { from: b.name, rows, media }
  }

  // Through a relay, by itself. One tab does it for all.
  #stop: (() => void) | undefined
  #kick: ((hurry?: boolean) => void) | undefined
  start() {
    void this.open().then(() => {
      if (!this.list.some((p) => p.relay) || this.#stop) return
      const abort = new AbortController()
      const work = () => new Promise<void>((free) => (this.#stop = this.#run(() => (abort.abort(), free()))))
      this.#stop = () => abort.abort()
      if (navigator.locks) void navigator.locks.request('time-it:relay', { signal: abort.signal }, work).catch(() => {})
      else void work()
    })
  }
  #restart() {
    this.#stop?.()
    this.#stop = undefined
    this.#kick = undefined
    this.start()
  }
  changed() {
    this.#kick?.()
  }
  #run(free: () => void): () => void {
    const ends: (() => void)[] = []
    const kicks: ((hurry?: boolean) => void)[] = []
    for (const { room, relay } of this.list) {
      if (!relay) continue
      const box = new RelayBox(relay, room)
      let busy = false
      let again = false
      let timer: ReturnType<typeof setTimeout> | undefined
      const go = async () => {
        if (busy) return void (again = true)
        busy = true
        try {
          await this.#exchange(room, box)
          this.state[room] = { open: this.state[room]?.open ?? false }
        } catch (e) {
          this.state[room] = { open: false, error: e instanceof Error ? e.message : String(e) }
        }
        busy = false
        if (again) {
          again = false
          void go()
        }
      }
      const kick = (hurry = false) => {
        clearTimeout(timer)
        if (hurry) void go()
        else timer = setTimeout(go, 500)
      }
      kicks.push(kick)
      const me = this.list.find((p) => p.room === room)!.role
      ends.push(box.watch((name) => name !== me && kick(true), (open) => {
        this.state[room] = { ...this.state[room], open }
        if (open) kick(true)
      }), () => clearTimeout(timer))
    }
    const all = (this.#kick = (hurry) => kicks.forEach((k) => k(hurry)))
    // Put away: whatever is waiting goes now. Back again: look for letters.
    const seen = () => all(true)
    document.addEventListener('visibilitychange', seen)
    return () => {
      document.removeEventListener('visibilitychange', seen)
      ends.forEach((f) => f())
      free()
    }
  }
  async #exchange(room: string, box: RelayBox) {
    const p = () => this.list.find((x) => x.room === room)
    const mate = (x: Peer): Mate => ({ secret: fromBase64(x.secret), role: x.role, device: x.device, name: x.name, read: x.read, v: x.v })
    let peer = p()
    if (!peer) return
    const got = await receive(box, this.host, mate(peer))
    if (got) {
      if (got.mate.read?.epoch === store.me.epoch && this.device(got.mate.device!)?.way !== 'send') store.sentUpTo(got.mate.read.rev)
      // It may have been connected in another way before. This one replaces it.
      if (!peer.device) await this.#keep(this.list.filter((x) => x.room === room || x.device !== got.mate.device))
      await this.#edit(room, { device: got.mate.device, name: got.mate.name, read: got.mate.read, v: got.mate.v, last: Date.now() })
      const files = await receiveMedia(box, this.host, mate(peer), (id) => store.get('media', id)?.type ?? '')
      if (files.length) await store.saved()
    }
    peer = p()
    if (!peer) return
    // Recordings first, so that they are there when the letter that mentions them is read.
    const other = peer.device ? this.device(peer.device) : undefined
    if (peer.device && other?.keeps !== false) {
      const here = new Set(await blobIds())
      const left = new Set(peer.left)
      const ids = store.shared('media').filter((m) => here.has(m.id) && !m.on?.includes(peer!.device!) && !left.has(m.id)).map((m) => m.id)
      if (ids.length) {
        await sendMedia(box, this.host, mate(peer), ids)
        await this.#edit(room, { left: [...left, ...ids] })
        peer = p()!
      }
    }
    const read = peer.device ? (this.#cursors[peer.device]?.rev ?? 0) : 0
    const { rev } = store.changes(Number.MAX_SAFE_INTEGER)
    if (got?.same) this.#asked.delete(room)
    const asked = this.#asked.get(room) ?? 0
    const ask = got?.same === false && asked < 3
    const answer = got?.parts && (await sha256(utf8(got.parts))).slice(0, 16)
    // Answering only when there is something to say keeps two devices from thanking each other forever.
    const { sent } = peer
    if (sent?.rev === rev && sent.read === read && (!ask || sent.ask) && (!answer || sent.answer === answer)) return this.letGo()
    if (ask) this.#asked.set(room, asked + 1)
    await store.saved()
    await send(box, this.host, mate(peer), { parts: got?.parts, ask })
    await this.#edit(room, { sent: { rev, read, ask, answer } })
    await this.letGo()
  }
}
export const peers = new Peers()

/** What a QR code holds, behind `#/pair/`: how to connect, the shared key, and where. */
export type Code = { kind: 'relay'; secret: Uint8Array<ArrayBuffer>; relay: string } | { kind: 'offer'; secret: Uint8Array<ArrayBuffer>; code: string } | { kind: 'answer'; code: string }

export const newSecret = randomKey
export function writeCode(c: Code): string {
  if (c.kind === 'answer') return `a${c.code}`
  return c.kind === 'relay' ? `r${toBase64(join(c.secret, utf8(c.relay)))}` : `o${toBase64(join(c.secret, fromBase64(c.code)))}`
}
export function readCode(s: string): Code | null {
  const m = /(?:#\/pair\/|^)([roa])([\w-]{40,})\s*$/.exec(s.trim())
  if (!m) return null
  try {
    if (m[1] === 'a') return { kind: 'answer', code: m[2] }
    const b = fromBase64(m[2])
    const secret = b.slice(0, 32)
    if (m[1] === 'o') return { kind: 'offer', secret, code: toBase64(b.slice(32)) }
    const relay = text(b.slice(32))
    return /^https?:\/\/[^\s/]+(\/[\w./-]*)?$/.test(relay) ? { kind: 'relay', secret, relay } : null
  } catch {
    return null
  }
}
