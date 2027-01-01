import type { Gate } from '../core/gate'
import { parts, type Part } from '../core/plugin'
import boot from './boot.js?raw'
import { frameHtml } from './trusted'

/**
 * Runs code nobody has checked. Three walls, all of them the browser's own:
 *
 * 1. An iframe with `sandbox="allow-scripts"` has an origin of its own, so storage and the app are out of reach.
 * 2. In it, a worker runs the plugin. Workers have no page, so there is nothing to navigate, no image to load and
 *    no WebRTC, which are the usual ways around a content policy.
 * 3. The policy it inherits, and one more on top, forbid every connection.
 *
 * What is left is one message channel, and behind it the gate. The app can end the worker at any time.
 */

/** What plugin code finds when it starts. */
const PRELUDE = `
let __def = {}, __n = 0; const __open = new Map();
const plugin = (d) => { __def = d };
const ask = (name, args = {}) => new Promise((ok, no) => { const id = ++__n; __open.set(id, [ok, no]); postMessage({ id, ask: name, args }) });
addEventListener('message', async (e) => {
  const m = e.data;
  if (m.answer) { const [ok, no] = __open.get(m.answer) || []; __open.delete(m.answer); if (ok) m.error ? no(new Error(m.error)) : ok(m.value); return }
  try { postMessage({ done: m.job, value: __def[m.run] ? await __def[m.run](m.input) : [] }) }
  catch (x) { postMessage({ done: m.job, error: String(x && x.message || x) }) }
});
`

export interface Sandbox {
  run(what: 'view' | 'act' | 'note', input?: { id: string; values: Record<string, string> } | { text: string }): Promise<Part[]>
  stop(): void
}

const CSP = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; connect-src 'none'; form-action 'none'"
/** Long enough for a slow phone, short enough to notice. */
const PATIENCE = 4000
const MOST_QUESTIONS = 300

export async function sandbox(code: string, gate: Gate): Promise<Sandbox> {
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.hidden = true
  frame.title = 'Plugin'
  const html = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${CSP}"><script>${boot}</script>`
  frame.srcdoc = frameHtml(html)
  const loaded = new Promise((ok) => frame.addEventListener('load', ok, { once: true }))
  document.body.append(frame)
  await loaded
  const { port1: port, port2 } = new MessageChannel()
  let job = 0
  let asked = 0
  let failed = ''
  const jobs = new Map<number, { ok: (p: Part[]) => void; no: (e: Error) => void }>()
  const stop = () => {
    port.postMessage('stop')
    // The message needs a moment to arrive. Removing the frame ends the worker in any case.
    setTimeout(() => (port.close(), frame.remove()), 50)
    for (const j of jobs.values()) j.no(new Error(failed || 'Stopped.'))
    jobs.clear()
  }
  const fail = (why: string) => {
    failed = why
    stop()
  }
  port.onmessage = (e: MessageEvent) => {
    // Everything that arrives here was written by the plugin and may be anything.
    const m = e.data as Record<string, unknown> | null
    if (typeof m !== 'object' || m === null) return
    if (typeof m.failed === 'string') return fail(m.failed.slice(0, 300))
    if (typeof m.ask === 'string' && typeof m.id === 'number') {
      if (++asked > MOST_QUESTIONS) return fail('It asked for too much.')
      try {
        port.postMessage({ answer: m.id, value: gate.call(m.ask, { ...(m.args as object) }) })
      } catch (x) {
        port.postMessage({ answer: m.id, error: x instanceof Error ? x.message : String(x) })
      }
    } else if (typeof m.done === 'number') {
      const j = jobs.get(m.done)
      jobs.delete(m.done)
      if (typeof m.error === 'string') j?.no(new Error(m.error.slice(0, 300)))
      else j?.ok(parts(m.value))
    }
  }
  frame.contentWindow!.postMessage(PRELUDE + code, '*', [port2])
  return {
    run: (what, input) =>
      new Promise<Part[]>((ok, no) => {
        if (failed) return no(new Error(failed))
        const id = ++job
        const timer = setTimeout(() => fail('It took too long and was stopped.'), PATIENCE)
        const end = <A extends unknown[]>(f: (...a: A) => void) => (...a: A) => (clearTimeout(timer), f(...a))
        jobs.set(id, { ok: end(ok), no: end(no) })
        port.postMessage({ job: id, run: what, input: input && ('text' in input ? { text: input.text } : { id: input.id, values: { ...input.values } }) })
      }),
    stop,
  }
}
