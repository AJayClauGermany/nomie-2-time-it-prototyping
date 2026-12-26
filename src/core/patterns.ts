import type { Difference, Plan, Result, Seen, Study } from './migrate'
import type { Backup, Log, NomieToken } from './nomie'
import { DAY } from './time'

/** One log, before and after. */
export interface Example {
  at: number
  off: number
  before: string
  after?: string
  times: { tag: string; start: number; end: number; off: number; endOff: number }[]
}
/** A way of writing things down that was used again and again. */
export interface Pattern {
  /** `#sleep(0.0) …`, with every number as 0 and every word left out. */
  shape: string
  n: number
  /** None of the examples looks any different here. */
  same: boolean
  examples: Example[]
}

const shapeOf = (list: NomieToken[], name: (t: NomieToken) => string): string => {
  const out: string[] = []
  for (const t of list) {
    if (t.type) out.push(`${t.type}${name(t)}${t.raw === undefined ? '' : `(${t.raw.replace(/\p{L}[\p{L} ]*/gu, (w) => (/^(h|m|s|min|hr|hrs|am|pm)$/i.test(w) ? w : 'word')).replace(/\d+/g, '0')})`}`)
    else if (out.at(-1) !== '…') out.push('…')
  }
  return out.join(' ')
}
/** Nobody can look through ten years of logs. But people have only so many ways to write one, and those can be seen. */
export function patterns(s: Study, r: Result): Pattern[] {
  const groups = new Map<string, number[]>()
  s.read.forEach((list, i) => {
    // People come and go. They would make a pattern of every sentence.
    const shape = shapeOf(list.filter((t) => t.type !== '@' && t.type !== '+'), (t) => t.name)
    const g = groups.get(shape)
    if (g) g.push(i)
    else groups.set(shape, [i])
  })
  const notes = new Map(r.notes.map((n) => [n.id, n]))
  const spans = new Map(r.spans.map((x) => [x.id, x]))
  const example = (i: number): Example => {
    const log: Log = s.backup.logs[i]
    const times = [...(r.became.get(i) ?? [])].map((id) => spans.get(id)!).map(({ tag, start, end, off, endOff }) => ({ tag, start, end: end!, off, endOff: endOff! }))
    return { at: log.at, off: log.off, before: log.text, after: notes.get(log.id)?.text || undefined, times }
  }
  return [...groups]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([shape, list]) => {
      const examples = [...new Set([list.at(-1)!, list[list.length >> 1], list[0]])].map(example)
      return { shape, n: list.length, same: examples.every((e) => !e.times.length && e.after === e.before.trim()), examples }
    })
}

/** What is kept of an import once it is done, to look at it and to talk about it. */
export interface Outcome {
  plan: Plan
  seen: Map<string, Seen>
  backup: Omit<Backup, 'logs'>
  logs: { n: number; first: number; last: number }
  notes: number
  spans: number
  lengths: number
  renamed: [string, string][]
  differences: Difference[]
  patterns: Pattern[]
  /** How many more there are. */
  rare: number
}
/**
 * What happened, to hand to whoever works on this: how often and in which shape, but none of what was written.
 * Names of trackers say a lot about a person too, so they are only in it if wanted.
 */
export function report(o: Outcome, wrong: ReadonlySet<string>, names: boolean): string {
  const { backup, plan, seen, logs } = o
  const alias = new Map<string, string>()
  const known = (tag: string) => {
    if (names) return tag
    if (/^[@+]/.test(tag)) return tag[0] + (alias.get(tag) ?? alias.set(tag, `p${alias.size + 1}`).get(tag)!)
    return alias.get(tag) ?? alias.set(tag, `t${alias.size + 1}`).get(tag)!
  }
  const hide = (shape: string) => shape.replace(/#([^\s(]+)/g, (_, t: string) => `#${known(t)}`)
  const role = (tag: string) => {
    const x = plan.roles[tag]
    return !x || x.as === 'keep' ? 'kept' : x.as === 'next' ? 'until the next' : `time in ${x.unit}${x.ended ? ', logged at the end' : ''}`
  }
  const days = logs.n ? Math.round((logs.last - logs.first) / DAY) : 0
  const kinds = Object.entries(Object.groupBy(backup.trackers.values(), (t) => t.type)).map(([k, l]) => `${l!.length} ${k}`)
  const bad = Object.entries(backup.bad).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`)
  return [
    'Time It: report on a Nomie import',
    `Backup: Nomie ${backup.version || '?'}, ${backup.form}. ${logs.n} logs over ${days} days. Trackers: ${kinds.join(', ') || 'none'}.`,
    `Left out: ${bad.join(', ') || 'nothing'}. Without a place here: ${backup.other.map((o) => `${o.n} ${o.what}`).join(', ') || 'nothing'}.`,
    `Result: ${o.notes} notes, ${o.spans} times, ${o.lengths} lengths without a time of day.`,
    '',
    'Pairs',
    ...plan.pairs.map((p) => `${p.on ? 'on ' : 'off'} #${p.start.includes('|') ? `${known(p.start.split('|')[0])} start/stop` : `${known(p.start)} … #${known(p.stop)}`}: ${p.found} found, ${p.alone} alone${p.clock ? ', by the clock' : ''}`),
    'Cards',
    ...plan.cards.map((c) => `${c.on ? 'on ' : 'off'} ${c.made ? 'made in Nomie' : 'found'}, ${c.items.length} questions, ${c.times} times: ${c.items.map(known).join(' ')}${c.skipOnes ? ', without ones' : ''}`),
    '',
    'Tags: in Nomie, here, why',
    ...o.differences.map((d) => {
      const x = seen.get(d.tag)
      const why = Object.entries(d.why).map(([k, w]) => `${w!.n} ${k}`).join(', ')
      return `${d.ok ? ' ' : '!'} ${known(d.tag)}: ${d.nomie.n} → ${d.found.n}${why ? ` (${why})` : ''}${x ? ` ${x.type || 'typed'}, ${role(d.tag)}` : ''}`
    }),
    '',
    `Ways of writing: ${o.patterns.length + o.rare}`,
    ...o.patterns.slice(0, 60).filter((p) => !wrong.has(p.shape)).map((p) => `${p.n}× ${hide(p.shape)}`),
    ...(wrong.size ? ['', 'Marked as wrong', ...o.patterns.filter((p) => wrong.has(p.shape)).map((p) => `${p.n}× ${hide(p.shape)}`)] : []),
  ].join('\n')
}
