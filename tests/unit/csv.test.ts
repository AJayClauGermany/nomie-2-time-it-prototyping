import { expect, test } from 'vitest'
import { bringTable, parseCsv, readMoment, study } from '../../src/core/csv'
import { singles } from '../../src/core/singles'

const find = (tag: string) => singles.flatMap((s) => s.list).find((t) => t.tag === tag)
const local = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime()
const roles = (csv: string) => Object.fromEntries(study(parseCsv(csv)).columns.map((c) => [c.name, c.role]))

test('tables of any kind are taken apart', () => {
  expect(parseCsv('\uFEFFa;b\r\n1,5;"x;""y""\nz"\r\n')).toEqual([['a', 'b'], ['1,5', 'x;"y"\nz']])
  expect(parseCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']])
  expect(parseCsv('date,note\n2026-05-01,"one, two"\n\n')).toEqual([['date', 'note'], ['2026-05-01', 'one, two']])
  expect(() => study([['a']])).toThrow('nothing')
})
test('dates as people and programs write them', () => {
  const H = 3_600_000
  expect(readMoment('2026-05-01', 'ymd')).toEqual({ y: 2026, m: 4, d: 1 })
  expect(readMoment('2026-05-01T08:30:00+02:00', 'ymd')).toEqual({ y: 2026, m: 4, d: 1, ms: 8.5 * H, zone: 120 })
  expect(readMoment('2026-05-01T08:30:00.000Z', 'ymd')).toEqual({ y: 2026, m: 4, d: 1, ms: 8.5 * H, zone: 0 })
  expect(readMoment('3/4/26 8:30 PM', 'mdy')).toEqual({ y: 2026, m: 2, d: 4, ms: 20.5 * H })
  expect(readMoment('3.4.2026 20:30', 'dmy')).toEqual({ y: 2026, m: 3, d: 3, ms: 20.5 * H })
  expect(readMoment('Fri, May 1, 2026 at 8:30 PM', 'ymd')).toEqual({ y: 2026, m: 4, d: 1, ms: 20.5 * H })
  expect(readMoment('1. Mai 2026', 'dmy')).toEqual({ y: 2026, m: 4, d: 1 })
  expect(readMoment('1777624200', 'ymd')).toMatchObject({ y: 2026, m: 4, d: 1, zone: 0 })
  for (const s of ['2026-13-01', '31.2.2026', 'soon', '12', '1.5']) expect(readMoment(s, 'dmy'), s).toBeUndefined()
})
test('a table with one column for each thing', () => {
  const t = study(parseCsv('Date,Time,Mood,Weight (kg),Sleep_hours,Smoked,Weather,Notes\n13/4/2026,8:30,4,71.5,7.5,no,sunny,A long walk by the river with everyone\n14/4/2026,9:00,2,,6,yes,rain,\n,,,,,,,lost'), find)
  expect(t.order).toBe('dmy')
  expect(t.columns.map((c) => c.role)).toEqual(['when', 'time', 'tracker', 'tracker', 'tracker', 'tracker', 'tracker', 'text'])
  const r = bringTable(t, find)
  expect(r.notes.map((n) => [n.at, n.text])).toEqual([
    [local(2026, 4, 13, 8, 30), '#mood(4) #weight(71.5kg) #sleep(7.5h) #smoked(no) #weather(sunny)\nA long walk by the river with everyone'],
    [local(2026, 4, 14, 9), '#mood(2) #sleep(6h) #smoked(yes) #weather(rain)'],
  ])
  expect(r.undated).toBe(1)
  expect(r.trackers.map((x) => `${x.tag} ${x.type} ${x.unit ?? ''}`)).toEqual(['mood range ', 'weight value kg', 'sleep timer ', 'smoked yesno ', 'weather choice '])
  // Again gives the same, so nothing comes twice. Two equal rows are still two.
  expect(bringTable(t, find)).toEqual(r)
  const twice = bringTable(study(parseCsv('date,coffee\n2026-05-01,1\n2026-05-01,1')), find)
  expect(new Set(twice.notes.map((n) => n.id)).size).toBe(2)
})
test('a time sheet becomes stretches of time', () => {
  // As Toggl writes them.
  const csv = 'User,Email,Project,Description,Start date,Start time,End date,End time,Duration\nx,x@y.z,Garden,Weeds,2026-05-01,22:00:00,2026-05-02,00:30:00,02:30:00\nx,x@y.z,Work,,2026-05-02,09:00:00,2026-05-02,10:00:00,01:00:00'
  expect(roles(csv)).toEqual({ User: 'skip', Email: 'skip', Project: 'what', Description: 'text', 'Start date': 'when', 'Start time': 'time', 'End date': 'until', 'End time': 'untilTime', Duration: 'skip' })
  const r = bringTable(study(parseCsv(csv)), find)
  expect(r.spans.map((s) => [s.tag, s.start, s.end])).toEqual([['garden', local(2026, 5, 1, 22), local(2026, 5, 2, 0, 30)], ['work', local(2026, 5, 2, 9), local(2026, 5, 2, 10)]])
  expect(r.notes).toMatchObject([{ text: 'Weeds', span: r.spans[0].id, mark: 'end' }])
  // Only how long it took, and a name for all of it.
  const runs = bringTable(study(parseCsv('date;duration;distance (km)\n1.5.2026 18:00;28:30;5,2\n20.5.2026 18:00;31:00;6')), find, 'Run')
  expect(runs.spans.map((s) => s.end! - s.start)).toEqual([28.5 * 60_000, 31 * 60_000])
  expect(runs.notes.map((n) => n.text)).toEqual(['#distance(5.2km)', '#distance(6km)'])
  expect(bringTable(study(parseCsv('day,from,to,what\n2026-05-01,23:00,07:00,sleep')), find).spans[0].end).toBe(local(2026, 5, 2, 7))
})
test('a list of what was done, with amounts', () => {
  const r = bringTable(study(parseCsv('timestamp,tracker,value,note\n2026-05-01 08:00,Water,300,\n2026-05-01 09:00,Water,200,cold\n2026-05-01 10:00,Headache,,')), find)
  expect(r.notes.map((n) => n.text)).toEqual(['#water(300)', '#water(200)\ncold', '#headache'])
  expect(r.trackers.map((t) => [t.tag, t.type])).toEqual([['water', 'value'], ['headache', 'tick']])
})
