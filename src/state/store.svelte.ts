import { untrack } from 'svelte'
import { Index } from '../core/index'
import { insights, series } from '../core/insights'
import { DAY } from '../core/time'
import { newId } from '../core/id'
import { RESTED, SLEEP } from '../core/library'
import { alive, gone, Hlc, latest, merge, write, type Row } from '../core/rows'
import type { Board, Kind, Rows, Setting, Tracker } from '../core/types'
import * as db from '../platform/db'
import { load, save } from '../platform/local'
import { clock } from './clock.svelte'

/** What this device calls itself. */
export interface Me {
  id: string
  name: string
  /** Changes when the storage was emptied. */
  epoch: string
}

/** Older than anything a person does, so a new device's starting set never overwrites what they changed elsewhere. */
const SEED = '000000000.0000.seed'

export const settingDefaults = {
  hour12: false,
  dayStart: 4,
  /** A day lasts from one night to the next. `dayStart` fills in where no night was recorded. */
  bySleep: true,
  people: false,
  places: false,
  /** Ask the speech recognition of the browser, which may be a service of its maker. */
  listen: false,
  agents: false,
  onboarded: false,
  colours: 'auto' as 'auto' | 'light' | 'dark',
}
export type Settings = typeof settingDefaults

class Store {
  ready = $state(false)
  failed = $state('')
  me = $state.raw<Me>({ id: '', name: '', epoch: '' })
  #rows = new Map<string, db.Stored>()
  #rev = 0
  #hlc = new Hlc('new')
  #version = $state(0)
  #seen = new WeakMap<Row, unknown>()
  #channel = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('time-it')
  /** Collects what a group of changes replaced, to undo them together. */
  #before: Map<string, Row | undefined> | undefined
  #saving: Promise<void> = Promise.resolve()
  #unsaved = new Map<string, db.Stored>()

  async open() {
    try {
      let me = load<Me | null>('me', null)
      if (!me) {
        me = { id: newId().slice(-8), name: deviceName(), epoch: newId() }
        save('me', me)
      }
      this.me = me
      this.#hlc = new Hlc(me.id)
      for (const r of await db.allRows()) {
        this.#rows.set(r.id, r)
        this.#rev = Math.max(this.#rev, r.rev)
        this.#hlc.see(latest(r.row))
      }
      if (!this.#rows.has('tracker:sleep')) this.#seed()
      if (this.#channel) this.#channel.onmessage = (e: MessageEvent<db.Stored[]>) => this.#hear(e.data)
      this.#version++
      this.ready = true
      void this.sweep()
    } catch (e) {
      this.failed = e instanceof Error ? e.message : String(e)
    }
  }

  #seed() {
    const rows: Row[] = [SLEEP, RESTED].map((t) => write(undefined, 'tracker', `tracker:${t.tag}`, { ...t }, SEED))
    const board: Omit<Board, 'id'> = { name: 'Now', order: 0, tiles: [{ tag: 'sleep', size: 2 }] }
    rows.push(write(undefined, 'board', 'board:main', { ...board }, SEED))
    this.#keep(rows)
  }

  /** Reading this makes a component follow every change. */
  get version() {
    return this.#version
  }

  #value<K extends Kind>(row: Row): Rows[K] {
    let v = this.#seen.get(row)
    // The same row gives the same object, so that work on it can be remembered.
    if (!v) this.#seen.set(row, (v = Object.freeze({ ...row.f, id: row.id.slice(row.id.indexOf(':') + 1) })))
    return v as Rows[K]
  }
  all<K extends Kind>(kind: K): Rows[K][] {
    void this.#version
    const out: Rows[K][] = []
    for (const { row } of this.#rows.values()) if (row.kind === kind && alive(row)) out.push(this.#value<K>(row))
    return out
  }
  get<K extends Kind>(kind: K, id: string): Rows[K] | undefined {
    void this.#version
    const s = this.#rows.get(`${kind}:${id}`)
    return s && alive(s.row) ? this.#value<K>(s.row) : undefined
  }

  put<K extends Kind>(kind: K, id: string, fields: Partial<Omit<Rows[K], 'id'>>): string {
    const key = `${kind}:${id}`
    const old = this.#rows.get(key)?.row
    if (this.#before && !this.#before.has(key)) this.#before.set(key, old)
    this.#keep([// Components hand in reactive objects, which can be neither stored nor sent.
      write(old, kind, key, $state.snapshot(fields) as Record<string, unknown>, this.#hlc.stamp())])
    return id
  }
  remove(kind: Kind, id: string) {
    const key = `${kind}:${id}`
    const old = this.#rows.get(key)?.row
    if (!old) return
    if (!alive(old)) return
    if (this.#before && !this.#before.has(key)) this.#before.set(key, old)
    this.#keep([gone(old, this.#hlc.stamp())])
    // Its pictures and recordings go with it. The files follow a little later, when it can no longer be undone.
    const media = kind === 'note' ? ((old.f.media as string[] | undefined) ?? []) : []
    if (media.length) this.sweepSoon()
    for (const m of media) if (!this.all('note').some((n) => n.media?.includes(m))) this.remove('media', m)
  }

  /** Runs changes as one step. Returns how to take them back, which also works after syncing. */
  step(work: () => void): () => void {
    const outer = this.#before
    const before = (this.#before = new Map())
    try {
      work()
    } finally {
      this.#before = outer
      if (outer) for (const [k, v] of before) if (!outer.has(k)) outer.set(k, v)
    }
    return () => {
      const rows: Row[] = []
      for (const [key, old] of before) {
        const now = this.#rows.get(key)?.row
        if (!now) continue
        if (!old || !alive(old)) rows.push(gone(now, this.#hlc.stamp()))
        else {
          const fields = Object.fromEntries([...new Set([...Object.keys(now.f), ...Object.keys(old.f)])].map((k) => [k, old.f[k]]))
          rows.push(write(now, now.kind, key, fields, this.#hlc.stamp()))
        }
      }
      this.#keep(rows)
    }
  }

  #keep(rows: Row[], from?: string, incoming?: Row[]) {
    const stored = rows.map((row, i) => {
      // What came from a device in exactly this form need not go back to it.
      const same = from !== undefined && incoming && JSON.stringify(row) === JSON.stringify(incoming[i])
      const s: db.Stored = { id: row.id, row, rev: ++this.#rev, ...(same ? { from } : {}) }
      this.#rows.set(row.id, s)
      return s
    })
    if (!stored.length) return Promise.resolve()
    this.#version++
    this.#channel?.postMessage(stored)
    return this.#save(stored)
  }
  /**
   * Everything one tap changes is written as one transaction, which starts before the tap is over. Nothing waits for
   * an earlier one: phones close apps the moment they are put away, and what had not started by then would be lost.
   */
  #save(stored: db.Stored[]) {
    const first = !this.#unsaved.size
    for (const s of stored) this.#unsaved.set(s.id, s)
    if (!first) return this.#saving
    const earlier = this.#saving
    return (this.#saving = Promise.resolve().then(async () => {
      const rows = [...this.#unsaved.values()]
      this.#unsaved.clear()
      try {
        await Promise.all([db.putRows(rows), earlier])
      } catch (e) {
        this.failed = `Could not save: ${e instanceof Error ? e.message : e}`
      }
    }))
  }
  /** Resolves when everything so far is written down. */
  saved = () => this.#saving

  /** Another tab changed something and has saved it already. */
  #hear(list: db.Stored[]) {
    for (const s of list) {
      const old = this.#rows.get(s.id)
      const row = merge(old?.row, s.row)
      this.#hlc.see(latest(s.row))
      this.#rev = Math.max(this.#rev, s.rev)
      if (row !== old?.row) this.#rows.set(s.id, { ...s, row })
    }
    this.#version++
  }

  /** Rows from another device or a file. */
  async take(rows: Row[], from: string) {
    const changed: Row[] = []
    const incoming: Row[] = []
    for (const r of rows) {
      this.#hlc.see(latest(r))
      const old = this.#rows.get(r.id)?.row
      const row = merge(old, r)
      if (row !== old) {
        changed.push(row)
        incoming.push(r)
      }
    }
    await this.#keep(changed, from, incoming)
    return changed.length
  }
  changes(rev: number, except = '') {
    const rows = [...this.#rows.values()].filter((s) => s.rev > rev && (!except || s.from !== except)).sort((a, b) => a.rev - b.rev)
    // The starting set is on every device already.
    return { rows: rows.map((s) => s.row).filter((r) => latest(r) !== SEED), rev: this.#rev }
  }
  raw = (id: string) => this.#rows.get(id)
  /** Removes files whose entry was deleted, and leftovers that never became part of one. */
  async sweep() {
    for (const id of await db.blobIds()) {
      const s = this.#rows.get(`media:${id}`)
      // A file can arrive from another device before the entry it belongs to, so it is given time.
      if (s ? !alive(s.row) : ((await db.getBlob(id))?.at ?? 0) < Date.now() - 14 * 86_400_000) await db.dropBlob(id)
    }
  }
  #sweeping: ReturnType<typeof setTimeout> | undefined
  sweepSoon() {
    clearTimeout(this.#sweeping)
    this.#sweeping = setTimeout(() => void this.sweep(), 15_000)
  }

  get size() {
    void this.#version
    return this.#rows.size
  }

  rename(name: string) {
    this.me = { ...this.me, name }
    save('me', this.me)
  }

  // Worked out from the rows. Each is only computed when something shows it.
  trackers = $derived(this.all('tracker').sort((a, b) => a.label.localeCompare(b.label)))
  byTag = $derived(new Map(this.trackers.map((t) => [t.tag, t])))
  boards = $derived(this.all('board').sort((a, b) => a.order - b.order))
  settings: Settings = $derived({ ...settingDefaults, ...Object.fromEntries(this.all('setting').map((s: Setting) => [s.id, s.value])) })
  ix = $derived(new Index(this.all('note'), this.all('span'), this.trackers, Math.max(clock.minute, clock.now()), this.settings.dayStart, this.settings.bySleep))
  /**
   * The last months only. People change, and so should what is said about them. It also keeps the work the same
   * after ten years, and it is not repeated every minute like the index above.
   */
  past = $derived.by(() => {
    void this.today
    const now = untrack(() => clock.now())
    const from = now - 170 * DAY
    return new Index(this.all('note').filter((n) => n.at >= from), this.all('span').filter((s) => (s.end ?? now) >= from), this.trackers, now, this.settings.dayStart, this.settings.bySleep)
  })
  today = $derived(this.ix.today)
  series = $derived(series(this.past, this.settings.hour12))
  insights = $derived(insights(this.past, this.settings.hour12))
  running = $derived(this.all('span').filter((s) => s.end === undefined).sort((a, b) => b.start - a.start))

  set<K extends keyof Settings>(key: K, value: Settings[K]) {
    this.put('setting', key, { value })
  }
  /** A tracker, or a sensible stand-in for a tag that was only ever typed. */
  tracker(tag: string): Tracker {
    return (
      this.byTag.get(tag) ?? {
        id: tag, tag, label: tag.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase()), emoji: '•', colour: 'blue',
        type: this.ix.of(tag).some((s) => s.span) ? 'timer' : 'tick',
      }
    )
  }
}

function deviceName(): string {
  const ua = navigator.userAgent
  return /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows PC' : /Linux/.test(ua) ? 'Linux PC' : 'This device'
}

export const store = new Store()
