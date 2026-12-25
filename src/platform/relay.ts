import type { Box } from '../core/letters'

/** The letter box of a self-hosted copy, or of any other place that speaks the same few requests. */
export class RelayBox implements Box {
  readonly #url: string
  constructor(base: string, room: string) {
    this.#url = `${base.replace(/\/+$/, '')}/relay/${room}`
  }
  async put(name: string, data: Uint8Array<ArrayBuffer>) {
    // `keepalive` lets the last change through when the app is put away right after it. It is limited to 64 kB.
    await this.#ask(name, { method: 'PUT', body: data, keepalive: data.length < 60_000 })
  }
  async get(name: string) {
    const r = await this.#ask(name)
    return r.status === 204 ? undefined : new Uint8Array(await r.arrayBuffer())
  }
  async drop(name: string) {
    await this.#ask(name, { method: 'DELETE' })
  }
  async #ask(name: string, init: RequestInit = {}) {
    const r = await fetch(`${this.#url}/${name}`, { ...init, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (!r.ok) throw new Error(r.status === 413 || r.status === 507 ? 'The relay is full.' : `The relay answered with ${r.status}.`)
    return r
  }
  /** Tells when something was left. Reconnects by itself. */
  watch(news: (name: string) => void, state: (open: boolean) => void): () => void {
    const s = new EventSource(this.#url)
    s.onmessage = (e) => news(e.data as string)
    s.onopen = () => state(true)
    s.onerror = () => state(false)
    return () => s.close()
  }
}

/** Whether this copy of the app was served by a relay. */
export const ownRelay = () => (document.querySelector('meta[name="relay"]') ? new URL('.', document.baseURI).href.replace(/\/$/, '') : '')

export async function isRelay(base: string): Promise<boolean> {
  try {
    const r = await fetch(`${base.replace(/\/+$/, '')}/relay`, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(6000) })
    return (await r.text()) === 'time-it'
  } catch {
    return false
  }
}
