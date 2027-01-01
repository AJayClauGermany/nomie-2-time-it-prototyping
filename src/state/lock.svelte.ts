import { isPin, makePin, waitAfter, type Pin } from '../core/pin'
import { load, save } from '../platform/local'
import { askSystem, makeKey } from '../platform/passkey'

/**
 * Keeps out whoever picks up an unlocked phone. It is a door and not a safe: what is stored is not encrypted by it, and
 * the settings say so. Each device has its own, and the real clock counts, not the one in the Lab.
 */
interface Kept {
  pin?: Pin
  /** The name of the key that the system keeps. */
  key?: string
  /** Minutes in the background after which it asks again. */
  after: number
  wrong?: number
  /** No earlier than this after too many wrong ones. */
  until?: number
}
export const AFTER: [number, string][] = [[0, 'At once'], [1, 'After a minute'], [5, 'After 5 minutes'], [60, 'After an hour']]

class Lock {
  #kept = $state.raw<Kept | null>(load('lock', null))
  locked = $state(false)
  #left = 0
  constructor() {
    this.locked = this.on
    if (typeof document === 'undefined') return
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.#left = Date.now()
      else if (this.on && this.#left && Date.now() - this.#left >= this.after * 60_000) this.locked = true
    })
    // Set or taken away in another tab.
    addEventListener('storage', (e) => e.key === 'time-it:lock' && (this.#kept = load('lock', null)))
  }
  get on() {
    return !!this.#kept?.pin
  }
  get system() {
    return !!this.#kept?.key
  }
  get after() {
    return this.#kept?.after ?? 0
  }
  get wait() {
    return Math.max(0, (this.#kept?.until ?? 0) - Date.now())
  }
  #keep(k: Kept | null) {
    this.#kept = k
    save('lock', k ?? undefined)
  }
  async set(pin: string) {
    this.#keep({ after: 1, ...this.#kept, pin: await makePin(pin), wrong: 0, until: undefined })
  }
  /** Besides the PIN and never instead, since a passkey can get lost with an update. */
  async addSystem(): Promise<boolean> {
    const key = await makeKey()
    if (key && this.#kept) this.#keep({ ...this.#kept, key })
    return !!key
  }
  dropSystem() {
    if (this.#kept) this.#keep({ ...this.#kept, key: undefined })
  }
  setAfter(after: number) {
    if (this.#kept) this.#keep({ ...this.#kept, after })
  }
  async check(pin: string): Promise<boolean> {
    const k = load<Kept | null>('lock', null)
    if (!k?.pin || (k.until ?? 0) > Date.now()) return false
    const ok = await isPin(pin, k.pin)
    const wrong = ok ? 0 : (k.wrong ?? 0) + 1
    this.#keep({ ...k, wrong, until: ok || !waitAfter(wrong) ? undefined : Date.now() + waitAfter(wrong) })
    return ok
  }
  async open(pin: string): Promise<boolean> {
    const ok = await this.check(pin)
    if (ok) this.locked = false
    return ok
  }
  async openSystem(): Promise<boolean> {
    const ok = !!this.#kept?.key && (await askSystem(this.#kept.key))
    if (ok) this.locked = false
    return ok
  }
  now() {
    if (this.on) this.locked = true
  }
  off() {
    this.#keep(null)
    this.locked = false
  }
}
export const lock = new Lock()
