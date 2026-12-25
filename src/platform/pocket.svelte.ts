import type { Life } from '../core/span'

/**
 * Two ways to keep a stopwatch in reach while the app is not in front. Both borrow something made for music and film.
 *
 * Lock screen: a silent recording plays, so the phone shows its media controls. Position and length are those of the
 * stopwatch, and the phone counts on by itself. Pause pauses, next track laps. It interrupts music and costs battery.
 */
interface Controls {
  title: string
  about: string
  life: () => Life
  usual?: number
  lap?: () => void
  pause: () => void
  stop: () => void
}

function silence(): Blob {
  // Ten seconds of 8-bit silence at 8 kHz, as a WAV file.
  const n = 80_000
  const b = new Uint8Array(44 + n).fill(128, 44)
  const v = new DataView(b.buffer)
  const s = (at: number, t: string) => [...t].forEach((c, i) => (b[at + i] = c.charCodeAt(0)))
  s(0, 'RIFF')
  v.setUint32(4, 36 + n, true)
  s(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, 8000, true)
  v.setUint32(28, 8000, true)
  v.setUint16(32, 1, true)
  v.setUint16(34, 8, true)
  s(36, 'data')
  v.setUint32(40, n, true)
  return new Blob([b], { type: 'audio/wav' })
}

class Pocket {
  on = $state(false)
  readonly can = typeof navigator !== 'undefined' && 'mediaSession' in navigator
  #audio: HTMLAudioElement | null = null
  #c: Controls | null = null

  /** Must be called from a tap. */
  async start(c: Controls) {
    this.#c = c
    this.#audio ??= Object.assign(new Audio(URL.createObjectURL(silence())), { loop: true })
    await this.#audio.play()
    this.on = true
    const ms = navigator.mediaSession
    ms.metadata = new MediaMetadata({ title: c.title, artist: c.about, artwork: [{ src: new URL('icon-512.png', document.baseURI).href, sizes: '512x512', type: 'image/png' }] })
    const set = (a: MediaSessionAction, f: (() => void) | null) => {
      try {
        ms.setActionHandler(a, f)
      } catch {
        // Not every browser knows every action.
      }
    }
    const pause = () => {
      c.pause()
      this.show()
    }
    set('pause', pause)
    set('play', pause)
    set('nexttrack', c.lap ?? null)
    set('previoustrack', null)
    set('stop', c.stop)
    this.show()
  }
  show() {
    if (!this.#c || !this.on) return
    const l = this.#c.life()
    const position = l.active / 1000
    navigator.mediaSession.playbackState = l.isPaused ? 'paused' : 'playing'
    if (l.isPaused) this.#audio?.pause()
    else void this.#audio?.play().catch(() => {})
    try {
      navigator.mediaSession.setPositionState({ duration: Math.max((this.#c.usual ?? 0) / 1000, position * 1.5, 60), position, playbackRate: 1 })
    } catch {
      // Older versions are strict about the numbers.
    }
  }
  end() {
    this.#audio?.pause()
    this.on = false
    this.#c = null
    if (!this.can) return
    navigator.mediaSession.metadata = null
    navigator.mediaSession.playbackState = 'none'
  }
}
export const pocket = new Pocket()

export const canFloat = () => 'documentPictureInPicture' in globalThis || (typeof document !== 'undefined' && !!document.pictureInPictureEnabled && 'captureStream' in HTMLCanvasElement.prototype)

/** A small window above all others: real buttons in Chromium, a drawn picture of the time in Safari. */
export async function float(o: { title: string; colour: string; text: () => string; buttons: { name: string; run: () => void }[] }): Promise<() => void> {
  const dpip = (globalThis as { documentPictureInPicture?: { requestWindow(o: object): Promise<Window> } }).documentPictureInPicture
  if (dpip) {
    const w = await dpip.requestWindow({ width: 260, height: 132 })
    const d = w.document
    const sheet = new (w as unknown as { CSSStyleSheet: typeof CSSStyleSheet }).CSSStyleSheet()
    sheet.replaceSync('body{margin:0;font:600 15px system-ui;color:#f1f1ef;background:#1b1b1e;display:grid;align-content:center;justify-items:center;gap:8px;height:100vh}b{font-size:38px;line-height:1;font-variant-numeric:tabular-nums}div{display:flex;gap:6px}button{font:inherit;border:0;border-radius:9px;padding:9px 16px;background:#f1f1ef;color:#111}')
    d.adoptedStyleSheets = [sheet]
    const name = d.createElement('span')
    name.textContent = o.title
    const b = d.createElement('b')
    const row = d.createElement('div')
    for (const x of o.buttons) {
      const el = d.createElement('button')
      el.textContent = x.name
      el.onclick = x.run
      row.append(el)
    }
    d.body.append(name, b, row)
    const tick = setInterval(() => (b.textContent = o.text()), 250)
    w.addEventListener('pagehide', () => clearInterval(tick))
    return () => w.close()
  }
  const canvas = Object.assign(document.createElement('canvas'), { width: 520, height: 220 })
  const g = canvas.getContext('2d')!
  const draw = () => {
    g.fillStyle = '#1b1b1e'
    g.fillRect(0, 0, 520, 220)
    g.fillStyle = o.colour
    g.fillRect(0, 0, 12, 220)
    g.fillStyle = '#f1f1ef'
    g.textAlign = 'center'
    g.font = '600 34px system-ui'
    g.fillText(o.title, 266, 62)
    g.font = '700 104px system-ui'
    g.fillText(o.text(), 266, 172)
  }
  draw()
  const tick = setInterval(draw, 500)
  const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, srcObject: canvas.captureStream(4) })
  const end = () => {
    clearInterval(tick)
    if (document.pictureInPictureElement === video) void document.exitPictureInPicture()
    for (const t of (video.srcObject as MediaStream).getTracks()) t.stop()
  }
  await video.play()
  await video.requestPictureInPicture()
  video.addEventListener('leavepictureinpicture', end, { once: true })
  return end
}
