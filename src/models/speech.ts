import type { InferenceSession, Tensor, TypedTensor } from 'onnxruntime-common'
import type { Runtime } from './things'

export interface Voice {
  layers: number
  heads: number
  size: number
  pieces: string[]
}
export const RATE = 16_000
/** It was trained on short pieces, and what it remembers of long ones gets worse. */
const LONGEST = 24 * RATE

/**
 * Leaves out long pauses. People stop to think, and forget to stop the recording; a few seconds of silence are enough for
 * the model to write nothing at all, and it takes time to listen to them.
 */
export function withoutPauses(sound: Float32Array): Float32Array {
  const step = RATE / 20
  const loud = Array.from({ length: Math.ceil(sound.length / step) }, (_, i) => {
    const part = sound.subarray(i * step, (i + 1) * step)
    return Math.sqrt(part.reduce((s, x) => s + x * x, 0) / part.length)
  })
  const sorted = loud.toSorted((a, b) => a - b)
  const at = (share: number) => sorted[Math.floor(share * (sorted.length - 1))] ?? 0
  // Compared with the noise around and the voice, since every microphone is differently loud.
  const speech = Math.max(0.001, Math.min(at(0.1) * 2.5, at(0.95) * 0.15))
  // A quarter of a second around each sound stays, for soft beginnings and ends of words.
  const keep = loud.map((_, i) => loud.slice(Math.max(0, i - 5), i + 6).some((x) => x > speech))
  const out = new Float32Array(sound.length)
  let n = 0
  keep.forEach((k, i) => {
    if (!k) return
    const part = sound.subarray(i * step, (i + 1) * step)
    out.set(part, n)
    n += part.length
  })
  return out.subarray(0, n)
}

/** Cuts in the quietest moment near the end of each stretch, so that no word is cut in half. */
export function stretches(sound: Float32Array, longest = LONGEST): Float32Array[] {
  const out: Float32Array[] = []
  let from = 0
  const step = RATE / 20
  while (sound.length - from > longest) {
    let cut = from + longest
    let least = Infinity
    for (let at = from + longest * 0.6; at + step * 4 <= from + longest; at += step) {
      let sum = 0
      for (let k = at; k < at + step * 4; k++) sum += sound[k] ** 2
      if (sum < least) (least = sum), (cut = at + step * 2)
    }
    out.push(sound.subarray(from, cut))
    from = cut
  }
  out.push(sound.subarray(from))
  return out.filter((s) => s.length > RATE / 4)
}

/** Turns speech into text with Moonshine, which takes the sound as it is and needs only as long as it was spoken. */
export class Speech {
  constructor(readonly ort: Runtime, readonly encoder: InferenceSession, readonly decoder: InferenceSession, readonly voice: Voice) {}

  /** English, 16,000 samples a second. */
  async hear(sound: Float32Array, progress?: (share: number) => void): Promise<string> {
    const parts = stretches(withoutPauses(sound))
    const out: string[] = []
    for (const [i, p] of parts.entries()) {
      progress?.(i / parts.length)
      // Silence makes it dream.
      if (Math.sqrt(p.reduce((s, x) => s + x * x, 0) / p.length) < 0.002) continue
      let text = await this.#one(p)
      // Now and then it gives up on a long piece, and manages the same in two.
      if (!text && p.length > RATE * 3) for (const half of stretches(p, p.length * 0.7)) text = `${text} ${await this.#one(half)}`.trim()
      out.push(text)
    }
    return out.filter(Boolean).join(' ')
  }

  async #one(sound: Float32Array): Promise<string> {
    const { Tensor } = this.ort
    const { layers, heads, size } = this.voice
    const states = (await this.encoder.run({ input_values: new Tensor('float32', sound, [1, sound.length]) }))[this.encoder.outputNames[0]]
    const past: Record<string, Tensor> = {}
    for (let l = 0; l < layers; l++) for (const k of ['decoder', 'encoder']) for (const q of ['key', 'value']) past[`past_key_values.${l}.${k}.${q}`] = new Tensor('float32', new Float32Array(0), [1, heads, 0, size])
    const ids = [1]
    const most = Math.ceil((sound.length / RATE) * 6.5) + 8
    for (let n = 0; n < most; n++) {
      const r = await this.decoder.run({ input_ids: new Tensor('int64', BigInt64Array.of(BigInt(ids.at(-1)!)), [1, 1]), encoder_hidden_states: states, use_cache_branch: new Tensor('bool', Uint8Array.of(n ? 1 : 0), [1]), ...past })
      // What it knows about the sound does not change after the first word.
      for (const k in past) if (!n || k.includes('.decoder.')) past[k] = r[k.replace('past_key_values', 'present')]
      const { data, dims } = r.logits as TypedTensor<'float32'>
      const last = data.subarray(data.length - dims[2])
      let best = 0
      for (let i = 1; i < last.length; i++) if (last[i] > last[best]) best = i
      if (best === 2) break
      ids.push(best)
      if (loops(ids)) break
    }
    return this.#text(ids.slice(1))
  }
  #text(ids: number[]): string {
    const bytes: number[] = []
    const utf8 = new TextEncoder()
    for (const id of ids) {
      const p = this.voice.pieces[id] ?? ''
      const byte = /^<0x([0-9A-F]{2})>$/.exec(p)
      if (byte) bytes.push(parseInt(byte[1], 16))
      else if (!p.startsWith('<')) bytes.push(...utf8.encode(p.replaceAll('▁', ' ')))
    }
    return new TextDecoder().decode(Uint8Array.from(bytes)).trim()
  }
}
/** The same few words four times in a row: it got stuck. */
function loops(ids: number[]): boolean {
  for (let n = 1; n <= 8; n++) {
    const last = ids.slice(-n * 4)
    if (last.length === n * 4 && last.every((x, i) => x === last[i % n]) && n > 1) return true
  }
  return false
}
