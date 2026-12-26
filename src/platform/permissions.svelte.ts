import { load, save } from './local'

/**
 * What the browser lets this app do, in one place. A page can ask and can stop using something, but it cannot take a
 * permission back, and once refused it cannot ask again. Each is asked for where it is used, never at the start.
 */
export type Sense = 'camera' | 'microphone' | 'location' | 'notifications' | 'storage' | 'network'
/** `insecure`: opened over http://, where browsers do not even ask. `missing`: this browser does not have it. */
export type State = 'granted' | 'denied' | 'prompt' | 'insecure' | 'missing' | 'unknown'

const QUERY: Partial<Record<Sense, string[]>> = {
  camera: ['camera'], microphone: ['microphone'], location: ['geolocation'],
  // The name changed between versions of Chrome. Safari and Firefox know neither.
  network: ['local-network', 'local-network-access'],
}
const there: Record<Sense, () => boolean> = {
  camera: () => !!navigator.mediaDevices?.getUserMedia,
  microphone: () => !!navigator.mediaDevices?.getUserMedia,
  location: () => 'geolocation' in navigator,
  notifications: () => 'Notification' in window,
  storage: () => !!navigator.storage?.persist,
  network: () => true,
}

class Permissions {
  state = $state<Partial<Record<Sense, State>>>({})
  /** Switched off in the app, on this device, whatever the browser would allow. */
  #off = $state<Sense[]>(load('off', []))
  #watched = new Set<Sense>()
  isOff(s: Sense) {
    return this.#off.includes(s)
  }
  use(s: Sense, on: boolean) {
    this.#off = on ? this.#off.filter((x) => x !== s) : [...this.#off, s]
    save('off', this.#off.length ? this.#off : undefined)
  }

  async look(s: Sense): Promise<State> {
    return (this.state[s] = await this.#read(s))
  }
  async #read(s: Sense): Promise<State> {
    if (!isSecureContext && s !== 'network') return 'insecure'
    if (!there[s]()) return 'missing'
    if (s === 'notifications') return Notification.permission === 'default' ? 'prompt' : Notification.permission
    if (s === 'storage') return (await navigator.storage.persisted()) ? 'granted' : 'prompt'
    for (const name of QUERY[s] ?? []) {
      try {
        const p = await navigator.permissions.query({ name: name as PermissionName })
        // Changed in the browser's own settings while this is open.
        if (!this.#watched.has(s)) p.addEventListener('change', () => (this.state[s] = p.state))
        this.#watched.add(s)
        return p.state
      } catch {
        // Not every browser tells. Then only trying shows it.
      }
    }
    return 'unknown'
  }

  /** Makes the browser ask, now. Says what is wrong if it does not end well. */
  async ask(s: Sense): Promise<string | undefined> {
    try {
      if (s === 'camera' || s === 'microphone') {
        const stream = await capture(s === 'camera' ? { video: true } : { audio: true })
        for (const t of stream.getTracks()) t.stop()
      } else if (s === 'location') await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 15_000 }))
      else if (s === 'notifications') await Notification.requestPermission()
      else if (s === 'storage' && !(await navigator.storage.persist())) return 'The browser did not agree. It usually does once the app is installed, or has been used for a while.'
      // Browsers that do not tell have just answered.
      if ((await this.look(s)) === 'unknown') this.state[s] = 'granted'
    } catch (e) {
      const text = why(e, s)
      if ((await this.look(s)) === 'unknown' && refused(e)) this.state[s] = 'denied'
      return text
    }
  }
}
export const permissions = new Permissions()

class Off extends Error {}
/** The camera or the microphone, unless it was switched off here. */
export async function capture(what: MediaStreamConstraints): Promise<MediaStream> {
  if (permissions.isOff(what.video ? 'camera' : 'microphone')) throw new Off()
  return navigator.mediaDevices.getUserMedia(what)
}

const refused = (e: unknown) => (e instanceof DOMException && e.name === 'NotAllowedError') || (typeof GeolocationPositionError !== 'undefined' && e instanceof GeolocationPositionError && e.code === 1)
const NAMES: Record<Sense, string> = { camera: 'camera', microphone: 'microphone', location: 'location', notifications: 'notifications', storage: 'storage', network: 'network' }

/** Why something did not work, so that the person knows where to look. */
export function why(e: unknown, s: Sense): string {
  const name = NAMES[s]
  if (e instanceof Off) return `The ${name} is switched off under More → Permissions.`
  if (!isSecureContext) return `This page was opened over http://, and there browsers keep the ${name} away without asking. Open it at an address with https:// instead.`
  if (refused(e)) return `The ${name} is not allowed. More → Permissions says how to change that here.`
  if (!there[s]()) return `This browser has no ${name} for web pages. If you are inside another app, open the page in Safari or Chrome.`
  if (e instanceof DOMException && e.name === 'NotReadableError') return `The ${name} is busy. Another app or tab may be using it.`
  if (typeof GeolocationPositionError !== 'undefined' && e instanceof GeolocationPositionError) return 'Allowed, but this device could not find out where it is.'
  return `No ${name} found.`
}
