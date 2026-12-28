import { readFileSync } from 'node:fs'
import { goingOn, type Going } from '../../src/core/going'

/** One block for each note: what goes on already (`going sick`, `going visitors mum`), the words, and what should be found. */
export interface Case {
  text: string
  on: { name: string; with: string[] }[]
  want: { name: string[]; when: string[]; nouns: string[]; asked?: true }[]
}
export const TODAY = '2026-06-15'
export function readGoing(file: string): Case[] {
  return readFileSync(new URL(file, import.meta.url), 'utf8').trim().split(/\n\s*\n/).map((block) => {
    const c: Case = { text: '', on: [], want: [] }
    for (const line of block.split('\n')) {
      const g = /^going (\w+)(?: (\S+))?$/.exec(line)
      const w = /^([+?]) (\S+)(?: (start|day|end|[\d.|a-z]+(?=\s|$)))?(?: (\S+))?$/.exec(line)
      if (g) c.on.push({ name: g[1], with: g[2]?.split(',') ?? [] })
      else if (w) c.want.push(w[1] === '?' ? { name: [w[2]], when: [], nouns: [], asked: true } : { name: w[2].split('|'), when: (w[3] ?? '').split('|').filter(Boolean), nouns: w[4]?.split(',') ?? [] })
      else c.text += (c.text ? '\n' : '') + line
    }
    return c
  })
}
const day = (d: string) => (d.startsWith('2026-06-') ? String(Number(d.slice(8))) : d)
const whenOf = (g: Going) => (g.is === 'end' ? 'end' : g.still ? 'day' : `${day(g.first)}..${g.last ? day(g.last) : ''}`)
const long = (w: string) => (w === 'start' ? '15..' : w)
export function scoreGoing(list: Case[]) {
  const r = { want: 0, right: 0, off: 0, invented: 0, wrong: [] as string[] }
  for (const c of list) {
    const found = goingOn(c.text, { today: TODAY, on: c.on, names: c.on.flatMap((o) => o.with.map((n) => ({ label: n, name: n, what: o.name === 'visitors' ? 'person' as const : 'place' as const }))) })
    const say = (g: Going) => `${g.sure ? '+' : '?'} ${g.name} ${whenOf(g)} ${g.nouns.map((n) => n.name).join()}`
    const left = [...found]
    for (const w of c.want) {
      r.want++
      const i = left.findIndex((g) => w.name.includes(g.name))
      const g = i < 0 ? undefined : left.splice(i, 1)[0]
      const fits = g && g.sure === !w.asked && (w.asked || ((!w.when.length || w.when.some((x) => long(x) === whenOf(g) || (x === 'day' && ['day', '15..15'].includes(whenOf(g))))) && w.nouns.slice().sort().join() === g.nouns.map((n) => n.name).sort().join()))
      if (fits) r.right++
      else (g && r.off++, r.wrong.push(`${c.text.slice(0, 90)}\n    wanted ${w.asked ? '?' : '+'} ${w.name.join('|')} ${w.when.join('|')} ${w.nouns.join()}, got ${g ? say(g) : 'nothing'}`))
    }
    r.invented += left.length
    for (const g of left) r.wrong.push(`${c.text.slice(0, 90)}\n    invented ${say(g)}`)
  }
  return r
}
