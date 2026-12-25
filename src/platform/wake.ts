import { fromBase64, sha256, toBase64, utf8 } from '../core/crypto'
import { envelope, newSender, type PushText, type Sender, type Target } from '../core/push'
import { load, save } from './local'

/**
 * Notifications that come while the app is closed, by way of a relay the person runs themselves. The keys never leave
 * this device, so neither the relay nor the service of the browser's maker can read what they carry.
 */
interface Kept {
  relay: string
  sender: Sender
  to: Target
}
export const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window
const kept = () => load<Kept | null>('push', null)
export const pushRelay = () => kept()?.relay ?? ''

/** Whether a relay is new enough to post anything. */
export async function wakes(relay: string): Promise<boolean> {
  try {
    const r = await fetch(`${relay}/relay/wake`, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(6000) })
    return r.ok && (await r.text()) === 'time-it'
  } catch {
    return false
  }
}

export async function subscribe(relay: string) {
  const worker = await navigator.serviceWorker.ready
  const sender = kept()?.sender ?? (await newSender())
  // One made with other keys cannot be used any more.
  await (await worker.pushManager.getSubscription())?.unsubscribe()
  const s = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64(sender.public) })
  const { keys } = s.toJSON()
  if (!keys) throw new Error('This browser did not say how to write to it.')
  save('push', { relay, sender, to: { endpoint: s.endpoint, p256dh: keys.p256dh, auth: keys.auth } } satisfies Kept)
}
export async function unsubscribe() {
  save('push', undefined)
  save('pushed', undefined)
  if (!canPush()) return
  const worker = await navigator.serviceWorker.getRegistration()
  await (await worker?.pushManager.getSubscription())?.unsubscribe()
}

export interface Due extends PushText {
  id: string
  /** How long from now, in real time. */
  wait: number
}
const hour = 60 * 60_000
let busy: Promise<void> = Promise.resolve()
/** Makes what waits at the relay the same as `list`. Only what is different is sent. */
export function leave(list: Due[]): Promise<void> {
  return (busy = busy.then(() => bring(list)).catch(() => {}))
}
async function bring(list: Due[]) {
  const k = kept()
  if (!k) return
  const now = Date.now()
  const there = load<Record<string, number>>('pushed', {})
  const want = new Map(list.filter((d) => d.wait < 24 * hour).map((d) => [d.id, d]))
  // The name is known to nobody else, and is the same again if the time of one moves.
  const name = async (id: string) => toBase64(Uint8Array.from((await sha256(utf8(`${k.sender.private.d}/${id}`))).match(/../g)!, (x) => parseInt(x, 16))).slice(0, 22)
  const ask = async (id: string, init: RequestInit) => {
    const r = await fetch(`${k.relay}/relay/wake/${await name(id)}`, { ...init, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', keepalive: true })
    if (!r.ok) throw new Error(`The relay answered with ${r.status}.`)
  }
  const jobs: Promise<void>[] = []
  for (const [id, at] of Object.entries(there)) {
    if (at < now) delete there[id]
    else if (!want.has(id)) jobs.push(ask(id, { method: 'DELETE' }).then(() => void delete there[id]))
  }
  for (const [id, { wait, id: _, ...text }] of want) {
    const at = now + wait
    if (id in there && Math.abs(there[id] - at) < 1000) continue
    // An address by the rules of Apple. On a computer at home it is none, and they will not be asked.
    const about = location.protocol === 'https:' ? location.origin : 'https://localhost'
    jobs.push(envelope(k.to, k.sender, about, text, at).then((e) => ask(id, { method: 'PUT', body: JSON.stringify({ wait: Math.max(0, at - Date.now()), ...e }) })).then(() => void (there[id] = at)))
  }
  const results = await Promise.allSettled(jobs)
  save('pushed', there)
  trouble.last = results.find((r) => r.status === 'rejected')?.reason?.message ?? ''
}
/** What went wrong the last time, for the settings to show. */
export const trouble = { last: '' }
