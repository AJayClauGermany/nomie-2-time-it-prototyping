import { Gate, type Entry, type Grant } from '../core/gate'
import { newId } from '../core/id'
import { about } from '../core/plugin'
import type { PluginRow } from '../core/types'
import { load, save } from '../platform/local'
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
export const gateFor = (grant: Grant) => new Gate(grant, () => store.ix, acts, log.add)
export const gateOf = (p: PluginRow) => gateFor({ who: `plugin:${p.name}`, reads: [...p.reads], writes: [...p.writes], words: false, people: false })

export function install(code: string, grant: { reads: string[]; writes: string[] }) {
  const a = about(code)
  const old = store.all('plugin').find((p) => p.name === a.name)
  const undo = store.step(() => store.put('plugin', old?.id ?? newId(clock.now()), { name: a.name, code, kind: a.kind, reads: grant.reads, writes: grant.writes, on: true }))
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
