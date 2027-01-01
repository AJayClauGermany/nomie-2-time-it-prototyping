import { partsOf, sumOf, unlike } from './compare'
import { aesKey, derive, join, open, seal, sha256, text, toBase64, unzip, utf8, zip } from './crypto'
import { readRows, slim, type Row } from './rows'

type Bytes = Uint8Array<ArrayBuffer>

/** Any way to get bytes to one other device and back. */
export interface Pipe {
  send(data: Bytes): Promise<void> | void
  onmessage: ((data: Bytes) => void) | null
  onclose: (() => void) | null
  close(): void
}

/** What syncing needs from storage. */
export interface Host {
  device: string
  name: string
  /** Changes when the storage was emptied, so that others start over. */
  epoch: string
  /** Rows that changed here since `rev`, except those that came from that device. */
  changes(rev: number, except: string): { rows: Row[]; rev: number }
  apply(rows: Row[], from: string): Promise<void>
  /** Whether this may leave the device. Without it, everything may. */
  sends?(row: Row): boolean
  /** How far into the other device's changes we are. */
  cursor(peer: string): { epoch: string; rev: number } | undefined
  setCursor(peer: string, epoch: string, rev: number): Promise<void>
  /** Recordings and pictures we know of, want and do not have. */
  missing(): Promise<string[]>
  blob(id: string): Promise<{ type: string; data: Bytes } | undefined>
  store(id: string, type: string, data: Bytes): Promise<void>
  /** The other device confirmed that it holds this. */
  held(id: string, by: string): Promise<void>
}

/** What is only known of cannot be sent, and a device that only receives keeps the rest to itself. */
export const maySend = (host: Host, row: Row) => !row.stub && (host.sends?.(row) ?? true)

export interface Progress {
  state: 'connecting' | 'rows' | 'media' | 'done' | 'failed'
  sent: number
  received: number
  mediaSent: number
  mediaReceived: number
  peer?: string
  error?: string
}

/** From 2 on: understands slim rows, and compares. Older ones drop what they do not know without a word, so they get nothing new. */
export const VERSION = 2

type Message =
  | { t: 'hello'; v: number; device: string; name: string; epoch: string }
  /** `parts` if we do not know each other yet, or no longer: what is here already. */
  | { t: 'since'; epoch: string; rev: number; parts?: string }
  | { t: 'rows'; rows: Row[] }
  /** The same, slim and compressed, after the message. */
  | { t: 'packed' }
  | { t: 'rows-end'; rev: number }
  /** What is here once the rows of the other one are in. */
  | { t: 'check'; sum: string }
  | { t: 'compare'; parts: string }
  | { t: 'compare-end' }
  | { t: 'want'; ids: string[] }
  | { t: 'blob'; id: string; type: string }
  | { t: 'gone'; id: string }
  | { t: 'held'; id: string }
  | { t: 'finished' }

/**
 * Exchanges what the other side is missing, both ways at once. Rows merge by themselves, so interrupting this at
 * any point is harmless: the cursor only moves once everything is stored.
 *
 * The cursor says how much to send. Whether that was enough is checked afterwards, with one number for everything.
 * If the numbers differ, or there is no cursor yet, the devices compare in groups and send only those that differ.
 */
export async function sync(pipe: Pipe, host: Host, secret: Bytes, role: 'a' | 'b', report: (p: Progress) => void = () => {}, timeout = 20_000): Promise<Progress> {
  const p: Progress = { state: 'connecting', sent: 0, received: 0, mediaSent: 0, mediaReceived: 0 }
  const tell = (more: Partial<Progress> = {}) => report(Object.assign(p, more))
  tell()
  let channel: Awaited<ReturnType<typeof secure>>
  try {
    channel = await secure(pipe, secret, role, timeout)
  } catch (e) {
    pipe.onclose = null
    pipe.close()
    tell({ state: 'failed', error: e instanceof Error ? e.message : String(e) })
    throw e
  }
  let peer = ''
  let peerEpoch = ''
  let peerVersion = 1
  let mySum: string | undefined
  let theirSum: string | undefined
  let wanted = 0
  let mine = false
  let theirs = false

  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>
    const alive = () => {
      clearTimeout(timer)
      timer = setTimeout(() => fail(new Error('The other device stopped answering.')), timeout)
    }
    const fail = (e: Error) => {
      clearTimeout(timer)
      tell({ state: 'failed', error: e.message })
      pipe.onclose = null
      pipe.close()
      reject(e)
    }
    const finish = () => {
      if (!mine || !theirs) return
      clearTimeout(timer)
      tell({ state: 'done' })
      pipe.onclose = null
      resolve(p)
    }
    const doneWanting = async () => {
      mine = true
      await channel.send({ t: 'finished' })
      finish()
    }
    const sendRows = async (all: Row[]) => {
      const rows = all.filter((r) => maySend(host, r))
      for (let i = 0; i < rows.length; i += 400) {
        const batch = rows.slice(i, i + 400)
        if (peerVersion < 2) await channel.send({ t: 'rows', rows: batch })
        else await channel.send({ t: 'packed' }, await zip(utf8(JSON.stringify(batch.map(slim)))))
        tell({ sent: p.sent + batch.length })
      }
    }
    const takeRows = async (list: unknown[]) => {
      const good = readRows(list)
      await host.apply(good, peer)
      tell({ received: p.received + good.length })
    }
    const everything = () => host.changes(0, '').rows
    const media = async () => {
      const ids = await host.missing()
      wanted = ids.length
      if (!wanted) return doneWanting()
      tell({ state: 'media' })
      await channel.send({ t: 'want', ids })
    }
    /** Both look at the same two numbers, so both come to the same conclusion. */
    const compare = async () => {
      if (mySum === undefined || theirSum === undefined) return
      if (mySum === theirSum) return media()
      await channel.send({ t: 'compare', parts: partsOf(everything()) })
    }
    pipe.onclose = () => fail(new Error('The connection was closed.'))

    // One message after the other, so that rows are stored before their pictures arrive.
    let queue = Promise.resolve()
    channel.onmessage = (m, data) => {
      alive()
      queue = queue.then(() => on(m, data)).catch((e) => fail(e instanceof Error ? e : new Error(String(e))))
    }
    channel.onerror = fail

    async function on(m: Message, data?: Bytes) {
      if (m.t === 'hello') {
        peer = m.device
        peerEpoch = m.epoch
        peerVersion = m.v
        if (peer === host.device) throw new Error('This is the same device.')
        tell({ state: 'rows', peer: m.name })
        const seen = host.cursor(peer)
        // It may have had nothing of its own the last time. Then the number is 0, which would mean everything.
        const met = seen?.epoch === m.epoch && seen.rev > 0
        await channel.send({ t: 'since', epoch: seen?.epoch ?? '', rev: met ? seen.rev : 0, ...(met || peerVersion < 2 ? {} : { parts: partsOf(everything()) }) })
      } else if (m.t === 'since') {
        // If they remember a storage we no longer have, they get everything.
        const from = m.epoch === host.epoch ? m.rev : 0
        // Starting over includes what once came from them: a wiped phone gets its own data back.
        const { rows, rev } = host.changes(from, from ? peer : '')
        await sendRows(!from && m.parts ? unlike(rows, m.parts) : rows)
        await channel.send({ t: 'rows-end', rev })
      } else if (m.t === 'rows') {
        await takeRows(m.rows)
      } else if (m.t === 'packed' && data) {
        await takeRows(JSON.parse(text(await unzip(data))) as unknown[])
      } else if (m.t === 'rows-end') {
        await host.setCursor(peer, peerEpoch, m.rev)
        if (peerVersion < 2) return media()
        mySum = sumOf(everything())
        await channel.send({ t: 'check', sum: mySum })
        await compare()
      } else if (m.t === 'check') {
        theirSum = m.sum
        await compare()
      } else if (m.t === 'compare') {
        await sendRows(unlike(everything(), m.parts))
        await channel.send({ t: 'compare-end' })
      } else if (m.t === 'compare-end') {
        await media()
      } else if (m.t === 'want') {
        for (const id of m.ids) {
          const b = await host.blob(id)
          if (b) await channel.send({ t: 'blob', id, type: b.type }, b.data)
          else await channel.send({ t: 'gone', id })
          tell({ mediaSent: p.mediaSent + (b ? 1 : 0) })
        }
      } else if (m.t === 'blob' && data) {
        // The id is the hash of the contents, so a damaged or swapped file cannot get in.
        if ((await sha256(data)) !== m.id) throw new Error('A recording or picture arrived damaged.')
        await host.store(m.id, m.type, data)
        await channel.send({ t: 'held', id: m.id })
        tell({ mediaReceived: p.mediaReceived + 1 })
        if (--wanted === 0) await doneWanting()
      } else if (m.t === 'gone') {
        if (--wanted === 0) await doneWanting()
      } else if (m.t === 'held') await host.held(m.id, peer)
      else if (m.t === 'finished') {
        theirs = true
        finish()
      }
    }
    alive()
    tell()
    void channel.send({ t: 'hello', v: VERSION, device: host.device, name: host.name, epoch: host.epoch }).catch(fail)
  })
}

/**
 * Seals every message with a key both devices got from the QR code. Both add a random number for this one meeting,
 * so old messages cannot be played back. Messages are numbered and marked with their direction, so a relay in
 * between can neither read, change, repeat nor reorder them.
 */
async function secure(pipe: Pipe, secret: Bytes, role: 'a' | 'b', timeout: number) {
  const NONCE = 0
  const MESSAGE = 1
  const me = role.charCodeAt(0)
  const other = role === 'a' ? 'b' : 'a'
  const nonce = crypto.getRandomValues(new Uint8Array(16))
  let out = 0
  let seen = -1
  let key: CryptoKey | undefined
  let met = ''
  let ready: () => void
  let refuse: (e: Error) => void
  const meeting = new Promise<void>((res, rej) => {
    ready = res
    refuse = rej
  })
  const waiting: [Message, Bytes | undefined][] = []
  let sending = Promise.resolve()
  const channel = {
    // Messages that arrive before anyone listens are kept.
    get onmessage() {
      return this.listener
    },
    set onmessage(f) {
      this.listener = f
      while (f && waiting.length) f(...waiting.shift()!)
    },
    listener: null as ((m: Message, data?: Bytes) => void) | null,
    onerror: (_: Error) => {},
    /** One after the other: sealing takes a moment, and a message that overtook another would make that one look like a repeat. */
    send(m: Message, data?: Bytes): Promise<void> {
      const sent = sending.then(async () => {
        const head = utf8(JSON.stringify(m))
        const n = out++
        const body = data ? join(number(head.length), head, data) : join(number(head.length), head)
        await pipe.send(join(new Uint8Array([MESSAGE, me]), number(n), await seal(key!, body, `${role}${n}`)))
      })
      sending = sent.catch(() => {})
      return sent
    },
  }
  // The other device may not be there yet. Whoever comes second asks, and gets an answer.
  const say = (ask: boolean) => pipe.send(join(new Uint8Array([NONCE, me, ask ? 1 : 0]), nonce))
  let queue = Promise.resolve()
  pipe.onmessage = (raw) => {
    if (raw[1] === me) return
    queue = queue.then(async () => {
      if (raw[0] === NONCE) {
        const theirs = raw.slice(3, 19)
        const id = toBase64(theirs)
        if (raw[2] === 1) await say(false)
        if (met === id) return
        if (met) return channel.onerror(new Error('The other device started again. Please try once more.'))
        met = id
        const both = role === 'a' ? join(nonce, theirs) : join(theirs, nonce)
        key = await aesKey(await derive(join(secret, both), 'messages'))
        ready()
        return
      }
      if (raw[0] !== MESSAGE || !key) return
      const n = new DataView(raw.buffer, raw.byteOffset + 2).getUint32(0)
      if (n <= seen) return
      let plain: Bytes
      try {
        plain = await open(key, raw.slice(6), `${other}${n}`)
      } catch {
        return channel.onerror(new Error('A message could not be opened. Are both devices using the same code?'))
      }
      seen = n
      const size = new DataView(plain.buffer, plain.byteOffset).getUint32(0)
      const m = JSON.parse(text(plain.subarray(4, 4 + size))) as Message
      const data = plain.length > 4 + size ? plain.slice(4 + size) : undefined
      if (channel.listener) channel.listener(m, data)
      else waiting.push([m, data])
    })
  }
  const timer = setTimeout(() => refuse(new Error('The other device did not answer.')), timeout)
  pipe.onclose = () => refuse(new Error('The connection was closed.'))
  await say(true)
  await meeting.finally(() => clearTimeout(timer))
  return channel
}

function number(n: number): Bytes {
  const b = new Uint8Array(4)
  new DataView(b.buffer).setUint32(0, n)
  return b
}

/** The name of the meeting place on a relay. It says nothing about the key. */
export const roomOf = async (secret: Bytes) => toBase64(await derive(secret, 'room')).slice(0, 22)
