import type { InferenceSession, Tensor, TypedTensor } from 'onnxruntime-common'

/** What a session is made from. Handed in, so that the same code runs in a worker and in the tests. */
export interface Runtime {
  Tensor: typeof Tensor
}
export interface Pieces {
  pieces: string[]
  scores: number[]
  special: string[]
}
export interface Thing {
  /** Which of the labels. */
  label: number
  from: number
  to: number
  sure: number
}

/** Finds the words that belong to a label it has never seen, with GLiNER: a small model made for exactly this. */
export class Things {
  #ids: Map<string, number>
  #scores: number[]
  #special: Map<string, number>
  #longest: number
  constructor(readonly ort: Runtime, readonly encoder: InferenceSession, readonly boundary: InferenceSession, list: Pieces) {
    this.#ids = new Map(list.pieces.map((p, i) => [p, i]))
    this.#scores = list.scores
    this.#special = new Map(list.special.map((p, i) => [p, list.pieces.length + i]))
    this.#longest = Math.max(...list.pieces.map((p) => p.length))
  }
  /** The likeliest way to cut a word into known pieces. */
  #cut(word: string): number[] {
    const special = this.#special.get(word)
    if (special !== undefined) return [special]
    const s = `▁${word}`
    const best = [0, ...Array<number>(s.length).fill(-1e9)]
    const back = Array<number>(s.length + 1).fill(0)
    const id = Array<number>(s.length + 1).fill(3)
    for (let i = 0; i < s.length; i++)
      for (let j = i + 1; j <= Math.min(s.length, i + this.#longest); j++) {
        const k = this.#ids.get(s.slice(i, j))
        const v = best[i] + (k !== undefined ? this.#scores[k] : j === i + 1 ? -30 : -1e9)
        if (v > best[j]) [best[j], back[j], id[j]] = [v, i, k ?? 3]
      }
    const out: number[] = []
    for (let j = s.length; j; j = back[j]) out.unshift(id[j])
    return out
  }

  async find(text: string, labels: string[], least = 0.2): Promise<Thing[]> {
    if (!labels.length) return []
    const { Tensor } = this.ort
    const ids: number[] = []
    const asked: number[] = []
    const put = (...words: string[]) => { for (const w of words) ids.push(...this.#cut(w)) }
    put('(', '[P]', 'entities', '(')
    for (const l of labels) {
      asked.push(ids.length)
      put('[E]', ...l.toLowerCase().split(/\s+/))
    }
    put(')', ')', '[SEP_TEXT]')
    const words = Array.from(text.matchAll(/[\p{L}\p{N}_]+(?:[-_][\p{L}\p{N}_]+)*|\S/gu), (m) => ({ w: m[0].toLowerCase(), from: m.index, to: m.index + m[0].length }))
    // It was only ever shown whole sentences.
    if (!text.trimEnd().endsWith('.')) words.push({ w: '.', from: text.length, to: text.length })
    if (words.length < 2) return []
    const first = words.map(({ w }) => {
      const at = ids.length
      put(w)
      return at
    })
    const shape = [1, ids.length]
    const out = await this.encoder.run({ input_ids: new Tensor('int64', BigInt64Array.from(ids, BigInt), shape), attention_mask: new Tensor('int64', new BigInt64Array(ids.length).fill(1n), shape) })
    const states = out[this.encoder.outputNames[0]] as TypedTensor<'float32'>
    const size = states.dims[2]
    const pick = (at: number[]) => {
      const v = new Float32Array(at.length * size)
      at.forEach((x, i) => v.set(states.data.subarray(x * size, (x + 1) * size), i * size))
      return new Tensor('float32', v, [1, at.length, size])
    }
    const all = (n: number) => new Tensor('bool', new Uint8Array(n).fill(1), [1, n])
    const r = await this.boundary.run({ token_states: pick(first), text_mask: all(first.length), query_states: pick(asked), query_mask: all(asked.length) })
    const pairs = r.pair_logits as TypedTensor<'float32'>
    const none = r.null_logits.data as Float32Array
    const where = r.candidate_indices
    const valid = r.candidate_valid
    const many = pairs.dims[2]
    const chance = (x: number) => 1 / (1 + Math.exp(-x))
    const found: Thing[] = []
    for (let l = 0; l < labels.length; l++) {
      if (chance(none[l]) > 0.5) continue
      const mine: { from: number; to: number; sure: number }[] = []
      for (let i = 0; i < many; i++) {
        // Candidates are shared by all labels, or each has its own.
        const c = where.dims.length === 4 ? l * many + i : i
        const sure = chance(pairs.data[l * many + i])
        if (sure > least && valid.data[valid.dims.length === 3 ? l * many + i : i]) mine.push({ from: Number(where.data[c * 2]), to: Number(where.data[c * 2 + 1]), sure })
      }
      const taken: typeof mine = []
      for (const m of mine.sort((a, b) => b.sure - a.sure)) {
        if (m.to > words.length || m.to <= m.from || taken.some((t) => m.from < t.to && m.to > t.from)) continue
        taken.push(m)
        found.push({ label: l, from: words[m.from].from, to: words[m.to - 1].to, sure: m.sure })
      }
    }
    return found
  }
}
