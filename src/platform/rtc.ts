import { fromBase64, join, text, toBase64, utf8 } from '../core/crypto'
import { capture } from './permissions.svelte'
import type { Pipe } from '../core/sync'

type Bytes = Uint8Array<ArrayBuffer>

/**
 * Two browsers in the same network talk to each other without any server. They have to tell each other where they
 * are first, which is what the QR codes are for: one each way. A session description is 500 to 2,000 characters of
 * text, of which about 100 bytes matter. The rest is rebuilt from a template.
 */
interface Where {
  setup: 'actpass' | 'active' | 'passive'
  ufrag: string
  pwd: string
  fingerprint: Bytes
  hosts: { host: string; port: number }[]
}

export const canConnect = () => typeof RTCPeerConnection !== 'undefined'

const SETUPS = ['actpass', 'active', 'passive'] as const
const UUID = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})\.local$/i

function ip6(s: string): Bytes | null {
  const [head, tail] = s.split('::')
  const parts = (x = '') => (x ? x.split(':') : [])
  const a = parts(head)
  const b = parts(tail)
  const all = s.includes('::') ? [...a, ...new Array<string>(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b] : a
  if (all.length !== 8 || all.some((p) => !/^[0-9a-f]{1,4}$/i.test(p))) return null
  return Uint8Array.from(all.flatMap((p) => [parseInt(p, 16) >> 8, parseInt(p, 16) & 255]))
}

export function read(sdp: string): Where {
  const get = (name: string) => new RegExp(`^a=${name}:(.*)$`, 'm').exec(sdp)?.[1].trim() ?? ''
  const hosts: Where['hosts'] = []
  for (const m of sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gim)) hosts.push({ host: m[1], port: Number(m[2]) })
  return {
    setup: (get('setup') || 'actpass') as Where['setup'], ufrag: get('ice-ufrag'), pwd: get('ice-pwd'),
    fingerprint: Uint8Array.from(get('fingerprint').replace(/^sha-256 /i, '').split(':'), (h) => parseInt(h, 16)), hosts,
  }
}

export function write(w: Where): string {
  const lines = [
    'v=0', 'o=- 1 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
    ...w.hosts.map((h, i) => `a=candidate:${i + 1} 1 udp ${2113937151 - i * 256} ${h.host} ${h.port} typ host`),
    `a=ice-ufrag:${w.ufrag}`, `a=ice-pwd:${w.pwd}`, `a=fingerprint:sha-256 ${[...w.fingerprint].map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(':')}`,
    `a=setup:${w.setup}`, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:65536', '',
  ]
  return lines.join('\r\n')
}

const isHidden = (host: string) => host.endsWith('.local')
/** An address of the older kind first: most VPNs give out those. Then hidden names, then the long ones. */
const far = (host: string) => (/^169\.254\.|^fe80:/i.test(host) ? 3 : /^\d+(\.\d+){3}$/.test(host) ? 0 : isHidden(host) ? 1 : 2)
/** Whether it is an address someone could type for this device. */
export const isAddress = (s: string) => (/^\d+(\.\d+){3}$/.test(s) ? s.split('.').every((n) => Number(n) < 256) : s.includes(':') && ip6(s) !== null)

/**
 * Browsers hide the real addresses of a device behind a random name until the camera is allowed. Such a name is only
 * understood within one Wi-Fi, and never on the other side of a VPN.
 */
export interface Reach {
  /** Allow the camera for a moment, so that real addresses go into the code. */
  open?: boolean
  /** Addresses the person typed, such as the one their VPN shows. */
  also?: string[]
}
/** A typed address is tried with every door this browser has opened, since it does not say which belongs to it. */
export const withTyped = (w: Where, also: string[] = []): Where => ({
  ...w, hosts: [...also.filter((h) => isAddress(h) && !w.hosts.some((x) => x.host === h)).flatMap((host) => [...new Set(w.hosts.map((x) => x.port))].slice(0, 4).map((port) => ({ host, port }))), ...w.hosts],
})

export function squeeze(w: Where): Bytes {
  const parts: Uint8Array[] = [new Uint8Array([SETUPS.indexOf(w.setup), w.ufrag.length]), utf8(w.ufrag), new Uint8Array([w.pwd.length]), utf8(w.pwd), w.fingerprint]
  // Many of them only make the code harder to scan, so the ones that reach furthest come first.
  for (const { host, port } of [...w.hosts].sort((a, b) => far(a.host) - far(b.host)).slice(0, 8)) {
    const at = new Uint8Array([port >> 8, port & 255])
    const id = UUID.exec(host)
    if (id) parts.push(new Uint8Array([1]), Uint8Array.from(id.slice(1).join('').match(/../g)!, (h) => parseInt(h, 16)), at)
    else if (/^\d+(\.\d+){3}$/.test(host)) parts.push(new Uint8Array([4]), Uint8Array.from(host.split('.'), Number), at)
    else {
      const b = ip6(host)
      if (b) parts.push(new Uint8Array([6]), b, at)
    }
  }
  return join(...parts)
}

export function unsqueeze(b: Bytes): Where {
  let at = 0
  const take = (n: number) => {
    if (at + n > b.length) throw new Error('This code is incomplete.')
    return b.slice(at, (at += n))
  }
  const setup = SETUPS[take(1)[0]]
  const ufrag = text(take(take(1)[0]))
  const pwd = text(take(take(1)[0]))
  if (!setup || !/^[\w+/=-]{4,}$/.test(ufrag) || !/^[\w+/=-]{22,}$/.test(pwd)) throw new Error('This code is damaged.')
  const fingerprint = take(32)
  const hosts: Where['hosts'] = []
  while (at < b.length) {
    const kind = take(1)[0]
    const raw = take(kind === 4 ? 4 : 16)
    const hex = [...raw].map((x) => x.toString(16).padStart(2, '0')).join('')
    const host = kind === 4 ? raw.join('.') : kind === 1 ? `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}.local` : hex.match(/.{4}/g)!.join(':')
    const [hi, lo] = take(2)
    hosts.push({ host, port: hi * 256 + lo })
  }
  return { setup, ufrag, pwd, fingerprint, hosts }
}

/** Waits until the device knows its own addresses. Without servers to ask, that takes milliseconds. */
async function gathered(pc: RTCPeerConnection, reach: Reach) {
  if (pc.iceGatheringState !== 'complete')
    await new Promise<void>((ok) => {
      const timer = setTimeout(ok, 2500)
      pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && (clearTimeout(timer), ok()))
    })
  const w = withTyped(read(pc.localDescription!.sdp), reach.also)
  if (!w.hosts.length) throw new Error('This device has no address in a local network. Is Wi-Fi on?')
  return { code: toBase64(squeeze(w)), hidden: w.hosts.every((h) => isHidden(h.host)) }
}
/** Safari shows real addresses only while the camera is on, so it stays on until they are known. */
async function opening<T>(reach: Reach, work: () => Promise<T>): Promise<T> {
  const stream = reach.open ? await capture({ video: true }) : undefined
  try {
    return await work()
  } finally {
    for (const t of stream?.getTracks() ?? []) t.stop()
  }
}

const PART = 15_000
/** Large messages go in parts, since browsers disagree on how much fits into one. */
function pipe(pc: RTCPeerConnection, ch: RTCDataChannel): Pipe {
  ch.binaryType = 'arraybuffer'
  ch.bufferedAmountLowThreshold = 256_000
  const early: Bytes[] = []
  let parts: Bytes[] = []
  let queue = Promise.resolve()
  let listener: ((d: Bytes) => void) | null = null
  const p: Pipe = {
    get onmessage() {
      return listener
    },
    set onmessage(f) {
      listener = f
      while (f && early.length) f(early.shift()!)
    },
    onclose: null,
    send: (data) =>
      (queue = queue.then(async () => {
        for (let i = 0; i === 0 || i < data.length; i += PART) {
          if (ch.bufferedAmount > 1_000_000) await new Promise((ok) => ch.addEventListener('bufferedamountlow', ok, { once: true }))
          ch.send(join(new Uint8Array([i + PART >= data.length ? 1 : 0]), data.subarray(i, i + PART)))
        }
      })),
    close: () => {
      ch.close()
      pc.close()
    },
  }
  ch.onmessage = (e: MessageEvent<ArrayBuffer>) => {
    const b = new Uint8Array(e.data)
    parts.push(b.slice(1))
    if (!b[0]) return
    const whole = join(...parts)
    parts = []
    if (listener) listener(whole)
    else early.push(whole)
  }
  ch.onclose = () => p.onclose?.()
  pc.addEventListener('connectionstatechange', () => pc.connectionState === 'failed' && p.onclose?.())
  return p
}

/** `hidden`: neither side said where it really is, which is enough only within one Wi-Fi. */
export class Unreached extends Error {
  constructor(readonly hidden: boolean) {
    super(hidden ? 'The devices could not reach each other. Both hid their real address, which works only within one Wi-Fi, and not over a VPN.' : 'The devices could not reach each other, although at least one said where it is. A firewall, a guest network or the VPN keeps them apart.')
  }
}
const hides = (code: string) => unsqueeze(fromBase64(code)).hosts.every((h) => isHidden(h.host))

const opened = (pc: RTCPeerConnection, ch: RTCDataChannel, ms: number, hidden: boolean) =>
  new Promise<Pipe>((ok, fail) => {
    const timer = setTimeout(() => fail(new Unreached(hidden)), ms)
    const done = () => {
      clearTimeout(timer)
      ok(pipe(pc, ch))
    }
    if (ch.readyState === 'open') done()
    else ch.addEventListener('open', done, { once: true })
    pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState !== 'failed') return
      clearTimeout(timer)
      fail(new Unreached(hidden))
    })
  })

/** First device: show `code`, then pass what the other one shows to `answer`. */
export async function offer(reach: Reach = {}) {
  return opening(reach, async () => {
    const pc = new RTCPeerConnection({ iceServers: [] })
    const ch = pc.createDataChannel('sync', { negotiated: true, id: 0 })
    await pc.setLocalDescription(await pc.createOffer())
    const mine = await gathered(pc, reach)
    return {
      ...mine,
      answer: async (code: string) => {
        await pc.setRemoteDescription({ type: 'answer', sdp: write(unsqueeze(fromBase64(code))) })
        return opened(pc, ch, 15_000, mine.hidden && hides(code))
      },
      cancel: () => pc.close(),
    }
  })
}

/** Second device: show `code` until `pipe` arrives. */
export async function answer(code: string, reach: Reach = {}) {
  return opening(reach, async () => {
    const pc = new RTCPeerConnection({ iceServers: [] })
    const ch = pc.createDataChannel('sync', { negotiated: true, id: 0 })
    await pc.setRemoteDescription({ type: 'offer', sdp: write(unsqueeze(fromBase64(code))) })
    await pc.setLocalDescription(await pc.createAnswer())
    const mine = await gathered(pc, reach)
    // Someone has to pick up a laptop and scan in the meantime.
    return { ...mine, pipe: opened(pc, ch, 180_000, mine.hidden && hides(code)), cancel: () => pc.close() }
  })
}
