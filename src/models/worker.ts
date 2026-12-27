import * as ort from 'onnxruntime-web/wasm'
import { find } from './find'
import { Meanings } from './meanings'
import { CACHE, RUNTIME, type Job, type Reply } from './packs'
import { Speech } from './speech'
import { Things } from './things'

/** Everything that would make the page stutter. Reads the models from the browser's store and never from the network. */
const say = (r: Reply) => postMessage(r)
let urls: Record<string, string> = {}

async function read(name: string): Promise<ArrayBuffer> {
  const r = await (await caches.open(CACHE)).match(urls[name])
  if (!r) throw new Error(`${name} is not on this device`)
  return r.arrayBuffer()
}
const json = async (name: string) => JSON.parse(new TextDecoder().decode(await read(name)))
const once = <T>(make: () => Promise<T>) => {
  let it: Promise<T> | undefined
  return () => (it ??= make())
}
const runtime = once(async () => {
  // Several threads need headers that GitHub Pages does not send.
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmBinary = await read(RUNTIME)
  ort.env.logLevel = 'error'
})
const session = async (name: string) => {
  await runtime()
  // Working out constants ahead saves 50 ms a note, but takes 350 MB instead of 140 MB while loading, and a page never
  // gives that back. Phones close pages that take too much, and nobody waits for the 50 ms.
  const extra = { optimization: { disable_specified_optimizers: 'ConstantFolding' } }
  return ort.InferenceSession.create(new Uint8Array(await read(name)), { executionProviders: ['wasm'], logSeverityLevel: 3, enableCpuMemArena: false, enableMemPattern: false, extra })
}
const meanings = once(async () => new Meanings(await json('meanings.json'), await read('meanings.bin')))
const things = once(async () => new Things(ort, await session('things-encoder.onnx'), await session('things-boundary.onnx'), await json('things.json')))
const speech = once(async () => new Speech(ort, await session('speech-encoder.onnx'), await session('speech-decoder.onnx'), await json('speech.json')))

async function work(job: Job) {
  urls = job.urls
  const began = performance.now()
  let ready = began
  let out: unknown
  if (job.do === 'hear') {
    const s = await speech()
    ready = performance.now()
    out = await s.hear(job.sound, (progress) => say({ id: job.id, progress }))
  } else {
    const models = { ...(job.packs.includes('meanings') ? { meanings: await meanings() } : {}), ...(job.packs.includes('things') ? { things: await things() } : {}) }
    ready = performance.now()
    out = await find(job.text, job.list, models)
  }
  say({ id: job.id, out, ms: Math.round(performance.now() - ready), loading: Math.round(ready - began) })
}
/** One after the other: they share one runtime. */
let last = Promise.resolve()
addEventListener('message', (e: MessageEvent<Job>) => {
  last = last.then(() => work(e.data)).catch((x) => say({ id: e.data.id, error: x instanceof Error ? x.message : String(x) }))
})
