// From svelte-time-tracker-ui-options, src/lib/core/feedback.svelte.ts. Sound is off unless asked for.
/**
 * Sound and vibration for controls.
 *
 * A click carries meaning: higher when the value goes up, lower when it goes down, fuller when it crosses
 * an hour, and a dull thud when it can go no further. Vibration follows the same weights where the browser
 * has it (Android; iOS Safari has no Vibration API).
 */
export const feedback = $state({ sound: false, haptics: true, volume: 0.5 })

export type Cue = 'up' | 'down' | 'major' | 'limit' | 'press' | 'done'

let ctx: AudioContext | undefined
let noise: AudioBuffer | undefined
let last = 0

function audio() {
  if (typeof AudioContext === 'undefined') return
  // Browsers start audio only from a user gesture; before that there is nothing to play into.
  if (!ctx) {
    if (!(navigator.userActivation?.hasBeenActive ?? true)) return
    ctx = new AudioContext()
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.04, ctx.sampleRate)
    const d = noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

function click(freq: number, gain: number, q = 2) {
  const a = audio()
  if (!a || !noise) return
  const src = a.createBufferSource()
  const filter = a.createBiquadFilter()
  const g = a.createGain()
  src.buffer = noise
  filter.type = 'bandpass'
  filter.frequency.value = freq
  filter.Q.value = q
  g.gain.value = gain * feedback.volume
  src.connect(filter).connect(g).connect(a.destination)
  src.start()
}

function tone(freq: number, at: number, length: number, gain: number) {
  const a = audio()
  if (!a) return
  const o = a.createOscillator()
  const g = a.createGain()
  const t = a.currentTime + at
  o.type = 'triangle'
  o.frequency.value = freq
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(gain * feedback.volume, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t + length)
  o.connect(g).connect(a.destination)
  o.start(t)
  o.stop(t + length)
}

export function cue(kind: Cue) {
  const t = performance.now()
  const small = kind === 'up' || kind === 'down'
  // Fast spins thin out instead of turning into a buzz.
  if (small && t - last < 24) return
  last = t
  if (feedback.sound) {
    if (kind === 'up') click(3400, 0.9)
    else if (kind === 'down') click(2100, 1)
    else if (kind === 'press') click(1500, 1.4)
    else if (kind === 'limit') click(260, 5, 1)
    else if (kind === 'major') {
      click(1300, 2.2)
      tone(520, 0, 0.09, 0.16)
    } else [660, 880, 1320].forEach((f, i) => tone(f, i * 0.14, 0.5, 0.4))
  }
  if (feedback.haptics && navigator.userActivation?.hasBeenActive) {
    navigator.vibrate?.(kind === 'done' ? [60, 60, 60, 60, 160] : kind === 'major' ? 18 : kind === 'limit' ? 30 : 7)
  }
}

/** The right click for a change in value. `per` is the size of an hour in the value's unit. */
export function cueChange(prev: number, next: number, per = 60) {
  if (prev === next) return
  if (Math.floor(prev / per) !== Math.floor(next / per)) cue('major')
  else cue(next > prev ? 'up' : 'down')
}
