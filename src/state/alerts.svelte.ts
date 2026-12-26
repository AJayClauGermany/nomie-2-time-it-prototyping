import { untrack } from 'svelte'
import { upcoming, type Alert, type Wanted } from '../core/alerts'
import { clock as clockText, minuteOf } from '../core/time'
import { load, save } from '../platform/local'
import { pocket } from '../platform/pocket.svelte'
import { ring, type Sound } from '../platform/ring.svelte'
import { trying } from '../platform/space'
import { scriptUrl } from '../platform/trusted'
import { canPush, leave, pushRelay, subscribe, unsubscribe, type Due } from '../platform/wake'
import { lifeOf, mark, stop, togglePause } from './actions'
import { clock } from './clock.svelte'
import { store } from './store.svelte'

/** Chosen for each device: the phone may ring while the laptop stays quiet. */
export interface Prefs extends Wanted {
  sound: Sound
  /** Shows a notification when the app is not in front. */
  show: boolean
  /** Holds the lock screen for every countdown, so that it rings there. */
  lock: boolean
}
const defaults: Prefs = { aim: true, long: false, nudge: false, sound: 'chime', show: false, lock: false }

/** Browsers slow down the timers of pages in the background, but not those of workers. */
const sleeper = (() => {
  let w: Worker | undefined
  const waiting = new Map<number, () => void>()
  let n = 0
  return (ms: number, then: () => void) => {
    const id = ++n
    waiting.set(id, then)
    try {
      if (!w) {
        w = new Worker(scriptUrl(URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(e.data[0]),e.data[1])'], { type: 'text/javascript' }))))
        w.onmessage = (e: MessageEvent<number>) => {
          waiting.get(e.data)?.()
          waiting.delete(e.data)
        }
      }
      w.postMessage([id, ms])
    } catch {
      setTimeout(() => (waiting.get(id)?.(), waiting.delete(id)), ms)
    }
    return () => void waiting.delete(id)
  }
})()

class Alerts {
  prefs = $state.raw<Prefs>({ ...defaults, ...load<Partial<Prefs>>('alerts', {}) })
  /** Waits on screen until it is seen. */
  open = $state.raw<Alert | null>(null)
  relay = $state(pushRelay())
  #beat = $state(0)
  list: Alert[] = $derived.by(() => {
    void this.#beat
    return upcoming(store.ix, store.all('nudge'), this.prefs, untrack(() => clock.now()), (ms) => clockText(minuteOf(ms), store.settings.hour12))
  })
  #next: Alert | undefined
  #cancel: (() => void) | undefined
  #sent = ''

  set(f: Partial<Prefs>) {
    this.prefs = { ...this.prefs, ...f }
    save('alerts', this.prefs)
  }
  get allowed() {
    return typeof Notification === 'undefined' ? 'none' : Notification.permission
  }

  /** Called from an effect, so it runs whenever anything changes that could change what is next. */
  watch() {
    const next = this.list.at(0)
    untrack(() => {
      // Whatever just stopped at zero is no longer on the list, and has to be told all the same.
      if (this.#next && this.#next.id !== next?.id && this.#next.at <= clock.now() + 50) this.#due(this.#next)
      if (this.#next && this.#next.id === next?.id && this.#next.at === next.at) return
      this.#cancel?.()
      this.#next = next
      if (!next) return
      const wait = (next.at - clock.now()) / clock.rate
      // Timers cannot wait longer than 24 days, and nobody keeps an app open for that long.
      if (wait < 2 ** 31) this.#cancel = sleeper(Math.max(0, wait) + 5, () => this.#due(next))
    })
  }
  #due(a: Alert) {
    this.#cancel?.()
    this.#next = undefined
    this.#beat++
    // The phone was asleep. What there is to say about it is on Now.
    if (clock.now() - a.at > 60_000 * clock.rate) return
    const tell = () => void this.#once(a.id, () => this.tell(a))
    // With several tabs, the one in front goes first.
    if (document.visibilityState === 'visible') tell()
    else setTimeout(tell, 250)
  }
  async #once(id: string, work: () => void) {
    const go = () => {
      const told = load<[string, number][]>('told', []).filter(([, at]) => Date.now() - at < 86_400_000)
      if (told.some(([x]) => x === id)) return
      save('told', [...told, [id, Date.now()]])
      work()
    }
    if (navigator.locks) await navigator.locks.request('time-it:told', go)
    else go()
  }

  tell(a: Alert) {
    clock.touch()
    this.open = a
    if (!pocket.rings) ring.play(a.wake ? 'ring' : this.prefs.sound)
    navigator.vibrate?.([200, 100, 200, 100, 400])
    if (this.prefs.show && this.allowed === 'granted' && !(document.visibilityState === 'visible' && document.hasFocus())) void this.#show(a)
  }
  async #show(a: Alert) {
    const { title, body, tag, navigate, actions } = this.#text(a)
    const more = { body, tag, icon: './icon-192.png', data: { navigate, links: Object.fromEntries(actions.map((x) => [x.action, x.navigate])) } }
    const worker = await navigator.serviceWorker?.getRegistration()
    if (worker?.active) await worker.showNotification(title, { ...more, badge: './icon-192.png', actions: actions.map(({ action, title }) => ({ action, title })) } as NotificationOptions)
    else new Notification(title, more).onclick = () => window.focus()
  }
  seen() {
    ring.hush()
    pocket.quiet()
    this.open = null
  }

  /** Only a tap can allow a sound that comes later. */
  arm(always = false) {
    if ((always || this.prefs.sound !== 'none') && !pocket.on) ring.arm()
  }

  /** The buttons are links, so that they work whoever shows them, and whether or not the app is open. */
  #text(a: Alert) {
    const to = (hash: string) => new URL(`./#/${hash}`, document.baseURI).href
    return {
      title: a.title, body: a.body, tag: a.id, navigate: to('now'),
      actions: a.span && a.runs ? [{ action: 'end', title: 'Stop', navigate: to(`do/end/${a.span}`) }, ...(a.kind === 'aim' ? [{ action: 'more', title: '5 more min', navigate: to(`do/more/${a.span}`) }] : [])] : [],
    }
  }

  // Left with the relay, for when the app is closed.
  get canPush() {
    return canPush()
  }
  async connect(relay: string) {
    if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are not allowed in this browser.')
    await subscribe(relay)
    this.relay = relay
    this.#sent = ''
  }
  async disconnect() {
    await leave([])
    await unsubscribe()
    this.relay = ''
  }
  /** Once a second. Costs nothing unless something changed. */
  post(leaving = false) {
    // What was left with the relay before a trial stays there.
    if (!this.relay || trying) return
    const now = clock.now()
    // While the app is in front it rings by itself, so the last seconds before belong to it.
    const near = !leaving && document.visibilityState === 'visible' ? 8000 : 0
    const due: Due[] = [...(this.#trial ? [this.#trial] : []), ...this.list].filter((a) => a.at - now > near).slice(0, 12).map((a) => ({ id: a.id, wait: (a.at - now) / clock.rate, ...this.#text(a) }))
    const same = due.map((d) => `${d.id} ${Math.round((now + d.wait) / 2000)}`).join()
    if (same === this.#sent) return
    this.#sent = same
    void leave(due)
  }
  #trial: Alert | undefined

  /** For trying it out: something is up in a few seconds. */
  test(seconds: number) {
    const a: Alert = { id: `test.${Date.now()}`, kind: 'aim', at: clock.now() + seconds * 1000, title: '⏳ This is what it looks like', body: `Asked for ${seconds} seconds ago.` }
    this.arm()
    this.#trial = a
    this.post()
    sleeper(seconds * 1000, () => document.visibilityState === 'visible' || !this.relay ? this.tell(a) : undefined)
  }
}
export const alerts = new Alerts()

/** Puts a running timer on the lock screen. Has to be called from a tap the first time. */
export async function hold(id: string) {
  const s = store.get('span', id)
  if (!s) return
  const t = store.tracker(s.tag)
  await pocket.start({
    title: `${t.emoji} ${t.label}`, about: t.ask?.lap ? 'Next track: lap' : 'Time It', usual: store.ix.usual(t.tag), sound: alerts.prefs.aim ? alerts.prefs.sound : 'none',
    life: () => lifeOf(id),
    left: () => {
      const now = store.get('span', id)
      return now?.aim === undefined ? undefined : now.aim - lifeOf(id).active
    },
    ...(t.ask?.lap ? { lap: () => void mark(id, 'lap') } : {}), pause: () => togglePause(id), stop: () => (stop(id), pocket.end()),
  }, id)
}

/** Lets go of the lock screen when that timer has ended, or passes it on to what the timer started. */
export function followHeld() {
  if (!pocket.on || !pocket.span) return
  const s = store.get('span', pocket.span)
  if (s && s.end === undefined) return pocket.adjust()
  const next = s && store.running.find((x) => x.start === s.end && x.aim)
  pocket.release(next && (() => void hold(next.id).catch(() => {})))
}
