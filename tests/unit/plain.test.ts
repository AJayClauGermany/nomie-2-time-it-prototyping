import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { arrive } from '../../src/core/arrive'
import { utf8 } from '../../src/core/crypto'
import { migrate, study } from '../../src/core/migrate'
import { readNomie } from '../../src/core/nomie'
import { fromPlain, newsIn, pathOf, PlainError, toPlain, type Plain } from '../../src/core/plain'
import { gone, Hlc, isRow, merge, slim, write, type Row } from '../../src/core/rows'
import type { Kind } from '../../src/core/types'
import { fromZip, toZip } from '../../src/core/zipfile'
import { years } from '../nomie-years'

const NOW = Date.parse('2026-06-15T20:00:00Z')
let now = NOW
const hlc = new Hlc('phone', () => now)
const row = (kind: Kind, id: string, fields: Record<string, unknown>, at = NOW) => ((now = at), write(undefined, kind, `${kind}:${id}`, fields, hlc.stamp(), at))
const through = (rows: Row[], have?: Set<string>) => fromPlain(JSON.parse(JSON.stringify(toPlain(rows, NOW, have))), NOW)
const sha = 'ab'.repeat(32)

const evening = [
  row('note', 'n1', { at: NOW, off: 120, text: 'Dinner with @sam #mood(4)', place: { lat: 52.52, lng: 13.405, acc: 100, name: 'Home' }, media: [sha] }),
  row('span', 's1', { tag: 'run', start: NOW - 3_600_000, off: 120, end: NOW - 1_800_000, endOff: 120, about: 60_000 }),
  row('note', 'n2', { at: NOW - 2_700_000, off: 120, text: '#hill', span: 's1', mark: 'lap' }),
  row('media', sha, { type: 'audio/webm', bytes: 3, seconds: 12, from: 'phone', on: ['phone', 'laptop'] }),
  row('tracker', 'mood', { tag: 'mood', label: 'Mood', emoji: '🙂', colour: 'blue', type: 'range', min: 1, max: 5 }),
]

describe('one file with everything', () => {
  it('says what happened, when and where, in words anybody can read', () => {
    const file = toPlain(evening, NOW, new Set([sha]))
    expect(file.notes).toEqual([
      { id: 'n2', at: NOW - 2_700_000, off: 120, text: '#hill', span: 's1', mark: 'lap', written: NOW },
      { id: 'n1', at: NOW, off: 120, text: 'Dinner with @sam #mood(4)', place: { lat: 52.52, lng: 13.405, acc: 100, name: 'Home' }, media: [sha], written: NOW },
    ])
    expect(file.spans).toMatchObject([{ id: 's1', tag: 'run', start: NOW - 3_600_000, end: NOW - 1_800_000 }])
    expect(file.media).toEqual([{ id: sha, type: 'audio/webm', bytes: 3, seconds: 12, file: `media/${sha}.webm`, written: NOW }])
  })
  it('comes back as it was', () => {
    const back = through(evening, new Set([sha]))
    expect(back.bad).toBe(0)
    expect(back.files).toEqual([{ id: sha, type: 'audio/webm', file: pathOf(sha, 'audio/webm') }])
    expect(back.rows.every(isRow)).toBe(true)
    const by = new Map(back.rows.map((r) => [r.id, r]))
    for (const r of evening) {
      const { from: _, on: __, ...f } = r.f
      expect(by.get(r.id)).toMatchObject({ kind: r.kind, f, made: r.made })
      expect(Object.keys(by.get(r.id)!.f).toSorted()).toEqual(Object.keys(f).toSorted())
    }
  })
  it('leaves out what was deleted, code of plugins, and settings that allow something', () => {
    const file = toPlain([gone(evening[0], hlc.stamp()), row('plugin', 'p', { code: 'x', on: true }), row('setting', 'agents', { value: true }), row('setting', 'dayStart', { value: 5 })], NOW)
    expect(Object.keys(file)).toEqual(['timeit', 'created', 'settings'])
    expect(file.settings).toMatchObject([{ id: 'dayStart', value: 5 }])
  })
})

it('reads the example in the document', () => {
  const doc = readFileSync(new URL('../../docs/FORMAT.md', import.meta.url), 'utf8')
  const example = /```json\n([\s\S]*?)```/.exec(doc)![1].replaceAll('3f9a…', sha)
  const { rows, files, bad } = fromPlain(JSON.parse(example), NOW)
  expect([rows.length, files.length, bad]).toEqual([5, 1, 0])
})

describe('a file that something else wrote', () => {
  const read = (more: object) => fromPlain({ timeit: 1, created: NOW, ...more }, NOW)
  it('needs an id, a time and a text', () => {
    const { rows, bad } = read({ notes: [{ id: 'a', at: NOW, text: 'Hello #coffee' }] })
    expect(bad).toBe(0)
    // In Berlin, where the tests are, it is summer.
    expect(rows).toMatchObject([{ id: 'note:a', f: { at: NOW, off: 120, text: 'Hello #coffee' } }])
    expect(isRow(rows[0])).toBe(true)
  })
  it('loses only what cannot be read, and that is counted', () => {
    const { rows, bad } = read({
      notes: [{ id: 'a', at: 'noon', text: 'x' }, { id: 'b', at: NOW }, null, 7, { at: NOW, text: 'x' }, { id: 'c', at: 1e18, text: 'x' }, { id: 'd', at: NOW, text: 'fine' }],
      media: [{ id: '../../x', type: 'image/png', file: '../x' }], settings: [{ id: 'agents', value: true }], plugins: [{ id: 'p', code: 'x' }],
    })
    expect(rows.map((r) => r.id)).toEqual(['note:d'])
    expect(bad).toBe(8)
  })
  it.each([[{}, 'not a Time It file'], [[], 'not a Time It file'], [{ timeit: 2 }, 'newer version'], [{ timeit: 1, notes: {} }, 'not a list']])('is refused if it is %j', (x, why) => {
    expect(() => fromPlain(x, NOW)).toThrow(PlainError)
    expect(() => fromPlain(x, NOW)).toThrow(why)
  })
  it('cannot say that it was changed in the future', () => {
    const [r] = read({ notes: [{ id: 'a', at: NOW, text: 'x', changed: NOW * 2 }] }).rows
    const later = write(r, 'note', r.id, { text: 'y' }, new Hlc('phone', () => NOW + 5000).stamp())
    expect(merge(later, r).f.text).toBe('y')
  })
})

describe('bringing it in where something is already', () => {
  const [note] = evening
  const have = (r: Row) => (id: string) => (id === r.id ? r : undefined)
  const bring = (from: Row, to: Row) => newsIn(through([from]).rows, have(to))
  it('changes nothing the second time', () => {
    expect(newsIn(through(evening).rows, (id) => evening.find((r) => r.id === id))).toEqual({ rows: [], deleted: 0 })
  })
  it('takes the version that was changed last, whole', () => {
    now = NOW + 60_000
    const { place: _, ...rest } = note.f
    const newer = write(note, 'note', note.id, { ...rest, text: 'Dinner at home', place: undefined }, hlc.stamp())
    expect(bring(note, newer).rows).toEqual([])
    const file = fromPlain(toPlain([newer], NOW), NOW + 120_000).rows
    const [r] = newsIn(file, have(note)).rows
    const now2 = merge(note, r)
    expect(now2.f).toMatchObject({ text: 'Dinner at home', media: [sha] })
    expect(now2.f).not.toHaveProperty('place')
  })
  it('does not bring back what was deleted here', () => {
    expect(bring(note, gone(note, hlc.stamp()))).toEqual({ rows: [], deleted: 1 })
  })
})

it('keeps every note and stretch, whatever is in them', () => {
  const at = fc.integer({ min: 0, max: NOW })
  const off = fc.integer({ min: -720, max: 840 })
  const opt = { requiredKeys: ['at', 'off', 'text'] as ('at' | 'off' | 'text')[] }
  const notes = fc.record({ at, off, text: fc.string({ unit: 'grapheme' }), span: fc.string({ minLength: 1 }), mark: fc.constantFrom('lap', 'pause', 'end'), by: fc.string(), place: fc.record({ lat: fc.double({ min: -90, max: 90, noNaN: true }).map((x) => x || 0), lng: fc.double({ min: -180, max: 180, noNaN: true }).map((x) => x || 0) }) }, opt)
  fc.assert(fc.property(fc.array(notes, { maxLength: 8 }), (list) => {
    const rows = list.map((n, i) => row('note', `x${i}`, n))
    const back = through(rows)
    expect(back.bad).toBe(0)
    expect(new Map(back.rows.map((r) => [r.id, r.f]))).toEqual(new Map(rows.map((r) => [r.id, r.f])))
  }))
})

it('is smaller than the backup of Nomie it came from, and than what syncing needs', () => {
  const { json, logs } = years(1)
  const s = study(readNomie(json))
  const rows = arrive(migrate(s, s.plan), { notes: [], spans: [], trackers: [], tiles: [], has: () => false }).write.map((c) => row(c.kind, c.id, c.fields as Record<string, unknown>))
  const file: Plain = toPlain(rows, NOW)
  expect(file.notes!.length + file.spans!.length).toBeGreaterThan(logs * 0.9)
  const size = (x: string) => [x.length, gzipSync(x).length]
  const [plain, packed] = size(JSON.stringify(file))
  if (process.env.SHOW) console.log({ logs, entries: rows.length, nomie: size(json), rows: size(JSON.stringify(rows)), sent: size(JSON.stringify(rows.map(slim))), plain: [plain, packed] })
  expect(plain).toBeLessThan(size(json)[0] * 0.7)
  expect(plain).toBeLessThan(size(JSON.stringify(rows))[0] * 0.6)
  expect(through(rows).rows.length).toBe(rows.length)
})

describe('the zip around it', () => {
  const files = [{ name: 'time-it.json', data: utf8('{"timeit":1}'.repeat(50)) }, { name: 'media/ä.webm', data: new Uint8Array([1, 2, 3, 0, 255]), stored: true }, { name: 'empty', data: new Uint8Array(0) }]
  it('is read again', async () => {
    const back = await fromZip(await toZip(files))
    expect([...back.keys()]).toEqual(files.map((f) => f.name))
    for (const f of files) expect(await back.get(f.name)!()).toEqual(f.data)
  })
  it('is one that other programs can open, and the other way round', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'time-it-'))
    writeFileSync(join(dir, 'a.zip'), await toZip(files))
    const python = 'import sys,zipfile\na=zipfile.ZipFile(sys.argv[1]+"/a.zip")\nassert a.testzip() is None\nb=zipfile.ZipFile(sys.argv[1]+"/b.zip","w",zipfile.ZIP_DEFLATED)\n[b.writestr(n,a.read(n)) for n in a.namelist()]\nb.close()\nsys.stdout.buffer.write(open(sys.argv[1]+"/b.zip","rb").read())'
    const theirs = await fromZip(new Uint8Array(execFileSync('python3', ['-I', '-c', python, dir])))
    for (const f of files) expect(await theirs.get(f.name)!()).toEqual(f.data)
  })
  it('says so if it is damaged', async () => {
    const z = await toZip(files)
    await expect(fromZip(z.slice(0, -30))).rejects.toThrow('damaged')
    z[45] ^= 1
    await expect((await fromZip(z)).get('time-it.json')!()).rejects.toThrow('damaged')
  })
})
