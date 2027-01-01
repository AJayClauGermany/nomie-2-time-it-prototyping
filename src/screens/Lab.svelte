<script lang="ts">
  import { untrack } from 'svelte'
  import { demo } from '../core/demo'
  import { insights } from '../core/insights'
  import { Index } from '../core/index'
  import { packs } from '../core/library'
  import { DAY, HOUR, human, MIN, offsetAt } from '../core/time'
  import type { Kind, Note, Span, Tracker } from '../core/types'
  import { controls } from '../inputs/registry'
  import type { Exact } from '../inputs/shared'
  import { experiments, lab } from '../lab/experiments.svelte'
  import Judge from '../lab/Judge.svelte'
  import { groups, type Result } from '../lab/probes'
  import { bring } from '../platform/files'
  import { clock } from '../state/clock.svelte'
  import { route } from '../state/route.svelte'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import { addPack } from '../state/trackers'
  import Icon from '../ui/Icon.svelte'

  const part = $derived(route.parts[1] || 'try')
  const tabs = [['try', 'Compare'], ['time', 'Time and data'], ['controls', 'Controls'], ['device', 'This browser'], ['inside', 'Inside']]

  async function copy(text: string, what: string) {
    await navigator.clipboard.writeText(text)
    say(`${what} copied`)
  }

  // Time machine
  let when = $state('')
  const jump = (ms: number) => clock.set(clock.now() + ms)
  const isMade = (x: { by?: string }) => x.by === 'demo'
  const made = $derived(store.all('span').filter(isMade).length + store.all('note').filter(isMade).length)
  async function fill(days: number) {
    const undo = store.step(() => {
      // Not what everyone wants to see when they only try it.
      for (const p of packs) if (!['cycle', 'attention', 'care'].includes(p.id)) addPack(p)
      bring(demo(days, clock.now()), 'demo')
    })
    await store.saved()
    say(`${days} days made up`, undo)
  }
  function clear() {
    const undo = store.step(() => {
      for (const n of store.all('note').filter(isMade)) store.remove('note', n.id)
      for (const s of store.all('span').filter(isMade)) store.remove('span', s.id)
    })
    say('Made-up data removed', undo)
  }

  // Probes
  let results = $state<Record<string, Result>>({})
  async function probe() {
    results = {}
    await Promise.all(groups.flatMap((g) => g.probes).map(async (p) => {
      try {
        results[p.id] = await p.run()
      } catch (e) {
        results[p.id] = { ok: 'no', say: e instanceof Error ? e.message.slice(0, 80) : String(e) }
      }
    }))
  }
  $effect(() => {
    // Probes read all kinds of state, none of which should start them again.
    if (part === 'device') untrack(() => void probe())
  })
  const report = () => [`${navigator.userAgent}`, '', ...groups.flatMap((g) => [`## ${g.name}`, ...g.probes.map((p) => `- ${{ yes: '✅', no: '❌', partly: '🟡' }[results[p.id]?.ok ?? 'no']} ${p.name}${results[p.id]?.say ? `: ${results[p.id].say}` : ''}`), ''])].join('\n')

  // Speed
  let speed = $state<{ name: string; ms: number }[]>([])
  let busy = $state(false)
  async function measure() {
    busy = true
    speed = []
    await new Promise((r) => setTimeout(r, 30))
    const time = <T,>(name: string, work: () => T): T => {
      const t = performance.now()
      const out = work()
      speed.push({ name, ms: performance.now() - t })
      return out
    }
    const d = time('Make up ten years', () => demo(3650, clock.now()))
    let n = 0
    const notes: Note[] = d.notes.map((x) => ({ ...x, id: `n${n++}` }))
    const spans: Span[] = d.spans.map(({ notes: own, ...s }) => {
      const id = `s${n++}`
      for (const x of own) notes.push({ ...x, id: `n${n++}`, span: id })
      return { ...s, id }
    })
    const trackers = packs.flatMap((p) => p.trackers).map((t) => ({ ...t, id: t.tag }) as Tracker)
    const first = time(`Read ${notes.length + spans.length} entries for the first time`, () => new Index(notes, spans, trackers, clock.now()))
    time('Again after one change', () => new Index(notes, spans, trackers, clock.now()))
    time('All insights', () => insights(first))
    busy = false
  }

  // Controls
  let values = $state<Record<string, Exact>>({})
  const sample: Record<string, Tracker> = {
    range: { id: 'x', tag: 'x', label: 'Energy', emoji: '⚡', colour: 'yellow', type: 'range', min: 1, max: 5, step: 1, minLabel: 'Flat', maxLabel: 'Buzzing' },
    value: { id: 'x', tag: 'x', label: 'Weight', emoji: '🪨', colour: 'blue', type: 'value', min: 0, max: 200, step: 2.5, unit: 'kg' },
    tick: { id: 'x', tag: 'x', label: 'Glasses', emoji: '💧', colour: 'blue', type: 'tick', min: 0, max: 12, step: 1 },
    yesno: { id: 'x', tag: 'x', label: 'Walked', emoji: '🚶', colour: 'green', type: 'yesno' },
    choice: { id: 'x', tag: 'x', label: 'Ate', emoji: '🍽️', colour: 'orange', type: 'choice', picks: ['breakfast', 'lunch', 'dinner', 'snack'] },
    timer: { id: 'x', tag: 'x', label: 'Sleep', emoji: '😴', colour: 'blue', type: 'timer' },
    text: { id: 'x', tag: 'x', label: 'Dream', emoji: '💭', colour: 'blue', type: 'text' },
  }
  const sampleFor = (id: string, types: string[]) => (id === 'glass' || id === 'tally' ? sample.tick : sample[types[0]])
  const usualFor = (t: Tracker) => ({ range: 3, value: 60, tick: 6, timer: 7.5 * HOUR })[t.type as 'range']

  // Inside
  let kind = $state<Kind>('note')
  const KINDS: Kind[] = ['note', 'span', 'tracker', 'board', 'theme', 'day', 'nudge', 'plugin', 'media', 'setting', 'noun', 'said', 'context', 'goal', 'dashboard', 'template']
</script>

<header><h1>Lab</h1><p class="dim small">Nothing in here is meant to stay. It is for finding out what should.</p></header>
<nav class="row wrap" aria-label="Lab">{#each tabs as [id, name] (id)}<a class={['chip', { on: part === id }]} href="#/lab/{id}">{name}</a>{/each}</nav>

{#if part === 'try'}
  <section class="card row spread">
    <span><b>Surprise me</b><br /><span class="small dim">Another combination every day, so that habit does not decide</span></span>
    <input type="checkbox" switch checked={lab.shuffle} onchange={(e) => lab.setShuffle(e.currentTarget.checked)} aria-label="Another combination every day" />
  </section>
  {#each experiments as e (e.id)}
    <section class="card stack">
      <h2>{e.question}</h2>
      <div class="opts">
        {#each e.options as o (o.id)}
          {const v = $derived(lab.verdicts[`${e.id}.${o.id}`])}
          <button type="button" class={['opt', { sel: lab.pick(e.id) === o.id }]} aria-pressed={lab.pick(e.id) === o.id} onclick={() => lab.choose(e.id, o.id)}><b>{o.name} {v ? { works: '👍', maybe: '🤔', doesnt: '👎' }[v.score] : ''}</b><span class="small dim">{o.idea}</span></button>
        {/each}
      </div>
      <Judge key="{e.id}.{lab.pick(e.id)}" />
      <a class="small" href={e.at}>See it</a>
      {#if e.id === 'form' || e.id === 'stop' || e.id === 'attach'}
        {const task = $derived({ form: 'answer questions', stop: 'stop a timer', attach: 'write a note' }[e.id]!)}
        {const r = $derived(lab.compare(task, e.id).filter((x) => x.n))}
        {#if r.length}<p class="small dim num">To {task}: {r.map((x) => `${x.option} ${(x.ms / 1000).toFixed(1)} s, ${x.taps} taps (${x.n}×)`).join(' · ')}</p>{/if}
      {/if}
    </section>
  {/each}
  <div class="row wrap">
    <button type="button" class="button main" onclick={() => copy(lab.report(), 'What you think')}>Copy what I think</button>
    <button type="button" class="button" onclick={() => copy(`${location.origin}${location.pathname}?x=${experiments.map((e) => `${e.id}.${lab.pick(e.id)}`).join(',')}#/now`, 'Link')}>Copy link to this setup</button>
  </div>
{:else if part === 'time'}
  <section class="card stack">
    <h2>Time machine</h2>
    <p class="num big">{new Date(clock.second).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</p>
    <div class="row wrap">{#each [[HOUR, '+1 hour'], [8 * HOUR, '+8 hours'], [DAY, '+1 day'], [7 * DAY, '+1 week']] as const as [ms, n] (n)}<button type="button" class="chip num" onclick={() => jump(ms)}>{n}</button>{/each}</div>
    <div class="row wrap" role="radiogroup" aria-label="Speed">{#each [[1, 'Normal'], [60, '1 s = 1 min'], [600, '1 s = 10 min'], [3600, '1 s = 1 h']] as const as [r, n] (r)}<button type="button" class="chip num" role="radio" aria-checked={clock.rate === r} onclick={() => clock.set(clock.now(), r)}>{n}</button>{/each}</div>
    <label class="small dim">Or go to<input type="datetime-local" value={when || new Date(clock.minute + offsetAt(clock.minute) * MIN).toISOString().slice(0, 16)} onchange={(e) => (when = e.currentTarget.value) && clock.set(new Date(when).getTime())} /></label>
    {#if clock.shifted}<button type="button" class="button" onclick={() => clock.back()}>Back to real time</button>{/if}
    <p class="small dim">Start sleep, set 1 s = 1 h, wait eight seconds, stop. That is a night.</p>
  </section>
  <section class="card stack">
    <h2>Made-up data</h2>
    <p class="small dim">With things to find in it: late coffee shortens sleep, short sleep lowers the mood, walks lift it, later laps get slower, energy rises during workouts. Vitamins do nothing, and nothing should be said about them.</p>
    <div class="row wrap">{#each [3, 10, 30, 120, 365] as d (d)}<button type="button" class="chip num" onclick={() => fill(d)}>{d} days</button>{/each}</div>
    {#if made}<button type="button" class="button" onclick={clear}>Remove {made} made-up entries</button>{/if}
  </section>
{:else if part === 'controls'}
  <p class="dim small">Every way to ask for a value. Data stays the same whichever is used, so each tracker can have its own. Judge the ones you feel something about.</p>
  <div class="gallery">
    {#each controls as c (c.id)}
      {const t = $derived(sampleFor(c.id, c.for))}
      {const View = $derived(c.view)}
      <section class="card stack">
        <div class="row spread"><h2>{c.name}</h2><span class="num dim">{typeof values[c.id] === 'number' && t.type === 'timer' ? human(values[c.id] as number) : (values[c.id] ?? '–')}</span></div>
        <View tracker={t} value={values[c.id] ?? null} usual={usualFor(t)} set={(v) => (values[c.id] = v)} />
        <p class="small dim">{c.idea}</p>
        <Judge key="control: {c.name}" />
      </section>
    {/each}
  </div>
{:else if part === 'device'}
  <div class="row"><button type="button" class="button small" onclick={probe}>Test again</button><button type="button" class="button small" onclick={() => copy(report(), 'Results')}>Copy results</button></div>
  {#each groups as g (g.name)}
    <section class="card">
      <h2>{g.name}</h2>
      {#each g.probes as p (p.id)}
        {const r = $derived(results[p.id])}
        <div class="probe"><span class={r?.ok}>{r ? { yes: '✓', no: '✕', partly: '~' }[r.ok] : '…'}</span><span><b>{p.name}</b>{#if r?.say}&nbsp;<span class="small num">{r.say}</span>{/if}<br /><span class="small dim">{p.use}</span></span></div>
      {/each}
    </section>
  {/each}
{:else}
  <section class="card stack">
    <h2>Speed with ten years of data</h2>
    {#each speed as s (s.name)}<div class="row spread"><span>{s.name}</span><b class="num">{s.ms.toFixed(0)} ms</b></div>{/each}
    <button type="button" class="button" disabled={busy} onclick={measure}>{busy ? 'Measuring…' : 'Measure'}</button>
  </section>
  <section class="card stack">
    <h2>What is stored</h2>
    <p class="small dim num">{store.size} rows. This device is {store.me.name} ({store.me.id}).</p>
    <div class="scroll">{#each KINDS as k (k)}<button type="button" class="chip" aria-pressed={kind === k} onclick={() => (kind = k)}>{k} <span class="num small">{store.all(k).length}</span></button>{/each}</div>
    {#each store.all(kind).slice(-20).toReversed() as x (x.id)}<details><summary class="cut small">{'text' in x ? x.text : 'label' in x ? x.label : 'tag' in x ? x.tag : 'name' in x ? x.name : x.id}</summary><pre>{JSON.stringify(store.raw(`${kind}:${x.id}`)?.row, null, 1)}</pre></details>{/each}
  </section>
  <a class="button" href="https://github.com/AJayClauGermany/nomie-2-time-it-prototyping" target="_blank" rel="noopener noreferrer"><Icon name="out" size={18} /> Source code</a>
{/if}

<style>
  .opts,
  .gallery {
    display: grid;
    gap: 8px;
    grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  }
  .gallery {
    gap: 12px;
    grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
  }
  .gallery .card {
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    min-width: 0;
    gap: 10px;
  }
  .opt {
    display: grid;
    align-content: start;
    padding: 9px 12px;
    border-radius: 10px;
    border: 1px solid var(--line);
  }
  .sel {
    border: 2px solid var(--ink);
    padding: 8px 11px;
  }
  .big {
    font-size: 1.3rem;
    font-weight: 700;
  }
  .probe {
    display: grid;
    grid-template-columns: 24px 1fr;
    gap: 6px;
    padding: 8px 0;
    border-bottom: 1px solid var(--line);
  }
  .probe:last-child {
    border: 0;
  }
  .probe > :first-child {
    font-weight: 800;
  }
  .no {
    color: var(--warn);
  }
  .yes {
    color: var(--green);
  }
  pre {
    background: var(--sunk);
    border-radius: 8px;
    padding: 8px;
    margin-top: 6px;
  }
  summary {
    min-height: 32px;
    align-content: center;
    cursor: pointer;
  }
</style>
