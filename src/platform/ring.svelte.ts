/** Bells, made from numbers. A file would be one more thing to load, and could not have an hour of silence before it. */
export type Sound = 'none' | 'chime' | 'ring'
const RATE = 8000

/** Three strokes, about two and a half seconds, `times` over. Values from -1 to 1. */
export function bells(times = 1, rate = RATE): Float32Array {
  const one = Math.round(rate * 2.6)
  const out = new Float32Array(one * times)
  for (const [i, f] of [659, 784, 988].entries()) {
    const from = Math.round(i * 0.24 * rate)
    for (let k = from; k < one; k++) {
      const t = (k - from) / rate
      // The higher parts of a bell fade first.
      const v = Math.sin(2 * Math.PI * f * t) * Math.exp(-2.6 * t) + 0.35 * Math.sin(2 * Math.PI * f * 2.76 * t) * Math.exp(-7 * t)
      out[k] += v * 0.42 * Math.min(1, t * 400)
    }
  }
  for (let i = 1; i < times; i++) out.copyWithin(i * one, 0, one)
  return out
}

/** A recording of silence, then `sound`, then silence again. 8 bit and 8 kHz, so that an hour stays below 30 MB. */
export function wav(silent: number, sound: Float32Array = new Float32Array(), after = 0): Blob {
  const lead = Math.round(silent * RATE)
  const tail = Math.round(after * RATE)
  const n = lead + sound.length + tail
  const head = new Uint8Array(44)
  const v = new DataView(head.buffer)
  const s = (at: number, t: string) => [...t].forEach((c, i) => (head[at + i] = c.charCodeAt(0)))
  s(0, 'RIFF')
  v.setUint32(4, 36 + n + (n % 2), true)
  s(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, RATE, true)
  v.setUint32(28, RATE, true)
  v.setUint16(32, 1, true)
  v.setUint16(34, 8, true)
  s(36, 'data')
  v.setUint32(40, n, true)
  // The same ten quiet seconds again and again.
  const quiet = new Uint8Array(RATE * 10).fill(128)
  const nothing = (count: number) => [...Array<BlobPart>(Math.floor(count / quiet.length)).fill(quiet), quiet.subarray(0, count % quiet.length)]
  return new Blob([head, ...nothing(lead), Uint8Array.from(sound, (x) => Math.max(0, Math.min(255, Math.round(128 + x * 127)))), ...nothing(tail), new Uint8Array(n % 2)], { type: 'audio/wav' })
}

/**
 * Rings while the app is in front. One element for everything: iPhones only let one speak that has spoken in a tap
 * before, and a recording is heard even when Web Audio has gone quiet after a while in the background.
 */
class Ring {
  ringing = $state(false)
  #el: HTMLAudioElement | null = null
  #ready = false
  #urls = new Map<Sound, string>()

  /** Called in the tap that starts a countdown, so that it may ring later. */
  arm() {
    if (this.#ready || typeof Audio === 'undefined') return
    const session = (navigator as { audioSession?: { type: string } }).audioSession
    // Plays over someone's music instead of stopping it.
    if (session) session.type = 'transient'
    this.#el ??= new Audio()
    this.#el.src = URL.createObjectURL(wav(0.05))
    void this.#el.play().then(() => (this.#ready = true)).catch(() => {})
  }
  play(sound: Sound) {
    if (sound === 'none') return
    let url = this.#urls.get(sound)
    if (!url) this.#urls.set(sound, (url = URL.createObjectURL(wav(0, bells(sound === 'ring' ? 24 : 1)))))
    this.#el ??= new Audio()
    this.#el.src = url
    // Goes on until it is touched, but not for hours in an empty room.
    let again = sound === 'ring' ? 10 : 0
    this.#el.onended = () => {
      if (again-- > 0) void this.#el?.play().catch(() => (this.ringing = false))
      else this.ringing = false
    }
    this.ringing = true
    void this.#el.play().catch(() => (this.ringing = false))
  }
  hush() {
    if (!this.ringing) return
    this.#el?.pause()
    this.ringing = false
  }
}
export const ring = new Ring()
