import { seeded } from '../src/core/stats'

const DAY = 86_400_000
const MIN = 60_000

/**
 * A made-up Nomie export of many years, in the form "Backup Now" writes, with the ways people keep time and surveys
 * in it: timers, minutes, a beginning and an end, a combination every evening, and things tapped one after the other.
 */
export function years(n: number, until = Date.parse('2026-06-14T22:00:00Z'), seed = 11): { json: string; logs: number } {
  const random = seeded(seed)
  const int = (a: number, b: number) => a + Math.floor(random() * (b - a + 1))
  const files: Record<string, unknown> = {}
  let logs = 0
  const words = 'went to see the old bridge again and talked about work rain coffee then home early slept badly but fine long call with mum read a little'.split(' ')
  const say = (k: number) => Array.from({ length: k }, () => words[int(0, words.length - 1)]).join(' ')
  const log = (at: number, note: string) => {
    const d = new Date(at)
    const path = `data/books/${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${Math.floor(d.getUTCDate() / 10)}`
    ;((files[path] ??= []) as unknown[]).push({ _id: (logs++).toString(36).padStart(10, 'l'), note, start: new Date(at - 1000).toISOString(), end: d.toISOString(), score: 0, lat: null, lng: null, location: '', offset: -60, modified: false, source: 'n6', pinned: false })
  }
  const first = Math.floor(until / DAY) * DAY - Math.round(n * 365) * DAY
  for (let day = first; day < until; day += DAY) {
    const at = (h: number, spread = 30) => day + h * 60 * MIN + int(-spread, spread) * MIN + int(0, 59_999)
    log(at(6.5), `#sleep(${int(20_000, 31_000)}.${int(1, 9)})`)
    if (random() < 0.7) {
      log(at(8), '#work_start')
      log(at(16.5), '#work_end')
    }
    for (let i = int(3, 8); i > 0; i--) log(at(int(8, 21)), ['#coffee', '#water', '#water', '#snack'][int(0, 3)])
    log(at(12.5), `#lunch ${say(4)}`)
    if (random() < 0.5) log(at(18), `#commute(${int(20, 70)})`)
    if (random() < 0.3) log(at(19), `#weather ${['Sunny', 'Light rain', 'Snow'][int(0, 2)]} #windy`)
    for (let i = int(2, 6); i > 0; i--) log(at(int(9, 21)), `${say(int(6, 40))}${random() < 0.3 ? ' @ada' : ''}${random() < 0.2 ? ' +holiday' : ''}`)
    log(at(21), `#survey #mood(${int(1, 10)})  #energy(${int(1, 5)})  #stress(${int(1, 5)})  #pages(${int(1, 60)})  #weather(1)  #sleep(1)`)
    const evening = at(21.5, 5)
    ;['meds', 'floss', 'stretching'].forEach((t, i) => random() < 0.9 && log(evening + i * 9000, `#${t}`))
  }
  const tr = (tag: string, type: string, more = {}) => ({ tag, id: tag, type, label: tag.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase()), color: '#369DD3', math: 'sum', uom: 'num', emoji: '⭐', one_tap: false, hidden: false, include: '', ...more })
  const trackers = [
    tr('sleep', 'timer', { uom: 'timer', emoji: '😴' }), tr('work_start', 'tick'), tr('work_end', 'tick'), tr('coffee', 'tick', { emoji: '☕' }), tr('water', 'tick', { emoji: '💧' }), tr('snack', 'tick'), tr('lunch', 'tick'),
    tr('commute', 'value', { uom: 'min', emoji: '🚆' }), tr('weather', 'picker', { picks: ['Sky:', 'Sunny', 'Light rain', 'Snow', '#windy'] }), tr('mood', 'range', { min: '1', max: '10', math: 'mean' }), tr('energy', 'range', { min: '1', max: '5', math: 'mean' }),
    tr('stress', 'range', { min: '1', max: '5', math: 'mean' }), tr('pages', 'value'), tr('survey', 'note', { note: '#mood #energy #stress #pages #weather #sleep' }), tr('meds', 'tick'), tr('floss', 'tick'), tr('stretching', 'tick'),
  ]
  files['trackers.json'] = Object.fromEntries(trackers.map((t) => [t.tag, t]))
  files['boards.json'] = [{ id: 'main', label: 'Main', elements: trackers.map((t) => `#${t.tag}`) }]
  return { json: JSON.stringify({ version: '6.1', created: new Date(until), files }), logs }
}
