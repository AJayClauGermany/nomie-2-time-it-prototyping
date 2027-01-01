import { readFileSync } from 'node:fs'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { arrive } from '../../src/core/arrive'
import { Index } from '../../src/core/index'
import { check, migrate, study, type Plan, type Role } from '../../src/core/migrate'
import { ImportError, nomieTokens, readNomie } from '../../src/core/nomie'
import { DAY, HOUR, MIN } from '../../src/core/time'

const file = (name: string) => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8')
/** Notes, and what Nomie's own tokenizer made of them. */
const golden = JSON.parse(file('nomie-tokens.json')) as [string, [string, number | string][]][]

type Raw = { at: string | number; note: string; [more: string]: unknown }
const backup = (events: Raw[], trackers: Record<string, unknown> = {}, more = {}) =>
  JSON.stringify({ version: '6.1', files: { 'trackers.json': trackers, 'data/books/x': events.map(({ at, ...e }, i) => ({ _id: `e${i}`, end: typeof at === 'number' ? new Date(at).toISOString() : at, offset: -60, ...e })), ...more } })
const bring = (json: string, change: (p: Plan) => void = () => {}) => {
  const s = study(readNomie(json))
  change(s.plan)
  const r = migrate(s, s.plan)
  const ix = new Index(r.notes, r.spans, r.trackers.map((t) => ({ ...t, id: t.tag })), Date.parse('2030-01-01'))
  return { ...r, s, ix, plan: s.plan, checked: check(r, new Index(r.notes, r.spans, r.trackers.map((t) => ({ ...t, id: t.tag })), Date.parse('2030-01-01'), 4, false, { asWritten: true })), text: r.notes.map((n) => n.text), tracker: (tag: string) => r.trackers.find((t) => t.tag === tag) }
}
const FACE = 'data:image/png;base64,iVBORw0KGgo='
const day = (d: number, time: string) => Date.parse(`2025-03-01T${time}:00Z`) + d * DAY

it('reads notes as Nomie does', () => {
  for (const [note, expected] of golden) {
    const got = nomieTokens(note).filter((t) => t.type).map((t) => [t.type + t.name, Number.isFinite(t.value) ? t.value : String(t.value)])
    // Nomie also makes tags without a name out of `#!`, and `1/0` is endless there.
    expect(got, note).toEqual(expected.filter(([n]) => n.length > 1).map(([n, v]) => [n, v === 'Infinity' ? 0 : v]))
  }
})

describe('a backup that Nomie 6 made', () => {
  const got = bring(file('nomie6.1-backup-now.json'))
  it('comes in whole', () => {
    expect(got.s.backup).toMatchObject({ version: '6.1', form: 'files', bad: { empty: 0, undated: 0, broken: 0, again: 0 } })
    expect(got.s.backup.logs).toHaveLength(7)
    expect(got.checked.filter((d) => !d.ok)).toEqual([])
    expect(got.boards).toMatchObject([{ id: 'main', tiles: ['sleep', 'work', 'coffee', 'mood', 'energy', 'pages', 'weather', 'survey', 'dinner'] }])
  })
  it('makes stretches of timers and of minutes', () => {
    expect(got.spans.map((s) => [s.tag, (s.end! - s.start) / 1000])).toEqual([['work', 5400], ['stretch', 630], ['sleep', 3.7]])
    // Typed into a sentence with other things. Whether it had just ended is anyone's guess.
    expect(got.text[2]).toBe('Ran with @Ada in the park +outside #run(0:35:00) #_2nd_coffee #pages(10+5), nice!')
  })
  it('knows what was chosen, and what nobody touched in the survey', () => {
    expect(got.text[0]).toBe('#weather(Sunny) #weather(Light rain)')
    expect(got.text.at(-1)).toBe('#survey #mood(7) #energy(3) #pages(12) #coffee(1)')
    expect(got.tracker('survey')).toMatchObject({ type: 'form', items: ['mood', 'energy', 'pages', 'coffee', 'weather', 'sleep'] })
    expect(got.tracker('weather')).toMatchObject({ type: 'choice', picks: ['Sky:', 'Sunny', 'Light rain', '#windy'] })
  })
  it('tells which timer still ran', () => expect(got.s.backup.running.map((r) => r.tag)).toEqual(['sleep']))
})

describe('an older backup', () => {
  const got = bring(file('nomie6-backup.json'))
  it('turns finished timers into spans', () => {
    const sleep = got.spans.find((s) => s.tag === 'sleep')!
    expect(sleep.end! - sleep.start).toBe(7.75 * HOUR)
    expect(new Date(sleep.start).toISOString()).toBe('2023-02-01T23:15:00.000Z')
    expect(got.notes.find((n) => n.span === sleep.id)?.text).toBe('Slept well +vacation(10days)')
  })
  it('keeps the rest as notes, with places and trackers', () => {
    expect(got.notes.find((n) => n.id === 'nomie-evt0000001')).toMatchObject({ off: 0, place: { lat: 51.5, lng: -0.12, name: 'Home' } })
    expect(got.tracker('mood')).toMatchObject({ type: 'range', min: -5, max: 5, math: 'mean' })
    expect(got.s.backup.bad).toMatchObject({ undated: 1, again: 1 })
    expect(got.checked.filter((d) => !d.ok)).toEqual([])
  })
})

it('reads the CSV with one line for each note', () => {
  const csv = 'epoch,start,end,offset,note,lat,lng,location,score\n1740819600000,"2025-03-01T09:59:59","2025-03-01T10:00:00",-60,"Slept well  #sleep(27913) so ""good""",,,,0\n1740823200000,a,b,300,"#mood(4)",52.5,13.4,"Berlin, Mitte",1\n'
  const got = bring(csv)
  expect(got.spans).toMatchObject([{ tag: 'sleep', end: 1740819600000, off: 60 }])
  expect(got.notes).toMatchObject([{ text: 'Slept well so "good"' }, { text: '#mood(4)', off: -300, place: { name: 'Berlin, Mitte' } }])
})
it.each([['', 'not a Nomie backup'], ['{}', 'not a Nomie backup'], ['{"version":"6', 'damaged'], ['{"nomie":{"number":"3.1"}}', 'Nomie 3.1'], ['date,mood\n2025-01-01,3', 'Backup Now'], ['{"type":"template","trackables":{}}', 'template'], ['{"timeit":1,"notes":[]}', 'Time It itself']])('refuses %j and says why', (x, why) => {
  expect(() => readNomie(x)).toThrow(ImportError)
  expect(() => readNomie(x)).toThrow(why)
})
it('keeps two logs with one id if they say different things', () => {
  const got = bring(backup([{ at: day(0, '10:00'), note: 'a', _id: 'x' }, { at: day(0, '10:00'), note: 'b', _id: 'x' }, { at: day(0, '10:00'), note: 'a', _id: 'x' }]))
  expect(got.text.sort()).toEqual(['a', 'b'])
  expect(got.s.backup.bad.again).toBe(1)
})

describe('time that people kept in their own way', () => {
  it('as numbers of minutes or hours', () => {
    const got = bring(backup([{ at: day(0, '18:00'), note: '#commute(45)' }, { at: day(0, '22:00'), note: '#slept(7.5) #mood(4) bad dreams' }, { at: day(1, '22:00'), note: '#slept(8) #mood(4)' }], { commute: { tag: 'commute', type: 'value', uom: 'min' }, slept: { tag: 'slept', type: 'value' }, mood: { tag: 'mood', type: 'range' } }))
    expect(got.spans.map((s) => [s.tag, (s.end! - s.start) / HOUR])).toEqual([['commute', 0.75]])
    // The hours before ten in the evening are not when anyone slept, so only the length is kept.
    expect(got.text).toEqual(['#sleep(7:30:00) #mood(4) bad dreams', '#sleep(8:00:00) #mood(4)'])
    expect([...got.ix.daily('sleep').values()]).toEqual([7.5 * HOUR, 8 * HOUR])
    expect(got.renamed).toEqual([['slept', 'sleep']])
  })
  it('as estimates wherever there are no seconds, if someone says so', () => {
    const file = backup([{ at: day(0, '12:00'), note: '#run(0:35:00)' }, { at: day(1, '12:00'), note: '#run(0:35:12)' }, { at: day(2, '12:00'), note: '#run(0:35:00) and #read(1:00:00)' }], { run: { tag: 'run', type: 'timer' }, read: { tag: 'read', type: 'timer' } })
    const about = (got: ReturnType<typeof bring>) => got.ix.of('run').map((s) => !!s.by)
    expect(about(bring(file))).toEqual([false, false, false])
    const got = bring(file, (p) => void (p.rough = true))
    expect(about(got)).toEqual([true, false, true])
    // The amounts themselves are the same.
    expect(got.checked.filter((d) => !d.ok)).toEqual([])
    expect(got.ix.of('run').map((s) => s.value)).toEqual(bring(file).ix.of('run').map((s) => s.value))
  })
  it('as from and to, which Nomie counts as 0', () => {
    const got = bring(backup([{ at: day(0, '08:00'), note: '#sleep(23:10-7:05)' }]))
    expect(got.spans).toMatchObject([{ start: day(-1, '22:10'), end: day(0, '06:05') }])
    expect(got.checked).toMatchObject([{ ok: true, why: { read: { n: 1 } } }])
  })
  it.each([['work_start', 'work_end', 'work'], ['start_work', 'finish_work', 'work'], ['workstart', 'workstop', 'work'], ['bedtime', 'woke_up', 'sleep'], ['work start', 'work +stop', 'work']])('as %s and %s', (a, b, tag) => {
    const got = bring(backup([0, 1, 2, 3].flatMap((d) => [{ at: day(d, '08:00'), note: `#${a}${d === 1 ? ' late again' : ''}` }, ...(d === 2 ? [] : [{ at: day(d, '16:30'), note: `#${b}` }])])))
    expect(got.plan.pairs).toMatchObject([{ on: true, tag, found: 3, alone: 1 }])
    expect(got.spans.filter((s) => s.tag === tag).map((s) => (s.end! - s.start) / HOUR)).toEqual([8.5, 8.5, 8.5])
    // The beginning without an end is still there.
    expect(got.text).toEqual(['late again', a.includes(' ') ? '#work start' : `#${a}`])
    expect(got.notes[0]).toMatchObject({ mark: 'start' })
    expect(got.checked.filter((d) => !d.ok)).toEqual([])
  })
  it('as times of day, typed in the next morning', () => {
    const got = bring(backup([0, 1, 2, 3].map((d) => ({ at: day(d, '07:30'), note: `#bedtime(23:15) #wakeup(07:00)` }))))
    expect(got.spans.map((s) => [s.tag, new Date(s.start).toISOString().slice(11, 16), (s.end! - s.start) / HOUR])).toEqual(Array(4).fill(['sleep', '22:15', 7.75]))
  })
  it('as whatever comes next', () => {
    const got = bring(backup([{ at: day(0, '08:00'), note: '#emails' }, { at: day(0, '09:00'), note: '#writing the report' }, { at: day(0, '12:00'), note: '#lunch' }, { at: day(2, '08:00'), note: '#emails' }]), (p) => {
      for (const t of ['emails', 'writing', 'lunch']) p.roles[t] = { as: 'next' }
    })
    expect(got.spans.map((s) => [s.tag, (s.end! - s.start) / HOUR])).toEqual([['emails', 1], ['writing', 3]])
    // Nobody knows how long the last ones took.
    expect(got.text).toEqual(['the report', '#lunch', '#emails'])
    expect(got.tracker('writing')).toMatchObject({ type: 'timer', lane: 'nomie' })
  })
  it('does not put one stretch into another of the same kind', () => {
    const got = bring(backup([{ at: day(0, '10:00'), note: '#work(120)' }, { at: day(0, '10:05'), note: '#work(90)' }], { work: { tag: 'work', type: 'value', uom: 'min' } }))
    expect([got.spans.length, got.text]).toEqual([1, ['#work(1:30:00)']])
  })
})

describe('surveys', () => {
  const evening = (d: number) => ['#mood(4)', '#stress(2)', '#energy(3)', '#water(6)'].slice(0, d % 5 ? 4 : 3)
  it.each([['in one note', false], ['tapped one after the other', true]])('are found %s', (_, apart) => {
    const logs = Array.from({ length: 20 }, (_, d) => (apart ? evening(d).map((note, i) => ({ at: day(d, '21:00') + i * 20_000, note })) : [{ at: day(d, '21:00'), note: evening(d).join(' ') }])).flat()
    const got = bring(backup([...logs, ...Array.from({ length: 60 }, (_, i) => ({ at: day(i % 20, '09:00') + i * MIN * 9, note: '#coffee' }))]))
    expect(got.plan.cards).toMatchObject([{ on: true, made: false, times: 20 }])
    expect(got.tracker('checkin')).toMatchObject({ type: 'form' })
    expect(got.tracker('checkin')!.items!.toSorted()).toEqual(['energy', 'mood', 'stress', 'water'])
  })
  it('can leave out scales that nobody moved', () => {
    const json = backup([{ at: day(0, '21:00'), note: '#survey #mood(1) #energy(3)' }], { survey: { tag: 'survey', type: 'note', note: '#mood #energy' }, mood: { tag: 'mood', type: 'range' }, energy: { tag: 'energy', type: 'range' } })
    expect(bring(json).text).toEqual(['#survey #mood(1) #energy(3)'])
    const got = bring(json, (p) => (p.cards[0].skipOnes = true))
    expect(got.text).toEqual(['#survey #energy(3)'])
    expect(got.checked.every((d) => d.ok)).toBe(true)
  })
})

describe('what Nomie knows besides the logs', () => {
  const at = day(0, '10:00')
  const file = backup([{ at, note: 'Tea with @mary-jane at @home_office +exam_week', pinned: true, score: 2 }], {}, {
    'people.json': { 'mary-jane': { username: 'mary-jane', displayName: 'Mary Jane', notes: 'Likes oolong', avatar: FACE }, bob: { username: 'bob', displayName: 'Bob', notes: '', avatar: 'https://nobody.invalid/bob.png' } },
    'context.json': [{ tag: 'exam_week', label: 'Exam week', emoji: '📚', duration: 7 }],
    'plugins.json': [{ id: 'p' }], 'awards.json': [{ id: 'nomie-6' }],
    'locations.json': [{ id: 'l1', name: 'Home Office', lat: 52.5, lng: 13.4 }],
  })
  const got = bring(file)
  it('becomes cards, under the names the notes use', () => {
    expect(got.nouns).toEqual([
      { name: 'mary-jane', label: 'Mary Jane', what: 'person', about: 'Likes oolong', picture: FACE },
      { name: 'home_office', label: 'Home Office', what: 'place', place: { lat: 52.5, lng: 13.4, name: 'Home Office' } },
    ])
    expect(got.contexts).toEqual([{ name: 'exam_week', label: 'Exam week', emoji: '📚', days: 7 }])
    expect([...got.ix.people.keys()]).toEqual(['mary-jane', 'home_office'])
    expect([...got.ix.contexts.keys()]).toEqual(['exam_week'])
  })
  it('does not replace cards that are here already', () => {
    const cards = (has: string[]) => arrive(got, { notes: [], spans: [], trackers: [], tiles: [], has: (kind, id) => has.includes(`${kind}:${id}`) }).write.filter((c) => c.kind === 'noun' || c.kind === 'context').map((c) => `${c.kind}:${c.id}`)
    expect(cards([])).toEqual(['noun:mary-jane', 'noun:home_office', 'context:exam_week'])
    expect(cards(['noun:mary-jane'])).toEqual(['noun:home_office', 'context:exam_week'])
  })
  it('is said if it has no place here', () => {
    expect(got.s.backup.other).toEqual([
      { what: 'plugins', n: 1 }, { what: 'awards, which are worked out again from your logs', n: 1 }, { what: 'pictures that are not in the backup', n: 1 },
    ])
  })
  it('keeps a log at the top, and the score someone gave it', () => expect(got.notes[0]).toMatchObject({ pinned: true, score: 2 }))
})

describe('everything around the logs', () => {
  const trackers = {
    mood: { tag: 'mood', label: 'Mood', type: 'range', math: 'mean', default: 5, one_tap: true, ignore_zeros: true, focus: ['mind'], avatar: FACE, score_calc: [{ if: 'value', is: 'gte', v: 7, sc: 2 }, { if: 'hour', is: 'lt', v: '6', sc: -1 }] },
    run: { tag: 'run', label: 'Run', type: 'value', uom: 'min', include: '#2nd_wind and * of it', score: '1' },
    nap: { tag: 'nap', label: 'Nap', type: 'timer' }, pad: { tag: 'pad', type: 'value', uom: 'mine' },
    where: { tag: 'where', type: 'picker', picks: ['Outside:', 'Park', '#run', '@sam'] },
  }
  const at = day(0, '12:00')
  const more = {
    'boards.json': [{ id: 'a', label: 'Main', elements: ['#mood', '@sam'] }, { id: 'b', label: 'Sport', elements: ['#run', '+ill', '#gone'] }],
    'goals.json': [{ id: 'g', tag: '#run', comparison: 'gte', target: 30, duration: 'day' }, { id: 'h', tag: '@sam', comparison: 'gte', target: 2, duration: 'week' }],
    'dashboards.json': [{ id: 'd', label: 'Mine', widgets: [{ id: 'w', type: 'barchart', token: { id: 'run', type: 'tracker', prefix: '#' }, timeRange: 'last-30', size: 'lg' }, { id: 'x', type: 'value', token: { id: 'run', prefix: '#' }, timeRange: { id: 'this-week' }, compareValue: '30', compareOverColor: '#00ff00', compareUnderColor: '#ff0000' }, { id: 'p', type: 'plugin' }] }],
    'searches.json': ['knee'], 'writing-prompts.json': [{ id: 'q', text: 'What went well?', time: 'evening' }], 'awards.json': [{ id: 'open-streak-7' }], 'uoms.json': { mine: { symbol: 'pads' } },
    'templates.json': [{ id: 't', name: 'Runner', author: 'Me', trackables: [{ type: 'tracker', id: 'run', tracker: trackers.run }, { type: 'tracker', id: 'nap', tracker: trackers.nap }], boards: [{ id: 'z', label: 'Runs', elements: ['#run'] }], goals: [{ tag: '#run', comparison: 'gte', target: 10 }] }],
  }
  const logs = [{ at, note: '#run(30)', score: 1 }, { at: at + MIN, note: '#mood(8)', score: 2 }, { at: at + 2 * MIN, note: '#mood(2)', score: -2 }, ...Array.from({ length: 9 }, (_, i) => ({ at: at + (i + 3) * 200 * MIN, note: '#run(35)' }))]
  const got = bring(backup(logs, trackers, more))
  it('makes tabs of tabs, with people and contexts on them', () => expect(got.boards).toEqual([{ id: 'a', name: 'Main', tiles: ['mood', '@sam'] }, { id: 'b', name: 'Sport', tiles: ['run', '+ill'] }]))
  it('keeps what trackers can do', () => {
    expect(got.tracker('mood')).toMatchObject({ preset: 5, tap: true, skipZeros: true, focus: ['mind'], picture: FACE, scores: [{ if: 'value', is: 'gte', than: 7, score: 2 }, { if: 'hour', is: 'lt', than: 6, score: -1 }] })
    expect(got.tracker('run')).toMatchObject({ type: 'timer', adds: '#_2nd_wind and {value} of it', scores: [{ score: 1 }] })
    expect(got.tracker('pad')).toMatchObject({ unit: 'pads' })
    expect(got.tracker('where')).toMatchObject({ picks: ['Outside:', 'Park', '#run', '@sam'] })
  })
  it('counts goals and lines in the unit things have here', () => {
    expect(got.goals).toEqual([{ id: 'nomie-g', of: 'run', what: 'total', is: 'gte', target: 30 * MIN, per: 'day', order: 0 }, { id: 'nomie-h', of: '@sam', what: 'times', is: 'gte', target: 2, per: 'week', order: 1 }])
    expect(got.dashboards).toEqual([{ id: 'nomie-d', name: 'Mine', order: 0, widgets: [{ id: 'w', type: 'bar', of: 'run', range: 'last-30', wide: true }, { id: 'x', type: 'value', of: 'run', range: 'this-week', line: { at: 30 * MIN, above: 'green', below: 'red' } }] }])
  })
  it('keeps only the scores that someone gave', () => expect(got.notes.map((n) => [n.text, n.score])).toEqual([['#mood(8)', undefined], ['#mood(2)', -2]]))
  it('reads a template like a small backup', () => {
    expect(got.templates).toMatchObject([{ id: 'nomie-t', name: 'Runner', author: 'Me', trackers: [{ tag: 'run', type: 'timer' }, { tag: 'nap', type: 'timer' }], boards: [{ name: 'Runs', tiles: [{ tag: 'run', size: 2 }] }], goals: [{ of: 'run', target: 10 * MIN }] }])
    expect(got).toMatchObject({ searches: ['knee'], prompts: [{ text: 'What went well?', at: 'evening' }], uses: { goals: true, dashboards: true, streaks: true } })
  })
  it('leaves nothing out without saying so', () => expect(got.s.backup.other).toEqual([{ what: 'awards, which are worked out again from your logs', n: 1 }]))
  it('fills in what an earlier import had no place for, and only that', () => {
    const { preset: _, ...old } = got.tracker('mood')!
    const there = { notes: got.notes.map(({ score: _, ...n }) => n), spans: got.spans, trackers: got.trackers.map((t) => ({ ...(t.tag === 'mood' ? old : t), id: t.tag })), tiles: [], has: (k: string, id: string) => k !== 'goal' && id !== 'nomie-b', ever: (k: string, id: string, f: string) => !(k === 'tracker' && id === 'mood' && f === 'preset') && f !== 'score' }
    expect(arrive(got, there).write.map((c) => [c.kind, c.id, Object.keys(c.fields).length])).toEqual([['tracker', 'mood', 1], ['board', 'nomie-b', 3], ['goal', 'nomie-g', 6], ['goal', 'nomie-h', 6], ['note', 'nomie-e2', 1]])
  })
})

it('gives a rating of sleep another name, since sleep itself is time here', () => {
  const got = bring(backup([{ at: day(0, '08:00'), note: '#sleep(4) fine' }], { sleep: { tag: 'sleep', type: 'range', label: 'Sleep' } }))
  expect(got.text).toEqual(['#sleep_quality(4) fine'])
})

it('accounts for every value, whatever was written and whatever is chosen', async () => {
  const pieces = golden.slice(0, 80).map(([n]) => n)
  const trackers = { sleep: { tag: 'sleep', type: 'timer' }, run: { tag: 'run', type: 'value', uom: 'min' }, x: { tag: 'x', type: 'range' }, mood: { tag: 'mood', type: 'picker', picks: ['good', 'plain good', 'Sky:'] }, ran: { tag: 'ran', type: 'note', note: '#x #sleep #mood' } }
  const role = fc.constantFrom<Role>({ as: 'keep' }, { as: 'next' }, { as: 'time', unit: 'm', ended: true }, { as: 'time', unit: 'h', ended: false }, { as: 'time', unit: 's', ended: false })
  await fc.assert(
    fc.property(
      fc.array(fc.record({ at: fc.integer({ min: 0, max: 200 }).map((h) => day(0, '00:00') + h * 17 * MIN), note: fc.array(fc.constantFrom(...pieces, 'good', 'plain good', '#work_start', '#work_stop', 'start', '+stop'), { minLength: 1, maxLength: 6 }).map((x) => x.join(' ')) }), { minLength: 1, maxLength: 25 }),
      fc.array(role, { minLength: 8, maxLength: 8 }), fc.boolean(),
      (logs, roles, skip) => {
        const got = bring(backup(logs, trackers), (p) => {
          ;['sleep', 'run', 'x', 'mood', '2nd_coffee', 'ran;', 'pages', 'nap'].forEach((t, i) => p.roles[t] && (p.roles[t] = roles[i]))
          for (const c of p.cards) c.skipOnes = skip
        })
        expect(got.checked.filter((d) => !d.ok)).toEqual([])
        for (const list of [got.notes, got.spans]) expect(new Set(list.map((x) => x.id)).size).toBe(list.length)
        expect(got.spans.every((s) => s.end! >= s.start)).toBe(true)
        // Words are never lost.
        const words = (text: string) => text.match(/(?<![#\w])plain(?!\w)/g) ?? []
        expect(words(got.text.join(' ')).length).toBe(words(logs.map((l) => l.note).join(' ')).length)
      },
    ),
    { numRuns: 400 },
  )
})

it('writes down the 1 that Nomie counted for a tag alone, where things are counted up', () => {
  const t = (tag: string, type: string, more = {}) => ({ [tag]: { tag, type, ...more } })
  const got = bring(backup([{ at: day(0, '09:00'), note: '#cookies #water #mood #coffee and #cookies(3)' }], { ...t('cookies', 'value'), ...t('water', 'value', { uom: 'ml' }), ...t('mood', 'range'), ...t('coffee', 'tick') }))
  expect(got.text).toEqual(['#cookies(1) #water #mood #coffee and #cookies(3)'])
  expect(got.checked.filter((d) => !d.ok)).toEqual([])
})
