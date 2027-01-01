import { untrack } from 'svelte'
import { Days } from '../core/days'
import { Index } from '../core/index'
import { insights, series } from '../core/insights'
import { DAY } from '../core/time'
import { newId } from '../core/id'
import { labelOf, takesAfter } from '../core/tree'
import { RESTED, SLEEP } from '../core/library'
import { alive, bare, binned, gone, held, Hlc, latest, madeOf, merge, stampMs, write, type Row } from '../core/rows'
import type { Board, Kind, Prompt, Rows, Setting, Tracker } from '../core/types'
import * as db from '../platform/db'
import { load, save } from '../platform/local'
import { trying } from '../platform/space'
import { comes, isAbout, stubFor, type Way } from '../core/ways'
import { clock } from './clock.svelte'

/** What this device calls itself. */
export interface Me {
  id: string
  name: string
  /** Changes when the storage was emptied. */
  epoch: string
}

/** For how many days something deleted can be brought back. */
export const BIN = 30
/** Something deleted, with what this device still knows of it. */
export interface Deleted {
  kind: Kind
  id: string
  at: number
  value: Rows[Kind]
  /** Only here: other devices still have it, or never had it. */
  hid?: 'kept' | 'own'
}
const tooOld = (stamp: string) => stampMs(stamp) < Date.now() - BIN * DAY
/** Neither deleted nor put away here. */
const shown = (s: db.Stored | undefined): s is db.Stored & { hid?: undefined } => !!s && !s.hid && !s.row.stub && alive(s.row)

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
  /** The first day of a week, as JavaScript counts them. */
  weekStart: 1 as 0 | 1 | 6,
  units: 'metric' as 'metric' | 'imperial',
  opens: 'now' as string,
  /** After how many days without a copy it says so. 0 is never. */
  remindCopy: 30,
  /** Each of these is off until someone wants it, and then shows what is there already. */
  goals: false,
  dashboards: false,
  streaks: false,
  prompts: [] as Prompt[],
  searches: [] as string[],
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
  /** One counter for each kind, so that moving a tile does not work out the past again. */
  #changed = $state<Partial<Record<Kind, number>>>({})
  #byKind = new Map<Kind, Map<string, Row>>()
  #seen = new WeakMap<Row, unknown>()
  #channel = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel(trying ? db.TRIAL : db.REAL)
  /** Collects what a group of changes replaced, to undo them together. */
  #before: Map<string, Row | undefined> | undefined
  #saving: Promise<void> = Promise.resolve()
  #unsaved = new Map<string, db.Stored>()
  /** What is deleted here stays on the others. */
  collects = $state(load('collects', false))
  /** Which way things go between this device and the others. */
  way = $state<Way>(load('way', 'both'))
  /** The tabs this device carries along. Without it, all of them. */
  #carried = $state.raw<string[] | undefined>(load('tabs', undefined))
  /** How far any other device has read the changes of this one. */
  #sent = 0

  async open() {
    try {
      let me = load<Me | null>('me', null)
      if (!me) {
        me = { id: newId().slice(-8), name: deviceName(), epoch: newId() }
        save('me', me)
      }
      this.me = me
      this.#hlc = new Hlc(me.id)
      const sent = load<{ epoch: string; rev: number } | null>('sent', null)
      if (sent?.epoch === me.epoch) this.#sent = sent.rev
      const stale = new Set<string>()
      for (const r of await db.allRows()) {
        // Left over if the app was closed while it was told to take everything again.
        if (r.row.stub && this.way !== 'send') {
          stale.add(r.id)
          continue
        }
        this.#set(r)
        this.#rev = Math.max(this.#rev, r.rev)
        this.#hlc.see(latest(r.row))
      }
      if (stale.size) await db.forgetRows(stale)
      addEventListener('storage', (e) => e.key === 'time-it:way' && location.reload())
      if (!this.#rows.has('tracker:sleep')) this.#seed()
      if (this.#channel) this.#channel.onmessage = (e: MessageEvent<db.Stored[]>) => this.#hear(e.data)
      if (!trying) {
        const arriving = await db.getLocal<Row[] | { rows: Row[]; hid: string[] }>('arriving')
        if (arriving) {
          const { rows, hid } = Array.isArray(arriving) ? { rows: arriving, hid: [] } : arriving
          await this.take(rows, 'trial')
          this.#hide(hid)
          await db.putLocal('arriving', undefined)
          void db.erase(db.TRIAL).catch(() => {})
        }
      }
      this.#tell()
      this.ready = true
      this.#empty()
      void this.sweep()
      this.#tidySoon()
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

  #touched = new Set<Kind>()
  #set(s: db.Stored) {
    const { row } = s
    this.#rows.set(s.id, s)
    let rows = this.#byKind.get(row.kind)
    if (!rows) this.#byKind.set(row.kind, (rows = new Map()))
    const old = rows.get(s.id)
    if (shown(s)) rows.set(s.id, row)
    else rows.delete(s.id)
    this.#touched.add(row.kind)
    if (this.ready && (row.kind === 'note' || row.kind === 'span') && [old, row].some((r) => r && alive(r) && this.#isOld(r))) this.#oldChanged = true
  }
  #told = 0
  #telling: ReturnType<typeof setTimeout> | undefined
  /** Years of notes arrive in many parts. Working everything out again after each would take longer than sending them. */
  #tellSoon() {
    if (Date.now() - this.#told > 500) return this.#tell()
    this.#telling ??= setTimeout(() => this.#tell(), 500)
  }
  /** After any number of changes. */
  #tell() {
    clearTimeout(this.#telling)
    this.#telling = undefined
    this.#told = Date.now()
    for (const k of this.#touched) this.#changed[k] = (this.#changed[k] ?? 0) + 1
    this.#touched.clear()
    if (this.#oldChanged) this.#oldVersion++
    this.#oldChanged = false
    this.#version++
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
    void this.#changed[kind]
    return Array.from(this.#byKind.get(kind)?.values() ?? [], (row) => this.#value<K>(row))
  }
  get<K extends Kind>(kind: K, id: string): Rows[K] | undefined {
    void this.#changed[kind]
    const s = this.#rows.get(`${kind}:${id}`)
    return shown(s) ? this.#value<K>(s.row) : undefined
  }

  put<K extends Kind>(kind: K, id: string, fields: Partial<Omit<Rows[K], 'id'>>): string {
    const key = `${kind}:${id}`
    const was = this.#rows.get(key)
    // What was put away here begins anew, like what was deleted.
    const old = was?.row.stub ? undefined : was?.hid && alive(was.row) ? gone(was.row, was.hid) : was?.row
    if (this.#before && !this.#before.has(key)) this.#before.set(key, old)
    // A new tab is wanted where it was made.
    if (kind === 'board' && !shown(was)) this.carry(id, true)
    this.#keep([// Components hand in reactive objects, which can be neither stored nor sent.
      write(old, kind, key, $state.snapshot(fields) as Record<string, unknown>, this.#hlc.stamp(), Date.now())])
    return id
  }
  /** Changes something about a row that is no change for a person, so one that was put away here stays away. */
  amend<K extends Kind>(kind: K, id: string, fields: Partial<Omit<Rows[K], 'id'>>) {
    const s = this.#rows.get(`${kind}:${id}`)
    if (s && alive(s.row) && !s.row.stub) this.#keep([write(s.row, kind, s.id, fields as Record<string, unknown>, this.#hlc.stamp())], { hidden: true })
  }
  /** What other devices have or will get, also if it was put away here. */
  shared<K extends Kind>(kind: K): Rows[K][] {
    void this.#changed[kind]
    return [...this.#rows.values()].filter((s) => s.row.kind === kind && alive(s.row) && !s.row.stub && !s.own).map((s) => this.#value<K>(s.row))
  }
  /** Many at once, for good, as one change and one transaction. Returns how to take it back. */
  drop(list: { kind: Kind; id: string }[]): () => void {
    const before = new Map<string, Row | undefined>()
    for (const { kind, id } of list) {
      const old = this.#rows.get(`${kind}:${id}`)
      if (shown(old)) before.set(old.id, old.row)
    }
    this.#keep([...before.values()].map((row) => gone(row!, this.#hlc.stamp())))
    return this.#undo(before)
  }
  /** What a person deletes. It can be brought back for a while, and on a device that only collects, others keep it. */
  delete(kind: Kind, id: string) {
    this.#out(kind, id, (row) => (this.collects || this.way !== 'both' ? this.#hide([row.id]) : this.#keep([binned(row, this.#hlc.stamp())])))
  }
  /** What the app itself no longer needs, such as an entry that was sorted again. Everywhere, and for good. */
  remove(kind: Kind, id: string) {
    this.#out(kind, id, (row) => this.#keep([gone(row, this.#hlc.stamp())]))
  }
  #out(kind: Kind, id: string, how: (row: Row) => unknown) {
    const key = `${kind}:${id}`
    const s = this.#rows.get(key)
    if (!shown(s)) return
    const old = s.row
    if (this.#before && !this.#before.has(key)) this.#before.set(key, old)
    how(old)
    // Its pictures and recordings go with it. The files follow a little later, when it can no longer be undone.
    const media = kind === 'note' || kind === 'said' ? ((old.f.media as string[] | undefined) ?? []) : []
    if (media.length) this.sweepSoon()
    for (const m of media) if (![...this.all('note'), ...this.all('said')].some((n) => n.media?.includes(m))) this.#out('media', m, how)
  }
  /** Puts rows away on this device. They stay as they are, so syncing goes on as if nothing had happened. */
  #hide(ids: string[]) {
    const hid = this.#hlc.stamp()
    const stored = ids.flatMap((id): db.Stored[] => {
      const s = this.#rows.get(id)
      return shown(s) ? [{ ...s, rev: ++this.#rev, hid, ...(s.own || (s.first ?? s.rev) > this.#sent ? { own: true } : {}) }] : []
    })
    for (const s of stored) this.#set(s)
    return this.#write(stored)
  }
  /** Another device has everything up to here. */
  sentUpTo(rev: number) {
    if (rev > this.#sent) save('sent', { epoch: this.me.epoch, rev: (this.#sent = rev) })
  }
  setCollects(on: boolean) {
    save('collects', (this.collects = on))
  }
  /** What was held back until now goes out, and what was only known of is asked for again. */
  async setWay(way: Way) {
    const was = this.way
    save('way', (this.way = way))
    if (was === 'send') {
      const stubs = new Set([...this.#rows.values()].filter((s) => s.row.stub).map((s) => s.id))
      for (const id of stubs) this.#rows.delete(id)
      await this.saved()
      await db.forgetRows(stubs)
    }
    if (was === 'receive') this.#keep([...this.#rows.values()].filter((s) => s.own && !s.hid).map((s) => s.row))
    await this.saved()
  }
  carries = (id: string) => this.#carried?.includes(id) ?? true
  /** `undefined` for all of them, also those to come. */
  setCarried(ids: string[] | undefined) {
    save('tabs', (this.#carried = ids))
  }
  carry(id: string, on: boolean) {
    if (this.carries(id) === on) return
    const now = this.#carried ?? this.allBoards.map((b) => b.id)
    this.setCarried(on ? [...now, id] : now.filter((x) => x !== id))
  }
  /** Whether it is only put away here, and others still have it. */
  keptElsewhere = (kind: Kind, id: string) => {
    const s = this.#rows.get(`${kind}:${id}`)
    return !!s?.hid && !s.own
  }

  /** What was deleted and can still be brought back, the latest first. */
  deleted = $derived.by((): Deleted[] => {
    void this.#version
    const out: Deleted[] = []
    for (const { id, row, hid, own } of this.#rows.values()) {
      const at = row.del ?? hid
      if (!at || !(hid ? Object.keys(row.t).length : held(row)) || tooOld(at)) continue
      out.push({ kind: row.kind, id: id.slice(row.kind.length + 1), at: stampMs(at), value: this.#value(row), ...(hid ? { hid: own ? 'own' : 'kept' } : {}) })
    }
    return out.sort((a, b) => b.at - a.at)
  })
  /** As it was last, on every device. Returns how to take that back. */
  restore(list: { kind: Kind; id: string }[]): () => void {
    const was: db.Stored[] = []
    const rows: Row[] = []
    for (const { kind, id } of list) {
      const s = this.#rows.get(`${kind}:${id}`)
      if (!s || shown(s)) continue
      if (!s.hid && !held(s.row)) continue
      was.push(s)
      // What was only put away here never was deleted for the others.
      rows.push(s.hid ? s.row : write(s.row, kind, s.id, s.row.f, this.#hlc.stamp(), s.row.made))
    }
    this.#keep(rows)
    return () => {
      this.#hide(was.flatMap((s) => (s.hid ? [s.id] : [])))
      this.#keep(was.flatMap((s) => { const now = this.#rows.get(s.id); return !s.hid && shown(now) ? [binned(now.row, this.#hlc.stamp())] : [] }))
    }
  }
  /** For good, on every device. What no other device ever had is not mentioned to any. */
  wipe(list: { kind: Kind; id: string }[]) {
    const some = list.flatMap(({ kind, id }) => this.#rows.get(`${kind}:${id}`) ?? []).filter((s) => !shown(s))
    this.#keep(some.filter((s) => s.own).map((s) => gone(s.row, this.#hlc.stamp())), { hidden: true })
    this.#keep(some.filter((s) => !s.own).map((s) => gone(s.row, this.#hlc.stamp())))
    this.sweepSoon()
  }
  /** Lets go of what was deleted too long ago. Each device does so by itself, so there is nothing to tell the others. */
  #empty() {
    const old = [...this.#rows.values()].filter((s) => (s.own && s.hid ? Object.keys(s.row.t).length && tooOld(s.hid) : held(s.row) && tooOld(s.row.del!)))
    const stored = old.map((s): db.Stored => ({ ...s, row: bare(s.row.del ? s.row : { ...s.row, del: s.hid! }) }))
    for (const s of stored) this.#set(s)
    return this.#write(stored)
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
    return this.#undo(before)
  }
  #undo(before: Map<string, Row | undefined>) {
    return () => {
      const rows: Row[] = []
      for (const [key, old] of before) {
        const now = this.#rows.get(key)?.row
        if (!now) continue
        if (!old || !alive(old)) rows.push(gone(now, this.#hlc.stamp()))
        else {
          const fields = Object.fromEntries([...new Set([...Object.keys(now.f), ...Object.keys(old.f)])].map((k) => [k, old.f[k]]))
          // Taking a deletion back does not make it younger.
          rows.push(write(now, now.kind, key, fields, this.#hlc.stamp(), old.made))
        }
      }
      this.#keep(rows)
    }
  }

  #keep(rows: Row[], { from, incoming, hidden = false }: { from?: string; incoming?: Row[]; /** What was put away here stays away. */ hidden?: boolean } = {}) {
    const stored = rows.map((row, i) => {
      const old = this.#rows.get(row.id)
      const other = from !== undefined && from !== 'file' && from !== 'trial'
      // What came from a device in exactly this form need not go back to it.
      const same = from !== undefined && incoming && JSON.stringify(row) === JSON.stringify(incoming[i])
      const s: db.Stored = { id: row.id, row, rev: ++this.#rev, ...(same ? { from } : {}), first: other ? 0 : (old?.first ?? old?.rev ?? this.#rev) }
      // Deleted by another device as well, it is no longer only put away.
      const away = hidden && old?.hid && (alive(row) || (old.own && !other))
      // On a device that only receives, what begins here stays here.
      const own = !other && !row.stub && (old?.own ? away || this.way === 'receive' : this.way === 'receive' && !old && !isAbout(row, this.me.id))
      if (away) s.hid = old.hid
      if (own) s.own = true
      this.#set(s)
      return s
    })
    return this.#write(stored, from !== undefined)
  }
  #write(stored: db.Stored[], soon = false) {
    if (!stored.length) return Promise.resolve()
    if (soon) this.#tellSoon()
    else this.#tell()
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
        this.#tidySoon()
      } catch (e) {
        this.failed = `Could not save: ${e instanceof Error ? e.message : e}`
      }
    }))
  }
  #tidying: ReturnType<typeof setTimeout> | undefined
  #tidySoon() {
    clearTimeout(this.#tidying)
    // If it fails, or the app is closed before, everything is still there and the next start does it.
    this.#tidying = setTimeout(() => void db.tidy().catch(() => {}), 2000)
  }
  /** Resolves when everything so far is written down. */
  saved = () => this.#saving

  /** Another tab changed something and has saved it already. */
  #hear(list: db.Stored[]) {
    for (const s of list) {
      const old = this.#rows.get(s.id)
      const row = old?.row.stub || s.row.stub ? (!old || s.rev > old.rev ? s.row : old.row) : merge(old?.row, s.row)
      this.#hlc.see(latest(s.row))
      this.#rev = Math.max(this.#rev, s.rev)
      if (row !== old?.row || (s.rev > old.rev && (s.hid !== old.hid || s.own !== old.own))) this.#set({ ...s, row })
    }
    this.#tellSoon()
  }

  /** Rows from another device or a file. */
  async take(rows: Row[], from: string) {
    const changed: Row[] = []
    const incoming: Row[] = []
    for (const r of rows) {
      this.#hlc.see(latest(r))
      const here = this.#rows.get(r.id)?.row
      if (r.stub) continue
      const old = here?.stub ? undefined : here
      if (this.way === 'send' && from !== 'file' && from !== 'trial' && !comes(r, (id) => { const x = this.#rows.get(id)?.row; return !!x && !x.stub })) {
        const stub = stubFor(r, here)
        if (stub) {
          changed.push(stub)
          incoming.push(stub)
        }
        continue
      }
      const row = merge(old, r)
      // Another device has it after all. So it can be told what becomes of it.
      if (row !== old || (from !== 'file' && from !== 'trial' && this.#rows.get(r.id)?.own)) {
        changed.push(row)
        incoming.push(r)
      }
    }
    await this.#keep(changed, { from, incoming, hidden: true })
    return changed.length
  }
  changes(rev: number, except = '') {
    const rows = [...this.#rows.values()].filter((s) => s.rev > rev && !s.own && (!except || s.from !== except)).sort((a, b) => a.rev - b.rev)
    // The starting set is on every device already.
    return { rows: rows.map((s) => bare(s.row)).filter((r) => latest(r) !== SEED), rev: this.#rev }
  }
  raw = (id: string) => { const s = this.#rows.get(id); return s?.row.stub ? undefined : s }
  /** Also what every device begins with. Without what was deleted. */
  everything = (): Row[] => [...this.#rows.values()].filter(shown).map((s) => s.row)
  /**
   * When something was really written down, whatever time it says it was, and when it was last changed. By the clock of
   * the device, which the time machine in the Lab does not move.
   */
  trace(kind: 'note' | 'span', id: string): { made: number; sure: boolean; changed: number } | undefined {
    void this.#changed[kind]
    const s = this.#rows.get(`${kind}:${id}`)
    const own = shown(s) ? madeOf(s.row) : undefined
    if (!s || !own) return
    const { row } = s
    // What was said is older than what was sorted out of it, which may have been done again since.
    const said = typeof row.f.said === 'string' ? this.#rows.get(`said:${row.f.said}`)?.row : undefined
    const before = said && alive(said) ? madeOf(said) : undefined
    const first = before && before.at < own.at ? before : own
    return { made: first.at, sure: first.sure, changed: stampMs(latest(row)) }
  }
  /** Removes files whose entry is gone for good, and leftovers that never became part of one. */
  async sweep() {
    for (const id of await db.blobIds()) {
      const s = this.#rows.get(`media:${id}`)
      // A file can arrive from another device before the entry it belongs to, so it is given time.
      const over = s && (s.hid && alive(s.row) ? tooOld(s.hid) && (s.row.f.on as string[] | undefined)?.some((d) => d !== this.me.id) : !alive(s.row) && !held(s.row))
      if (s ? over : ((await db.getBlob(id))?.at ?? 0) < Date.now() - 14 * 86_400_000) await db.dropBlob(id)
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
  #trackers: Tracker[] = []
  trackers = $derived.by(() => {
    const list = this.all('tracker').sort((a, b) => a.label.localeCompare(b.label))
    // The same list if nothing changed, so that nothing is worked out again because of it.
    if (list.length !== this.#trackers.length || list.some((t, i) => t !== this.#trackers[i])) this.#trackers = list
    return this.#trackers
  })
  byTag = $derived(new Map(this.trackers.map((t) => [t.tag, t])))
  /** The cards behind contexts, and behind an @. */
  contexts = $derived(this.all('context'))
  nouns = $derived(this.all('noun'))
  allBoards = $derived(this.all('board').sort((a, b) => a.order - b.order))
  /** Those this device carries along. One has to be there, whatever became of the others. */
  boards = $derived.by(() => {
    const some = this.allBoards.filter((b) => this.carries(b.id))
    return some.length ? some : this.allBoards
  })
  settings: Settings = $derived({ ...settingDefaults, ...Object.fromEntries(this.all('setting').map((s: Setting) => [s.id, s.value])) })

  /**
   * What is older than this hardly ever changes, so it is worked out once. With years of notes, that is the
   * difference between a tap that feels immediate and one that takes a second on a phone.
   */
  readonly #edge = clock.now() - 40 * DAY
  #oldVersion = $state(0)
  #oldChanged = false
  #isOld = (r: Row) => (r.kind === 'note' ? (r.f.at as number) : ((r.f.end as number | undefined) ?? Infinity)) < this.#edge
  #part(old: boolean) {
    const pick = <K extends 'note' | 'span'>(kind: K) => {
      const out: Rows[K][] = []
      for (const row of this.#byKind.get(kind)?.values() ?? []) if (this.#isOld(row) === old) out.push(this.#value<K>(row))
      return out
    }
    return [pick('note'), pick('span')] as const
  }
  #calendar(now: number) {
    const { dayStart, bySleep } = this.settings
    return new Days(dayStart, bySleep ? this.all('span').filter((s) => s.tag === 'sleep') : undefined, now)
  }
  #old = $derived.by(() => {
    void this.#oldVersion
    const { trackers, settings } = this
    return untrack(() => {
      const now = clock.now()
      return new Index(...this.#part(true), trackers, now, settings.dayStart, settings.bySleep, { calendar: this.#calendar(now) })
    })
  })
  ix = $derived.by(() => {
    void [this.#changed.note, this.#changed.span]
    const now = Math.max(clock.minute, clock.now())
    return new Index(...this.#part(false), this.trackers, now, this.settings.dayStart, this.settings.bySleep, { calendar: this.#calendar(now), before: this.#old, cards: this.contexts, nouns: this.nouns })
  })
  /** The end of what there is, if nothing was added for a month. After an import, that can be years ago. */
  until = $derived.by(() => {
    const { notes, spans } = this.ix
    const last = Math.max(notes.at(-1)?.at ?? 0, ...spans.slice(-50).map((s) => s.end ?? Infinity))
    return last && last < untrack(() => clock.now()) - 30 * DAY ? last : undefined
  })
  /**
   * The last months only. People change, and so should what is said about them. It also keeps the work the same
   * after ten years, and it is not repeated every minute like the index above.
   */
  past = $derived.by(() => {
    void this.today
    const now = Math.min(untrack(() => clock.now()), this.until ?? Infinity)
    const from = now - 170 * DAY
    return new Index(this.all('note').filter((n) => n.at >= from), this.all('span').filter((s) => (s.end ?? now) >= from), this.trackers, now, this.settings.dayStart, this.settings.bySleep, { mentions: untrack(() => this.ix.mentions), cards: this.contexts, nouns: this.nouns })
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
      takesAfter(this.byTag, tag) ?? {
        id: tag, tag, label: labelOf(tag), emoji: '•', colour: 'blue',
        type: this.ix.of(tag).some((s) => s.span) ? 'timer' : this.ix.unit(tag) ? 'value' : 'tick', ...(this.ix.unit(tag) ? { unit: this.ix.unit(tag) } : {}),
      }
    )
  }
}

function deviceName(): string {
  const ua = navigator.userAgent
  return /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows PC' : /Linux/.test(ua) ? 'Linux PC' : 'This device'
}

export const store = new Store()
