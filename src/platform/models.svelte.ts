import runtimeUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import workerUrl from '../models/worker?worker&url'
import { sha256 } from '../core/crypto'
import type { Hint } from '../core/sort'
import type { Tracker } from '../core/types'
import { asked } from '../models/find'
import { CACHE, PACKS, RUNTIME, type FileInfo, type Job, type Pack, type Reply } from '../models/packs'
import { load, save } from './local'
import { scriptUrl } from './trusted'

/** Written by vite.config.ts, from what `npm run models` made. Null if this copy was built without them. */
declare const __MODELS__: Record<string, FileInfo> | null
const files = __MODELS__
const urlOf = (name: string) => new URL(name === RUNTIME ? runtimeUrl : `./models/${name}?${files?.[name]?.sha256.slice(0, 8)}`, name === RUNTIME ? import.meta.url : document.baseURI).href

/** After this long without work, everything the models took up in memory is given back. */
const IDLE = 45_000

/**
 * Small models that run on this device. They come from the place the app came from, once, when someone asks for
 * them, and stay in a store of their own, so a new version of the app does not fetch them again.
 */
class Models {
  /** Whether this copy of the app has any to give. */
  readonly some = !!files && typeof caches !== 'undefined'
  have = $state<Pack[]>(load('models', []))
  getting = $state<{ pack: Pack; done: number; of: number } | undefined>()
  failed = $state('')
  /** How long the last work took, in milliseconds. */
  took = $state<{ find?: number; hear?: number; loading?: number }>({})
  #stop: AbortController | undefined
  #worker: Worker | undefined
  #idle: ReturnType<typeof setTimeout> | undefined
  #open = new Map<number, { ok: (x: unknown) => void; no: (e: Error) => void; progress?: (share: number) => void; kind: Job['do'] }>()
  #id = 0

  has = (p: Pack) => this.some && this.have.includes(p)
  #names = (p: Pack) => [...PACKS[p].files, ...(PACKS[p].runtime ? [RUNTIME] : [])]
  /** Bytes still to fetch, or taken up by it. What it shares with another one that is here does not count. */
  size(p: Pack): number {
    const others = this.have.filter((x) => x !== p).flatMap(this.#names)
    return this.#names(p).filter((n) => !others.includes(n)).reduce((sum, n) => sum + (files?.[n]?.bytes ?? 0), 0)
  }

  async get(pack: Pack) {
    if (!files || this.getting) return
    this.failed = ''
    const stop = (this.#stop = new AbortController())
    this.getting = { pack, done: 0, of: this.size(pack) }
    try {
      const store = await caches.open(CACHE)
      for (const name of this.#names(pack)) {
        const url = urlOf(name)
        if (await store.match(url)) continue
        const r = await fetch(url, { signal: stop.signal })
        if (!r.ok || !r.body) throw new Error(`The server does not have ${name}`)
        const parts: Uint8Array<ArrayBuffer>[] = []
        for (const reader = r.body.getReader(); ; ) {
          const { done, value } = await reader.read()
          if (done) break
          parts.push(value as Uint8Array<ArrayBuffer>)
          this.getting.done += value.length
        }
        const data = await new Blob(parts).arrayBuffer()
        if ((await sha256(data)) !== files[name].sha256) throw new Error(`${name} did not arrive as it should`)
        await store.put(url, new Response(data))
      }
      this.#keep([...this.have.filter((x) => x !== pack), pack])
      // An older version of the app may have left others behind.
      const wanted = new Set(Object.keys(files).map(urlOf))
      for (const k of await store.keys()) if (!wanted.has(k.url)) await store.delete(k)
    } catch (e) {
      if (!stop.signal.aborted) this.failed = e instanceof Error ? e.message : String(e)
    }
    this.getting = undefined
  }
  cancel = () => this.#stop?.abort()
  async drop(pack: Pack) {
    this.#keep(this.have.filter((x) => x !== pack))
    this.#end()
    const needed = new Set(this.have.flatMap(this.#names).map(urlOf))
    const store = await caches.open(CACHE)
    for (const n of this.#names(pack)) if (!needed.has(urlOf(n))) await store.delete(urlOf(n))
  }
  #keep(have: Pack[]) {
    this.have = have
    save('models', have.length ? have : undefined)
  }
  /** Browsers clear stores when space runs out, and a new version may bring other models. Then nobody has them. */
  async look() {
    if (!this.have.length) return
    if (!this.some) return
    const store = await caches.open(CACHE)
    const here = new Set((await store.keys()).map((k) => k.url))
    const left = this.have.filter((p) => this.#names(p).every((n) => here.has(urlOf(n))))
    if (left.length !== this.have.length) this.#keep(left)
  }

  #run<T>(job: Omit<Extract<Job, { do: 'find' }>, 'id' | 'urls' | 'packs'> | Omit<Extract<Job, { do: 'hear' }>, 'id' | 'urls' | 'packs'>, move: Transferable[] = [], progress?: (share: number) => void): Promise<T> {
    clearTimeout(this.#idle)
    if (!this.#worker) {
      // GitHub Pages sends no policy with a file, so a worker made from one would have none. Made here, it inherits ours.
      const boot = URL.createObjectURL(new Blob([`import ${JSON.stringify(new URL(workerUrl, import.meta.url).href)}`], { type: 'text/javascript' }))
      this.#worker = new Worker(scriptUrl(boot), { type: 'module', name: 'models' })
      this.#worker.onmessage = (e: MessageEvent<Reply>) => this.#hear(e.data)
      this.#worker.onerror = (e) => this.#end(new Error(e.message || 'The models could not be started'))
    }
    const id = ++this.#id
    return new Promise((ok, no) => {
      this.#open.set(id, { ok: ok as (x: unknown) => void, no, progress, kind: job.do })
      const urls = Object.fromEntries(this.have.flatMap(this.#names).map((n) => [n, urlOf(n)]))
      this.#worker!.postMessage({ ...job, id, urls, packs: $state.snapshot(this.have) } as Job, move)
    })
  }
  #hear(r: Reply) {
    const job = this.#open.get(r.id)
    if (!job) return
    if ('progress' in r) return job.progress?.(r.progress)
    this.#open.delete(r.id)
    if ('error' in r) job.no(new Error(r.error))
    else {
      this.took = { ...this.took, [job.kind]: r.ms, ...(r.loading > 5 ? { loading: r.loading } : {}) }
      job.ok(r.out)
    }
    if (!this.#open.size) this.#idle = setTimeout(() => this.#end(), IDLE)
  }
  #end(why = new Error('Stopped')) {
    clearTimeout(this.#idle)
    this.#worker?.terminate()
    this.#worker = undefined
    for (const j of this.#open.values()) j.no(why)
    this.#open.clear()
  }

  /** What the text is about, for trackers that no list of words covers. */
  async find(text: string, trackers: Tracker[]): Promise<Hint[]> {
    const list = asked(trackers)
    return list.length && (this.has('meanings') || this.has('things')) ? this.#run<Hint[]>({ do: 'find', text, list }) : []
  }
  hear = (sound: Float32Array, progress?: (share: number) => void) => this.#run<string>({ do: 'hear', sound }, [sound.buffer], progress)
}
export const models = new Models()
