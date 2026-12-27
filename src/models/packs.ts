/** What can be fetched. Nothing is, until someone asks for it. */
export type Pack = 'meanings' | 'things' | 'speech'
export const PACKS: Record<Pack, { files: string[]; runtime: boolean }> = {
  meanings: { files: ['meanings.json', 'meanings.bin'], runtime: false },
  things: { files: ['things.json', 'things-encoder.onnx', 'things-boundary.onnx'], runtime: true },
  speech: { files: ['speech.json', 'speech-encoder.onnx', 'speech-decoder.onnx'], runtime: true },
}
/** Runs the models. The same for all of them, and larger than some. */
export const RUNTIME = 'runtime.wasm'
export interface FileInfo {
  bytes: number
  sha256: string
}
/** The name of the store in the browser. Not one the service worker cleans up. */
export const CACHE = 'models-1'

export type Job = { id: number; urls: Record<string, string>; packs: Pack[] } & ({ do: 'find'; text: string; list: { tag: string; label: string }[] } | { do: 'hear'; sound: Float32Array })
export type Reply = { id: number } & ({ progress: number } | { error: string } | { out: unknown; ms: number; loading: number })
