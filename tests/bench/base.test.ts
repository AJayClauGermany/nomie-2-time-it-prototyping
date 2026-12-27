import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as ort from 'onnxruntime-web/wasm'
import { beforeAll, it } from 'vitest'
import { sort, type Hint } from '../../src/core/sort'
import { suggest } from '../../src/core/suggest'
import type { Tracker } from '../../src/core/types'
import { asked, find } from '../../src/models/find'
import { Meanings } from '../../src/models/meanings'
import { Things } from '../../src/models/things'
import { ownTooTrackers, ownTrackers } from '../said/own'
import { line, names, read, score, type Name, type Said } from '../said/score'
import { trackers } from '../unit/made-up'

/** How good it is, with and without the models. `SHOW=practice` lists the mistakes. Models: `npm run models`. */
const only = process.env.ONLY?.split(',')
const show = (process.env.SHOW ?? '').split(',')
const file = (name: string) => fileURLToPath(new URL(`../../public/models/${name}`, import.meta.url))
const json = (name: string) => JSON.parse(readFileSync(file(name), 'utf8'))
let meanings: Meanings | undefined
let things: Things | undefined
beforeAll(async () => {
  if (!existsSync(file('manifest.json'))) return
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmBinary = readFileSync(fileURLToPath(new URL('../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm', import.meta.url)))
  meanings = new Meanings(json('meanings.json'), new Uint8Array(readFileSync(file('meanings.bin'))).buffer)
  things = new Things(ort, await ort.InferenceSession.create(readFileSync(file('things-encoder.onnx'))), await ort.InferenceSession.create(readFileSync(file('things-boundary.onnx'))), json('things.json'))
})
const mine = (n: Name): Tracker[] => (n === 'own' ? ownTrackers : n === 'own-too' ? ownTooTrackers : trackers)
const by = (list: Tracker[], hints?: Map<string, Hint[]>) => (s: Said) => {
  const x = sort(s.text, list, { now: s.now, hints: hints?.get(s.text) })
  return { facts: x.facts, todo: x.tasks.map((t) => t.text) }
}
const print = (n: string, what: string, r: ReturnType<typeof score>) => {
  console.log(n.padEnd(16), what.padEnd(9), line(r), `invented ${r.invented}`)
  if (show.includes(n)) console.log(r.wrong.join('\n'))
}
it('before, and by rules alone', () => {
  for (const n of names) {
    print(n, 'before', score(read(n), (s) => ({ facts: suggest(s.text, mine(n)).map((x) => ({ tag: x.tag, ...(x.ms ? { ms: x.ms } : { value: x.value }) })) })))
    print(n, 'rules', score(read(n), by(mine(n))))
  }
})
it('with models', async () => {
  if (!meanings || !things) return console.log('No models here. `npm run models` gets them')
  for (const [what, models] of Object.entries({ meanings: { meanings }, things: { things }, both: { meanings, things } }).filter(([k]) => !only || only.includes(k))) {
    let ms = 0
    let notes = 0
    for (const n of names) {
      const hints = new Map<string, Hint[]>()
      for (const s of read(n)) {
        const t = performance.now()
        hints.set(s.text, await find(s.text, asked(mine(n)), models))
        if (n.startsWith('own')) (ms += performance.now() - t), notes++
      }
      print(n, what, score(read(n), by(mine(n), hints)))
    }
    console.log(`${what}: ${(ms / notes).toFixed(1)} ms a note`)
  }
})
