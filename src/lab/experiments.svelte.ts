import { load, save } from '../platform/local'

import { experiments } from './list'

export { experiments }

export interface Verdict {
  score: 'works' | 'maybe' | 'doesnt'
  note: string
}
export interface Trial {
  task: string
  /** All choices at that moment, so results can be told apart later. */
  with: Record<string, string>
  ms: number
  taps: number
  at: number
}

class Lab {
  picks = $state<Record<string, string>>({ ...load('picks', {}), ...fromUrl() })
  verdicts = $state<Record<string, Verdict>>(load('verdicts', {}))
  trials = $state<Trial[]>(load('trials', []))
  open = $state(false)
  /** Changes every choice once a day, so that habits do not decide. */
  shuffle = $state<boolean>(load('shuffle', false))
  #running = new Map<string, { at: number; taps: number }>()

  constructor() {
    if (typeof window === 'undefined') return
    addEventListener('pointerdown', () => {
      for (const t of this.#running.values()) t.taps++
    }, { capture: true, passive: true })
    if (this.shuffle && load('shuffled', '') !== today()) this.mix()
  }

  pick(id: string): string {
    return this.picks[id] ?? experiments.find((e) => e.id === id)?.options[0].id ?? ''
  }
  choose(id: string, option: string) {
    this.picks[id] = option
    save('picks', this.picks)
  }
  mix() {
    for (const e of experiments) this.picks[e.id] = e.options[Math.floor(Math.random() * e.options.length)].id
    save('picks', this.picks)
    save('shuffled', today())
  }
  setShuffle(on: boolean) {
    this.shuffle = on
    save('shuffle', on)
    if (on) this.mix()
  }
  judge(key: string, v: Partial<Verdict>) {
    this.verdicts[key] = { ...{ score: 'maybe' as const, note: '' }, ...this.verdicts[key], ...v }
    save('verdicts', this.verdicts)
  }

  /** Times a task from start to finish, with the number of taps. Real use is the test. */
  begin(task: string) {
    this.#running.set(task, { at: performance.now(), taps: 0 })
  }
  finish(task: string) {
    const r = this.#running.get(task)
    if (!r) return
    this.#running.delete(task)
    this.trials.push({ task, with: Object.fromEntries(experiments.map((e) => [e.id, this.pick(e.id)])), ms: Math.round(performance.now() - r.at), taps: r.taps, at: Date.now() })
    if (this.trials.length > 500) this.trials.splice(0, this.trials.length - 500)
    save('trials', this.trials)
  }
  drop(task: string) {
    this.#running.delete(task)
  }

  /** Middle time and taps of a task for each option of one experiment. */
  compare(task: string, id: string): { option: string; n: number; ms: number; taps: number }[] {
    const e = experiments.find((x) => x.id === id)!
    return e.options.map((o) => {
      const t = this.trials.filter((x) => x.task === task && x.with[id] === o.id)
      const mid = (v: number[]) => v.toSorted((a, b) => a - b)[v.length >> 1] ?? NaN
      return { option: o.name, n: t.length, ms: mid(t.map((x) => x.ms)), taps: mid(t.map((x) => x.taps)) }
    })
  }

  /** Everything decided so far, to paste into an issue or a chat. */
  report(): string {
    const word = { works: 'Works', maybe: 'Maybe', doesnt: 'Doesn’t' }
    const lines = ['# Time It prototype: what I think', '']
    for (const e of experiments) {
      const rated = e.options.filter((o) => this.verdicts[`${e.id}.${o.id}`])
      if (!rated.length) continue
      lines.push(`## ${e.question}`)
      for (const o of rated) {
        const v = this.verdicts[`${e.id}.${o.id}`]
        lines.push(`- **${o.name}**: ${word[v.score]}${v.note ? `. ${v.note}` : ''}`)
      }
      lines.push('')
    }
    const other = Object.entries(this.verdicts).filter(([k]) => !experiments.some((e) => k.startsWith(`${e.id}.`)))
    if (other.length) lines.push('## Everything else', ...other.map(([k, v]) => `- **${k}**: ${word[v.score]}${v.note ? `. ${v.note}` : ''}`), '')
    const tasks = [...new Set(this.trials.map((t) => t.task))]
    if (tasks.length) {
      lines.push('## Measured', '')
      for (const task of tasks) {
        const by = { 'answer questions': 'form', 'write a note': 'attach', 'stop a timer': 'stop' }[task]
        if (!by) continue
        for (const r of this.compare(task, by)) if (r.n) lines.push(`- ${task}, ${r.option}: ${(r.ms / 1000).toFixed(1)} s, ${r.taps} taps (${r.n}×)`)
      }
    }
    lines.push('', `${navigator.userAgent}`, `Screen ${innerWidth}×${innerHeight} at ${devicePixelRatio}×`)
    return lines.join('\n')
  }
}

const today = () => new Date().toDateString()

/** `?x=board.list,form.steps` sets choices, to share an exact setup. */
function fromUrl(): Record<string, string> {
  if (typeof location === 'undefined') return {}
  const x = new URLSearchParams(location.search).get('x')
  const out: Record<string, string> = {}
  for (const part of x?.split(',') ?? []) {
    const [id, option] = part.split('.')
    if (experiments.find((e) => e.id === id)?.options.some((o) => o.id === option)) out[id] = option
  }
  return out
}

export const lab = new Lab()
