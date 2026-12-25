import { scriptUrl } from './trusted'

/** Keeps the app available without a connection, and offers new versions instead of forcing them. */
class Offline {
  /** A new version is ready. */
  fresh = $state(false)
  #waiting: ServiceWorker | null = null

  async start() {
    if (import.meta.env.DEV || !('serviceWorker' in navigator)) return
    try {
      const r = await navigator.serviceWorker.register(scriptUrl('./sw.js'), { scope: './', updateViaCache: 'none' })
      const look = () => {
        // Without a controller this is the first visit, not an update.
        if (r.waiting && navigator.serviceWorker.controller) {
          this.#waiting = r.waiting
          this.fresh = true
        }
      }
      look()
      r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', look))
      // An app on the Home Screen may stay open for weeks.
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void r.update().catch(() => {}))
    } catch {
      // Private windows refuse. The app works, only not offline.
    }
  }
  update() {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
    this.#waiting?.postMessage('now')
  }
}
export const offline = new Offline()
