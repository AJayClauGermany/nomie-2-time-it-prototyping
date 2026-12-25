import { load, save } from '../platform/local'

/**
 * Where the app gets the time from. Normally the device. The time machine in the Lab can move it or make it run
 * faster, so that a night takes ten seconds and next week is one tap away.
 */
interface Shift {
  /** Real time and app time at the moment it was last changed. */
  real: number
  app: number
  rate: number
}

class Clock {
  #shift = $state.raw<Shift | null>(load('clock', null))
  /** Changes every second, for things that count. */
  second = $state(0)
  /** Changes every minute, for things that are worked out from everything. */
  minute = $state(0)

  constructor() {
    this.#beat()
    // Lined up with the second, so that several stopwatches change together.
    const next = () => {
      this.#beat()
      setTimeout(next, this.shifted && this.rate > 1 ? 100 : 1000 - (Date.now() % 1000))
    }
    if (typeof window !== 'undefined') {
      next()
      document.addEventListener('visibilitychange', () => this.#beat())
    }
  }
  /** Shows something that was just recorded without waiting for the next second. */
  touch() {
    this.#beat()
  }
  #beat() {
    const now = this.now()
    this.second = now
    if (Math.floor(now / 60_000) !== Math.floor(this.minute / 60_000)) this.minute = now
  }

  now(): number {
    const s = this.#shift
    return s ? Math.round(s.app + (Date.now() - s.real) * s.rate) : Date.now()
  }
  get shifted() {
    return this.#shift !== null
  }
  get rate() {
    return this.#shift?.rate ?? 1
  }
  set(app: number, rate = this.rate) {
    this.#shift = { real: Date.now(), app, rate }
    save('clock', this.#shift)
    this.#beat()
    this.minute = this.now()
  }
  back() {
    this.#shift = null
    save('clock', undefined)
    this.#beat()
    this.minute = this.now()
  }
}

export const clock = new Clock()
