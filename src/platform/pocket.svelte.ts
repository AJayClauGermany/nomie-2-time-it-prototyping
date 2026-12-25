import type { Life } from '../core/span'
import { bells, wav, type Sound } from './ring.svelte'

/**
 * Two ways to keep a stopwatch in reach while the app is not in front. Both borrow something made for music and film.
 *
 * Lock screen: a silent recording plays, so the phone shows its media controls. Position and length are those of the
 * stopwatch, and the phone counts on by itself. Pause pauses, next track laps. It interrupts music and costs battery.
 *
 * A countdown gets a recording that is silent for exactly as long as it still takes, with a bell at the end. It is the
 * phone that plays it, so it rings on time even when nothing of the app runs any more.
 */
interface Controls {
  title: string
  about: string
  life: () => Life
  usual?: number
  lap?: () => void
  pause: () => void
  stop: () => void
  /** Milliseconds to go, if it is a countdown. */
  left?: () => number | undefined
  sound?: Sound
}

/** The longest silence made in one piece. One second is eight kilobytes. */
const LONGEST = 60 * 60

function silence(): Blob {
  return wav(10)
}

class Pocket {
  on = $state(false)
  readonly can = typeof navigator !== 'undefined' && 'mediaSession' in navigator
  #audio: HTMLAudioElement | null = null
  #c: Controls | null = null
  /** Where in the recording the bell is, in seconds. */
  #bell: number | undefined
  /** What it is for. */
  span = $state('')
  /** The bell will be heard without anyone else ringing it. */
  get rings() {
    return this.on && this.#bell !== undefined
  }

  #load() {
    const a = this.#audio!
    const left = this.#c?.left?.()
    const seconds = left === undefined || left <= 0 ? undefined : left / 1000
    // Longer ones are silent for an hour first, and then look again.
    this.#bell = seconds !== undefined && seconds <= LONGEST && this.#c?.sound !== 'none' ? seconds : undefined
    URL.revokeObjectURL(a.src)
    a.loop = seconds === undefined
    a.src = URL.createObjectURL(seconds === undefined ? silence() : this.#bell === undefined ? wav(Math.min(seconds, LONGEST)) : wav(seconds, bells(this.#c?.sound === 'ring' ? 230 : 1), 2))
    return a.play()
  }
  /** After more time was added, a pause, or a call that stopped the sound: moves the bell to where it belongs. */
  adjust() {
    if (!this.on || !this.#audio) return
    const seconds = (this.#c?.left?.() ?? 0) / 1000
    // Too far away for a bell in this piece, or none is wanted.
    const expected = seconds <= 0 || seconds > LONGEST || this.#c?.sound === 'none' ? undefined : seconds
    const actual = this.#bell === undefined || this.#audio.currentTime > this.#bell ? undefined : this.#bell - this.#audio.currentTime
    if (this.#leaving || (this.#ringing && expected === undefined)) return
    if (expected === undefined ? actual !== undefined : actual === undefined || Math.abs(expected - actual) > 1.5) void this.#load().catch(() => {})
  }

  #then: (() => void) | undefined
  #leaving = false
  get #ringing() {
    return this.#bell !== undefined && !!this.#audio && this.#audio.currentTime >= this.#bell - 1.5 && !this.#audio.ended
  }
  /** Ends, but lets the bell finish first. */
  release(then?: () => void) {
    this.#then = then
    if (this.#ringing) this.#leaving = true
    else this.#leave()
  }
  #leave() {
    const then = this.#then
    this.#then = undefined
    this.#leaving = false
    if (then) then()
    else this.end()
  }
  quiet() {
    if (!this.on || !this.#ringing) return
    if (this.#leaving) this.#leave()
    else void this.#load().catch(() => {})
  }

  /** Must be called from a tap the first time. */
  async start(c: Controls, span = '') {
    this.#c = c
    this.#leaving = false
    this.span = span
    if (!this.#audio) {
      this.#audio = new Audio()
      // After the bell, or after an hour: silent on, for as long as the timer runs.
      this.#audio.addEventListener('ended', () => (this.#leaving ? this.#leave() : this.on && void this.#load().catch(() => {})))
    }
    // Says to iPhones that this is meant to go on when the screen is off.
    const session = (navigator as { audioSession?: { type: string } }).audioSession
    if (session) session.type = 'playback'
    await this.#load()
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
    else if (this.#audio?.paused) void this.#audio.play().catch(() => {})
    const left = this.#c.left?.()
    try {
      // The end of the bar is the end of the countdown.
      navigator.mediaSession.setPositionState({ duration: left && left > 0 ? position + left / 1000 : Math.max((this.#c.usual ?? 0) / 1000, position * 1.5, 60), position, playbackRate: 1 })
    } catch {
      // Older versions are strict about the numbers.
    }
  }
  end() {
    this.#audio?.pause()
    this.on = false
    this.span = ''
    this.#c = null
    this.#bell = undefined
    const session = (navigator as { audioSession?: { type: string } }).audioSession
    if (session) session.type = 'transient'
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
