/**
 * Which words are close in meaning: "strummed" to Guitar, "chocolate" to Sweets. A table of vectors, one for each piece
 * of a word, and nothing else, so it needs no runtime. It knows nothing of context.
 */
const STOP = new Set('i the a an and of to in on for my me it is was were with at that this but so we be been am are had have did do not no from by or as you he she they after before then just really some all out up too much many more lot lots few very another at around one two three four five six seven eight nine ten eleven twelve twenty thirty forty fifty half hour hours minutes today yesterday tomorrow morning afternoon evening'.split(' '))

export interface Phrase {
  from: number
  to: number
  text: string
}
/** One to three words in a row that say something. */
export function phrases(text: string): Phrase[] {
  const words = Array.from(text.matchAll(/[\p{L}\p{N}_'’-]+/gu), (m) => ({ w: m[0].toLowerCase(), from: m.index, to: m.index + m[0].length }))
  const out: Phrase[] = []
  for (let n = 1; n <= 3; n++)
    for (let i = 0; i + n <= words.length; i++) {
      const last = words[i + n - 1]
      if (STOP.has(words[i].w) || STOP.has(last.w) || /^\d/.test(words[i].w + last.w)) continue
      out.push({ from: words[i].from, to: last.to, text: words.slice(i, i + n).map((x) => x.w).join(' ') })
    }
  return out
}
const stem = (w: string) => w.replace(/(?:ed|ing|s)$/, '')

export class Meanings {
  #ids: Map<string, number>
  #scale: Float32Array
  #table: Int8Array
  readonly size: number
  constructor(words: string[], bytes: ArrayBuffer) {
    this.#ids = new Map(words.map((w, i) => [w, i]))
    this.#scale = new Float32Array(bytes, 0, words.length)
    this.#table = new Int8Array(bytes, words.length * 4)
    this.size = this.#table.length / words.length
  }
  /** Words are cut into the longest pieces there are, as when the table was made. */
  #pieces(text: string): number[] {
    const out: number[] = []
    for (const [word] of text.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '').matchAll(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu)) {
      const ids: number[] = []
      for (let from = 0; from < word.length; ) {
        let to = word.length
        let id: number | undefined
        while (to > from && (id = this.#ids.get((from ? '##' : '') + word.slice(from, to))) === undefined) to--
        if (id === undefined) {
          ids.length = 0
          break
        }
        ids.push(id)
        from = to
      }
      out.push(...ids)
    }
    return out
  }
  vector(text: string): Float32Array {
    const v = new Float32Array(this.size)
    for (const id of this.#pieces(text)) for (let k = 0; k < this.size; k++) v[k] += this.#table[id * this.size + k] * this.#scale[id]
    const length = Math.hypot(...v)
    return length ? v.map((x) => x / length) : v
  }
  /** For each label, the phrase that comes closest, from 0 to 1. */
  closest(text: string, labels: string[]): (Phrase & { sure: number })[] {
    const found = phrases(text).map((p) => ({ ...p, v: this.vector(p.text), stems: new Set(p.text.split(' ').map(stem)) }))
    return labels.map((label) => {
      const l = this.vector(label)
      const parts = label.toLowerCase().split(' ').map(stem)
      let best = { from: 0, to: 0, text: '', sure: 0 }
      for (const { v, stems, ...p } of found) {
        // "Back" alone is not half of "Back pain". It is another thing.
        const some = [...stems].filter((s) => !STOP.has(s))
        if (some.length < parts.length && some.every((s) => parts.includes(s))) continue
        let sure = 0
        for (let k = 0; k < l.length; k++) sure += v[k] * l[k]
        if (sure > best.sure) best = { ...p, sure }
      }
      return best
    })
  }
}
