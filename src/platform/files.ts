import { readMarkdown, toCsv, toLogs, toMarkdown, type Part } from '../core/export'
import type { demo } from '../core/demo'
import { newId } from '../core/id'
import { sha256, text, utf8 } from '../core/crypto'
import { fromPlain, isPlain, newsIn, pathOf, PlainError, toPlain } from '../core/plain'
import { fromZip, isZip, toZip } from '../core/zipfile'
import type { Note, Span } from '../core/types'
import { copies } from '../state/copies.svelte'
import { store } from '../state/store.svelte'
import { blobIds, getBlob, putBlob } from './db'
import { shareFile } from './device.svelte'

type Loose = ReturnType<typeof demo>

/** Adds notes and spans that have no ids yet. Large imports are one step, so one undo. */
export function bring(data: Loose, by: string): () => void {
  return store.step(() => {
    for (const { notes, ...span } of data.spans) {
      const id = newId(span.start)
      store.put('span', id, { ...span, by } as Partial<Omit<Span, 'id'>>)
      for (const n of notes) store.put('note', newId(n.at), { ...n, span: id, by })
    }
    for (const n of data.notes) store.put('note', newId(n.at), { ...n, by } as Partial<Omit<Note, 'id'>>)
  })
}

export function importMarkdown(files: { name: string; text: string }[]): { undo: () => void; text: string } {
  const all: Loose = { notes: [], spans: [] }
  let days = 0
  for (const f of files) {
    // One file can hold many days, each starting with its own header.
    for (const part of f.text.split(/(?=^---\ndate: )/m)) {
      const day = /^date: (\d{4}-\d\d-\d\d)$/m.exec(part)?.[1] ?? /(\d{4}-\d\d-\d\d)/.exec(f.name)?.[1]
      if (!day || !part.trim()) continue
      const r = readMarkdown(day, part)
      all.notes.push(...r.notes)
      all.spans.push(...(r.spans as Loose['spans']))
      days++
    }
  }
  return { undo: bring(all, 'import'), text: `${days} days` }
}

export async function exportMarkdown() {
  const files = toMarkdown(store.ix)
  await shareFile(new File([[...files.values()].join('\n')], 'time-it.md', { type: 'text/markdown' }))
  return files.size
}
export const exportCsv = (only?: Part, logs = false) => shareFile(new File(['\uFEFF', (logs ? toLogs : toCsv)(store.ix, only)], logs ? 'time-it-logs.csv' : 'time-it-days.csv', { type: 'text/csv' }))

/** Everything, for any program to read. With recordings or pictures it is a zip, with the same file in it. */
export async function exportPlain(): Promise<{ missing: number; done: boolean }> {
  const here = new Set(await blobIds())
  const media = store.all('media')
  const have = new Set(media.filter((m) => here.has(m.id)).map((m) => m.id))
  const json = utf8(JSON.stringify(toPlain(store.everything(), Date.now(), have)))
  let how
  if (!have.size) how = await shareFile(new File([json], 'time-it.json', { type: 'application/json' }))
  else {
    const files = []
    for (const m of media) {
      const b = have.has(m.id) && (await getBlob(m.id))
      if (b) files.push({ name: pathOf(m.id, m.type), data: new Uint8Array(b.data), stored: true })
    }
    how = await shareFile(new File([await toZip([{ name: 'time-it.json', data: json }, ...files])], 'time-it.zip', { type: 'application/zip' }))
  }
  const done = how !== 'stopped'
  if (done) copies.made()
  return { missing: media.length - have.size, done }
}

/** A `.json` or `.zip` as above. Nothing is changed unless all of it could be read. */
export async function importPlain(file: Blob): Promise<{ rows: number; media: number; deleted: number; bad: number }> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const zip = isZip(bytes) ? await fromZip(bytes) : undefined
  // Some systems add a folder around everything, or files of their own.
  const at = zip && [...zip.keys()].filter((n) => /(^|\/)time-it\.json$/.test(n)).sort((a, b) => a.length - b.length)[0]
  if (zip && at === undefined) throw new PlainError('There is no time-it.json in this zip.')
  let data: unknown
  try {
    data = JSON.parse(text(zip ? await zip.get(at!)!() : bytes))
  } catch {
    throw new PlainError('This file ends too early or is damaged.')
  }
  if (!isPlain(data)) throw new PlainError('This is not a Time It file. For a backup of Nomie, use “From Nomie”.')
  const { rows, files, bad } = fromPlain(data, Date.now())
  const here = new Set(await blobIds())
  const blobs = []
  let broken = 0
  for (const f of files) {
    const get = zip?.get(at!.replace(/time-it\.json$/, '') + f.file)
    if (!get || here.has(f.id)) continue
    const data = await get()
    // The id is the hash of the contents, so nothing damaged or swapped gets in.
    if ((await sha256(data)) === f.id) blobs.push({ id: f.id, type: f.type, data: data.buffer })
    else broken++
  }
  const news = newsIn(rows, (id) => store.raw(id)?.row)
  for (const b of blobs) if (!store.raw(`media:${b.id}`)?.row.del) await putBlob(b)
  await store.take(news.rows, 'file')
  await store.saved()
  return { rows: news.rows.length, media: blobs.length, deleted: news.deleted, bad: bad + broken }
}
