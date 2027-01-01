import jsQR from 'jsqr'
import { describe, expect, it } from 'vitest'
import { pack, unpack } from '../../src/core/bundle'
import { sha256, utf8 } from '../../src/core/crypto'
import { readMarkdown, toCsv, toLogs, toMarkdown } from '../../src/core/export'
import { toCalendar } from '../../src/core/ics'
import { Index } from '../../src/core/index'
import { qr } from '../../src/core/qr'
import { Hlc, write } from '../../src/core/rows'
import { HOUR } from '../../src/core/time'
import { demoIndex, trackers } from './made-up'

describe('Markdown', () => {
  it('comes back the way it went out', () => {
    const ix = demoIndex(40, 3)
    const back = [...toMarkdown(ix)].map(([day, md]) => readMarkdown(day, md))
    const notes = back.flatMap((d) => d.notes)
    const spans = back.flatMap((d) => d.spans)
    const minute = (ms: number) => Math.floor(ms / 60_000)
    const key = (n: { at: number; text: string }) => `${minute(n.at)} ${n.text}`
    expect(notes.map(key).sort()).toEqual(ix.notes.filter((n) => !n.span).map(key).sort())
    const span = (s: { tag: string; start: number; end?: number }) => `${s.tag} ${minute(s.start)} ${s.end && minute(s.end)}`
    expect(spans.map(span).sort()).toEqual(ix.spans.map(span).sort())
    expect(spans.flatMap((s) => s.notes).map((n) => `${key(n)} ${n.mark}`).sort()).toEqual(ix.notes.filter((n) => n.span).map((n) => `${key(n)} ${n.mark}`).sort())
  })
  it('keeps several lines, attachments and running stopwatches', () => {
    const at = new Date('2026-05-01T10:00').getTime()
    const id = 'a'.repeat(64)
    const ix = new Index([{ id: '1', at, off: 120, text: 'One\ntwo', media: [id] }], [{ id: 's', tag: 'focus', start: at, off: 120 }], trackers, at + HOUR)
    const [[day, md]] = [...toMarkdown(ix)]
    expect(readMarkdown(day, md)).toMatchObject({ notes: [{ text: 'One\ntwo', media: [id] }], spans: [{ tag: 'focus', start: at }] })
    expect(readMarkdown(day, md).spans[0].end).toBeUndefined()
  })
})

it('CSV keeps spreadsheets from running notes as formulas', () => {
  const at = new Date('2026-05-01T10:00').getTime()
  const csv = toCsv(new Index([{ id: '1', at, off: 120, text: '#coffee(2)' }], [], trackers, at))
  expect(csv).toBe('date,coffee\r\n2026-05-01,2\r\n')
})

it('a nudge becomes a repeating calendar entry', () => {
  const ics = toCalendar([{ id: 'n', text: 'Wind down, no screens; tea?', when: { kind: 'clock', minute: 1365 }, since: 0, log: {} }], 'https://example.com/#/now', Date.parse('2026-05-01T08:00:00Z'))
  expect(ics).toContain('DTSTART:20260501T224500\r\n')
  expect(ics).toContain('SUMMARY:Wind down\\, no screens\\; tea?\r\n')
  for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
})

describe('encrypted files', () => {
  const stamp = new Hlc('a').stamp()
  const rows = [write(undefined, 'note', 'n1', { text: 'A secret #mood(2)', at: 1 }, stamp)]
  it('open with the passphrase and nothing else', async () => {
    const data = utf8('sound')
    const file = await pack({ device: 'a', name: 'Phone', rows, media: [{ id: await sha256(data), type: 'audio/mp4', data }] }, 'five easy words', 1000)
    expect(new TextDecoder().decode(file)).not.toContain('secret')
    const back = await unpack(file, 'five easy words', 1000)
    expect(back.rows).toEqual(rows)
    expect(back.media[0].data).toEqual(data)
    await expect(unpack(file, 'wrong', 1000)).rejects.toThrow('Wrong passphrase')
    await expect(unpack(file.slice(0, -3), 'five easy words', 1000)).rejects.toThrow('incomplete')
    file[file.length - 1] ^= 1
    await expect(unpack(file, 'five easy words', 1000)).rejects.toThrow()
    await expect(unpack(utf8('hello there, not a file'), 'x', 1000)).rejects.toThrow('not a Time It file')
  })
})

it('QR codes can be read back, at every size', () => {
  for (const n of [1, 17, 18, 60, 107, 150, 230, 271, 400, 600, 900, 1200]) {
    const text = 'https://example.com/#/pair/'.slice(0, n).padEnd(n, 'aZ9-_')
    const m = qr(new TextEncoder().encode(text))
    const scale = 4
    const size = (m.length + 8) * scale
    const image = new Uint8ClampedArray(size * size * 4).fill(255)
    m.forEach((row, y) => row.forEach((on, x) => {
      if (on) for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) image.fill(0, (((y + 4) * scale + dy) * size + (x + 4) * scale + dx) * 4, (((y + 4) * scale + dy) * size + (x + 4) * scale + dx) * 4 + 3)
    }))
    expect(jsQR(image, size, size)?.data, `${n} bytes`).toBe(text)
  }
})

it('a table with a row for each time, of some days and some things', () => {
  const at = new Date('2026-05-01T10:00').getTime()
  const off = -new Date(at).getTimezoneOffset()
  const ix = new Index([
    { id: '1', at, off, text: '#coffee(2) with @sam', place: { lat: 1.5, lng: 2 } }, { id: '2', at: at + HOUR, off, text: 'Only words, "quoted"' }, { id: '3', at: at + 48 * HOUR, off, text: '#coffee' },
  ], [{ id: 's', tag: 'focus', start: at - HOUR, off, end: at + HOUR / 2, endOff: off }], trackers, at + 72 * HOUR)
  const rows = toLogs(ix).trim().split('\r\n')
  expect(rows[0]).toBe('date,time,utc_offset,what,name,value,unit,low,high,started,ended,text,people,contexts,worked_out,latitude,longitude,place,id')
  expect(rows.slice(1).map((r) => r.split(',').filter((_, i) => i !== 2).slice(0, 5).join(','))).toEqual(['2026-05-01,10:00,coffee,Coffee,2', '2026-05-01,10:30,focus,Focus,1.5', '2026-05-01,11:00,,,', '2026-05-03,10:00,coffee,Coffee,1'])
  expect(rows[1]).toContain(',sam,')
  expect(rows[2]).toContain(',h,,,2026-05-01 09:00,2026-05-01 10:30,')
  expect(rows[3]).toContain('"Only words, ""quoted"""')
  expect(toLogs(ix, { until: '2026-05-02', tags: ['coffee'] }).trim().split('\r\n')).toHaveLength(2)
  expect(toCsv(ix, { from: '2026-05-02', tags: ['coffee'] })).toBe('date,coffee\r\n2026-05-03,1\r\n')
})
