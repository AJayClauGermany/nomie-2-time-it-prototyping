/** Small things a device can do. Each fails quietly: the app works the same without them. */
class Wake {
  on = $state(false)
  readonly can = typeof navigator !== 'undefined' && 'wakeLock' in navigator
  #lock: WakeLockSentinel | null = null
  #want = false
  constructor() {
    if (typeof document === 'undefined') return
    // Browsers let go whenever the page is hidden.
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && this.#want && void this.#ask())
  }
  async keep(on: boolean) {
    this.#want = on
    if (on) await this.#ask()
    else {
      await this.#lock?.release().catch(() => {})
      this.#lock = null
      this.on = false
    }
  }
  async #ask() {
    try {
      this.#lock = await navigator.wakeLock.request('screen')
      this.on = true
      this.#lock.addEventListener('release', () => (this.on = false))
    } catch {
      this.on = false
    }
  }
}
export const wake = new Wake()

/** Number on the app's icon. iPhones show it only once notifications are allowed. */
export function badge(n: number) {
  const nav = navigator as { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
  void (n ? nav.setAppBadge?.(n) : nav.clearAppBadge?.())?.catch(() => {})
}

/** `plain` is the same under a name that Chrome is willing to share. It only knows some kinds of files. */
export async function shareFile(file: File, plain = file): Promise<'shared' | 'saved' | 'stopped'> {
  const willing = [file, plain].find((f) => navigator.canShare?.({ files: [f] }))
  if (willing) {
    try {
      await navigator.share({ files: [willing] })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'stopped'
    }
  }
  download(file)
  return 'saved'
}
export function download(file: File) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
