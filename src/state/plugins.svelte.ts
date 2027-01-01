import { Denied, Gate, type Acts, type Entry, type Grant } from '../core/gate'
import { newId } from '../core/id'
import { about } from '../core/plugin'
import type { PluginRow } from '../core/types'
import { load, save } from '../platform/local'
import { sandbox, type Sandbox } from '../platform/sandbox'
import { ui } from '../ui/ui.svelte'
import { onNote } from './heard'
import { go } from './route.svelte'
import { start, stop, write, runningOf } from './actions'
import { clock } from './clock.svelte'
import { store } from './store.svelte'
import { say } from './toast.svelte'

/** What was asked for by anything that is not the person. On this device only, the last 300. */
class Log {
  entries = $state.raw<Entry[]>(load('log', []))
  add = (e: Entry) => {
    this.entries = [e, ...this.entries].slice(0, 300)
    save('log', this.entries)
  }
  clear() {
    this.entries = []
    save('log', undefined)
  }
}
export const log = new Log()

const acts = {
  add: (text: string, by: string) => write(text, { by, quiet: true }),
  start: (tag: string, by: string) => start(tag, { by, quiet: true }),
  stop: (tag: string) => {
    const s = runningOf(tag)
    if (s) stop(s.id, { quiet: true })
    return !!s
  },
}
export const gateFor = (grant: Grant, more: Partial<Acts> = {}) => new Gate(grant, () => store.ix, { ...acts, ...more }, log.add)

/** What plugins keep for themselves, on this device. It is not synced: a plugin that changes it each time it is drawn would never let two devices rest. */
type Boxes = Record<string, Record<string, unknown>>
const MOST = 100_000
function boxOf(id: string): Acts['box'] {
  return {
    get: (key) => load<Boxes>('boxes', {})[id]?.[key],
    set(key, value) {
      const all = load<Boxes>('boxes', {})
      const { [key]: _, ...rest } = all[id] ?? {}
      const next = value === undefined || value === null ? rest : { ...rest, [key.slice(0, 60)]: value }
      if (JSON.stringify(next).length > MOST) throw new Denied('There is no more room for it.')
      save('boxes', { ...all, [id]: next })
    },
  }
}
/** `seen`: someone looks at it, so it may put text where they write. */
export const gateOf = (p: PluginRow, seen = false) => gateFor({ who: `plugin:${p.name}`, reads: [...p.reads], writes: [...p.writes], words: !!p.words, people: !!p.people }, {
  box: boxOf(p.id),
  ...(seen ? { fill: (text: string) => go('now', () => ((ui.draft = text), ui.close())) } : {}),
})
/** In the menu where one writes. */
export const inMenu = () => store.all('plugin').filter((p) => p.on).flatMap((p) => { const { menu } = about(p.code); return menu ? [{ id: p.id, name: menu }] : [] })

/** Tells those who may hear it about a new note. What they answer is said once, and what they write tells nobody. */
export function startHearing() {
  const all = load<Boxes>('boxes', {})
  const gone = Object.keys(all).filter((id) => !store.get('plugin', id))
  if (gone.length) save('boxes', Object.fromEntries(Object.entries(all).filter(([id]) => !gone.includes(id))))
  onNote(async (text) => {
    for (const p of store.all('plugin')) {
      if (!p.on || !p.hears || p.kind !== 'logic') continue
      const gate = gateOf(p)
      const heard = gate.hear(text)
      if (!heard) continue
      let box: Sandbox | undefined
      try {
        box = await sandbox(p.code, gate)
        const [first] = await box.run('note', heard)
        if (first?.type === 'text' && first.text) say(`${p.name}: ${first.text.slice(0, 140)}`)
      } catch (e) {
        log.add({ at: clock.now(), who: `plugin:${p.name}`, what: 'note()', got: 0, denied: e instanceof Error ? e.message : String(e) })
      }
      box?.stop()
    }
  })
}

export function install(code: string, grant: Pick<PluginRow, 'reads' | 'writes' | 'words' | 'people' | 'hears'>) {
  const a = about(code)
  const old = store.all('plugin').find((p) => p.name === a.name)
  const undo = store.step(() => store.put('plugin', old?.id ?? newId(clock.now()), { name: a.name, code, kind: a.kind, ...grant, on: true }))
  say(`${a.name} ${old ? 'updated' : 'added'}`, undo)
}

/** Whatever someone other than the person wrote can be taken back in one go, however long ago it was. */
export const madeBy = (who: string) => ({ notes: store.all('note').filter((n) => n.by === who), spans: store.all('span').filter((s) => s.by === who) })
export function takeBack(who: string) {
  const { notes, spans } = madeBy(who)
  const undo = store.step(() => {
    for (const n of notes) store.remove('note', n.id)
    for (const s of spans) store.remove('span', s.id)
  })
  say(`${notes.length + spans.length} entries removed`, undo)
}
