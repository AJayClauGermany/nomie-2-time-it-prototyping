import type { PluginRow } from './types'

/**
 * A plugin is one file: a comment that says what it is and what it would like to see, then code. The app decides what
 * it gets. It never draws by itself; it answers with a description made of the parts below, and the app draws those.
 */
export type Part =
  | { type: 'text'; text: string; dim?: boolean }
  | { type: 'number'; value: string; label: string }
  | { type: 'bars'; label: string; unit?: string; items: { label: string; value: number }[] }
  | { type: 'button'; id: string; label: string }
  | { type: 'input'; id: string; label: string; kind: 'text' | 'number'; value?: string }

export interface About {
  name: string
  about: string
  kind: PluginRow['kind']
  reads: string[]
  writes: string[]
  /** Would like to read what was written, and the names in it. */
  notes: boolean
  people: boolean
  /** Would like to know when something is written. */
  hears: boolean
  /** What it is called in the menu where one writes. */
  menu?: string
}

const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x).replace(/^#/, '').toLowerCase()).filter((x) => /^[\p{L}\p{N}_]+$/u.test(x)).slice(0, 30) : [])
const words = (v: unknown, max: number) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').slice(0, max)

export function about(code: string): About {
  const head = /^\s*\/\*([\s\S]*?)\*\//.exec(code)?.[1]
  let o: Record<string, unknown>
  try {
    o = JSON.parse(head ?? '')
  } catch {
    throw new Error('A plugin starts with a comment like /* { "name": "…", "reads": ["sleep"] } */')
  }
  const name = words(o.name, 60).trim()
  if (!name) throw new Error('This plugin has no name.')
  if (code.length > 400_000) throw new Error('This plugin is too large.')
  // Never everything at once: a plugin has to say which trackers it needs.
  const menu = words(o.menu, 28).trim()
  const kind = o.kind === 'view' ? 'view' : 'logic'
  return { name, about: words(o.about, 200), kind, reads: list(o.reads), writes: list(o.writes), notes: o.notes === true, people: o.people === true, hears: kind === 'logic' && Array.isArray(o.on) && o.on.includes('note'), ...(menu ? { menu } : {}) }
}

/** Whatever a plugin answers is taken apart and built again, so that only what is listed here can come through. */
export function parts(raw: unknown): Part[] {
  const out: Part[] = []
  for (const x of (Array.isArray(raw) ? raw : [raw]).slice(0, 40)) {
    if (typeof x === 'string' || typeof x === 'number') {
      out.push({ type: 'text', text: words(x, 1000) })
      continue
    }
    if (typeof x !== 'object' || x === null) continue
    const o = x as Record<string, unknown>
    if (o.type === 'text') out.push({ type: 'text', text: words(o.text, 1000), dim: o.dim === true })
    else if (o.type === 'number') out.push({ type: 'number', value: words(o.value, 24), label: words(o.label, 80) })
    else if (o.type === 'button') out.push({ type: 'button', id: words(o.id, 40), label: words(o.label, 40) || 'OK' })
    else if (o.type === 'input') out.push({ type: 'input', id: words(o.id, 40), label: words(o.label, 80), kind: o.kind === 'number' ? 'number' : 'text', value: words(o.value, 200) })
    else if (o.type === 'bars' && Array.isArray(o.items)) {
      const items = (o.items as unknown[]).slice(0, 60).flatMap((i) => {
        const { label, value } = (i ?? {}) as { label?: unknown; value?: unknown }
        return typeof value === 'number' && Number.isFinite(value) ? [{ label: words(label, 20), value }] : []
      })
      out.push({ type: 'bars', label: words(o.label, 80), unit: words(o.unit, 12) || undefined, items })
    }
  }
  return out
}
