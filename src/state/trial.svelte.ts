import { arrive } from '../core/arrive'
import { Index } from '../core/index'
import { check, migrate, type Plan, type Study } from '../core/migrate'
import { patterns, type Outcome } from '../core/patterns'
import { alive, gone, Hlc, latest, write, type Row } from '../core/rows'
import type { Board, Kind, Rows } from '../core/types'
import * as db from '../platform/db'
import { save } from '../platform/local'
import { trying } from '../platform/space'
import { clock } from './clock.svelte'
import { store } from './store.svelte'

const reload = (hash: string) => {
  location.hash = hash
  location.reload()
}
/** All windows show the same space. */
addEventListener('storage', (e) => e.key === 'time-it:space' && location.reload())

/** Makes a copy of the person's data, brings the import into it, and goes there. */
export async function begin(s: Study, plan: Plan, file: string) {
  await store.saved()
  const result = migrate(s, plan)
  const { dayStart, bySleep } = store.settings
  const last = s.backup.logs.at(-1)?.at ?? clock.now()
  const differences = check(result, new Index(result.notes, result.spans, result.trackers.map((t) => ({ ...t, id: t.tag })), last, dayStart, bySleep, { asWritten: true }))
  const shapes = patterns(s, result)
  const { logs, ...backup } = s.backup
  const outcome: Outcome = {
    plan, seen: s.seen, backup, logs: { n: logs.length, first: logs[0]?.at ?? 0, last }, notes: result.notes.length, spans: result.spans.length,
    lengths: result.lengths, renamed: result.renamed, differences, patterns: shapes.slice(0, 300), rare: Math.max(0, shapes.length - 300),
  }

  const rows = new Map((await db.allRows(db.REAL)).map((r) => [r.id, r]))
  const hlc = new Hlc(store.me.id)
  let rev = 0
  for (const r of rows.values()) {
    hlc.see(latest(r.row))
    rev = Math.max(rev, r.rev)
  }
  const all = <K extends Kind>(kind: K): Rows[K][] => [...rows.values()].filter(({ row }) => row.kind === kind && alive(row)).map(({ row }) => ({ ...row.f, id: row.id.slice(kind.length + 1) }) as unknown as Rows[K])
  const { write: changes, drop } = arrive(result, {
    notes: all('note'), spans: all('span'), trackers: all('tracker'), tiles: all('board').find((b: Board) => b.id === 'main')?.tiles ?? [], has: (kind, id) => rows.has(`${kind}:${id}`),
  })
  const put = (row: Row) => rows.set(row.id, { id: row.id, row, rev: ++rev })
  for (const { kind, id, fields } of changes) put(write(rows.get(`${kind}:${id}`)?.row, kind, `${kind}:${id}`, fields as Record<string, unknown>, hlc.stamp(), Date.now()))
  for (const { kind, id } of drop) put(gone(rows.get(`${kind}:${id}`)!.row, hlc.stamp()))

  await db.erase(db.TRIAL)
  await db.tidy([...rows.values()], db.TRIAL)
  await db.putLocal('outcome', outcome, db.TRIAL)
  await db.putLocal('file', file, db.TRIAL)
  save('space', 'trial')
  reload('#/more/nomie')
}

export const outcome = () => (trying ? db.getLocal<Outcome>('outcome') : Promise.resolve(undefined))
export const file = () => db.getLocal<string>('file', db.TRIAL)

/** Everything in the trial becomes the person's own, including what they did in it. */
export async function keep() {
  await store.saved()
  for (const id of await db.blobIds()) await db.putBlob((await db.getBlob(id))!, db.REAL)
  // Left where the real store finds it when it opens. If that is interrupted, it finds it again the next time.
  await db.putLocal('arriving', (await db.allRows()).map((r) => r.row), db.REAL)
  save('space', undefined)
  reload('#/now')
}
export async function throwAway() {
  await store.saved()
  save('space', undefined)
  await db.erase(db.TRIAL).catch(() => {})
  reload('#/more/nomie')
}
/** What the person did in the trial, besides the import. */
export const added = () => {
  const since = store.all('note').filter((n) => !n.by).length + store.all('span').filter((s) => !s.by).length
  return since
}
