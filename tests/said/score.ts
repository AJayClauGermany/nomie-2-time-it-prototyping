import { readFileSync } from 'node:fs'
import { MIN, minuteOf, parseLength, turnMinutes } from '../../src/core/time'

/** Something the sorter found in a note. `at` is when it happened or began. */
export interface Fact {
  tag: string
  value?: number | string
  ms?: number
  at?: number
}
export const names = ['practice', 'held-out', 'strangers-doing', 'strangers-words', 'strangers-fresh', 'own', 'own-too'] as const
export type Name = (typeof names)[number]
export interface Said {
  text: string
  now: number
  want: { tag: string; values: string[]; minute?: number }[]
  either: Set<string>
  todo: string[]
}

const minutes = (t: string) => Number(t.split(':')[0]) * 60 + Number(t.split(':')[1])

export function read(name: Name): Said[] {
  return readFileSync(new URL(`${name}.txt`, import.meta.url), 'utf8').trim().split(/\n\s*\n/).map((block) => {
    const s: Said = { text: '', now: new Date('2026-06-15T21:50').getTime(), want: [], either: new Set(), todo: [] }
    for (const line of block.split('\n')) {
      const [, sign, rest] = /^([=~!]|at) (.*)$/.exec(line) ?? []
      if (line.startsWith('# ')) continue
      if (sign === 'at' && /^\d\d:\d\d$/.test(rest)) s.now = new Date(`2026-06-15T${rest}`).getTime()
      else if (sign === '~') s.either.add(rest)
      else if (sign === '!') s.todo.push(rest)
      else if (sign === '=') {
        const [, tag, values = '', at] = /^(\S+)(?: ([^@]*?))?\s*(?:@(\d\d:\d\d))?$/.exec(rest)!
        s.want.push({ tag, values: values.split('|').filter(Boolean), ...(at ? { minute: minutes(at) } : {}) })
      } else s.text += (s.text ? '\n' : '') + line
    }
    return s
  })
}

function fits(f: Fact, values: string[]): boolean {
  if (!values.length) return true
  return values.some((v) => {
    if (v === '?') return f.ms === undefined && (f.value === undefined || f.value === 1)
    if (f.ms !== undefined) {
      const ms = /^[\d.]+$/.test(v) ? null : parseLength(v)
      return ms !== null && Math.abs(ms - f.ms) < 2 * MIN
    }
    return String(f.value ?? 1).toLowerCase() === v
  })
}

export interface Score {
  want: number
  /** Right, with its value. */
  right: number
  /** The right tracker with another value. */
  off: number
  invented: number
  times: number
  timesRight: number
  todo: number
  todoRight: number
  todoInvented: number
  /** Notes in which nothing has to be corrected. */
  notes: number
  perfect: number
  wrong: string[]
}

export function score(list: Said[], find: (s: Said) => { facts: Fact[]; todo?: string[] }): Score {
  const r: Score = { want: 0, right: 0, off: 0, invented: 0, times: 0, timesRight: 0, todo: 0, todoRight: 0, todoInvented: 0, notes: 0, perfect: 0, wrong: [] }
  for (const s of list) {
    const { facts, todo = [] } = find(s)
    const left = [...facts]
    const wrong: string[] = []
    const take = (ok: (f: Fact) => boolean) => {
      const i = left.findIndex(ok)
      return i < 0 ? undefined : left.splice(i, 1)[0]
    }
    const late = (f: Fact, m?: number) => (m === undefined || f.at === undefined ? 0 : Math.abs(turnMinutes(minuteOf(f.at), m)))
    // Those with the right value and the nearest time first, so that two coffees are not mixed up.
    const open = s.want.filter((w) => {
      left.sort((a, b) => late(a, w.minute) - late(b, w.minute))
      const f = take((f) => f.tag === w.tag && fits(f, w.values))
      if (f && w.minute !== undefined) {
        r.times++
        if (f.at !== undefined && late(f, w.minute) <= 60) r.timesRight++
        else wrong.push(`time of ${w.tag}`)
      }
      if (f) r.right++
      return !f
    })
    for (const w of open) {
      const f = take((f) => f.tag === w.tag)
      if (f) r.off++
      wrong.push(f ? `${w.tag} is ${f.ms !== undefined ? `${f.ms / MIN} min` : f.value}, not ${w.values.join('|')}` : `no ${w.tag} ${w.values.join('|')}`)
    }
    const extra = left.filter((f) => !s.either.has(f.tag))
    for (const f of extra) wrong.push(`invented ${f.tag} ${f.ms !== undefined ? `${f.ms / MIN} min` : (f.value ?? '')}`)
    const tasks = [...todo]
    for (const t of s.todo) {
      const i = tasks.findIndex((x) => x.toLowerCase().includes(t.toLowerCase()))
      if (i < 0) wrong.push(`no task “${t}”`)
      else (r.todoRight++, tasks.splice(i, 1))
    }
    for (const t of tasks) wrong.push(`invented task “${t}”`)
    r.todo += s.todo.length
    r.todoInvented += tasks.length
    r.want += s.want.length
    r.invented += extra.length
    r.notes++
    if (!wrong.length) r.perfect++
    else r.wrong.push(`${s.text.slice(0, 90)}…\n    ${wrong.join('; ')}`)
  }
  return r
}

const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)} %` : '–')
export const line = (r: Score) =>
  [`found ${pct(r.right, r.want)}`, `correct ${pct(r.right, r.right + r.off + r.invented)}`, `times ${r.timesRight}/${r.times}`, `tasks ${r.todoRight}/${r.todo} +${r.todoInvented}`, `notes without a mistake ${r.perfect}/${r.notes}`].join(', ')
