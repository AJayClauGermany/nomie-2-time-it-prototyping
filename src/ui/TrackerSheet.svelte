<script lang="ts">
  import { untrack } from 'svelte'
  import { show } from '../core/insights'
  import { toTag } from '../core/text'
  import { arithmetic } from '../core/text'
  import type { Colour, Tracker, TrackerType } from '../core/types'
  import { controlFor, fitting } from '../inputs/registry'
  import type { Answer } from '../inputs/shared'
  import { store } from '../state/store.svelte'
  import { board, place, removeTracker, shiftTile } from '../state/trackers'
  import Icon from './Icon.svelte'
  import Spark from './Spark.svelte'
  import { ui } from './ui.svelte'

  /** Everything about one thing that is tracked. Changes apply at once and can be tried right here. */
  let { tag, type }: { tag?: string; type?: TrackerType } = $props()

  const COLOURS: Colour[] = ['blue', 'orange', 'aqua', 'yellow', 'magenta', 'green', 'violet', 'red']
  const EMOJI: Record<TrackerType, string> = { timer: '⏱️', tick: '👆', range: '🎚️', value: '🔢', choice: '🔘', yesno: '✅', text: '✍️', form: '📝' }
  let name = $state('')
  let made = $state(untrack(() => tag))
  const t = $derived(made ? store.byTag.get(made) : undefined)
  let trial = $state<Answer>(null)
  const tile = $derived(made ? board().tiles.find((x) => x.tag === made) : undefined)
  const edit = (f: Partial<Tracker>) => made && store.put('tracker', made, f)

  const START: Record<TrackerType, Partial<Tracker>> = {
    timer: { ask: {} }, tick: {}, range: { min: 1, max: 5, step: 1 }, value: { min: 0, max: 100, step: 1 }, choice: { picks: ['one', 'two'] }, yesno: {}, text: {}, form: { items: [] },
  }
  function create(e: SubmitEvent) {
    e.preventDefault()
    let base = toTag(name)
    if (!base || !type) return
    while (store.byTag.has(base)) base += '_2'
    const used = new Map(COLOURS.map((c) => [c, store.trackers.filter((x) => x.colour === c).length]))
    const colour = COLOURS.toSorted((a, b) => used.get(a)! - used.get(b)!)[0]
    store.put('tracker', base, { tag: base, label: name.trim(), emoji: EMOJI[type], colour, type, ...START[type] })
    place(base, type === 'timer' ? 2 : 1)
    made = base
  }
  const others = $derived(store.trackers.filter((x) => x.tag !== made && x.type !== 'timer' && x.type !== 'form' && !x.formula))
  const toggle = (list: string[] | undefined, x: string) => (list?.includes(x) ? list.filter((y) => y !== x) : [...(list ?? []), x])
  const number = (e: Event) => {
    const n = Number((e.currentTarget as HTMLInputElement).value)
    return Number.isFinite(n) ? n : undefined
  }
  const formulaOk = $derived(!t?.formula || arithmetic(t.formula, (n) => (store.byTag.has(n) ? 1.5 : null)) !== null)
</script>

{#if !made}
  <form class="stack" onsubmit={create}>
    <!-- svelte-ignore a11y_autofocus (the sheet was opened to type this) -->
    <label>What is it called?<input bind:value={name} autofocus required maxlength="40" placeholder={type === 'timer' ? 'Reading' : type === 'tick' ? 'Coffee' : type === 'range' ? 'Pain' : 'Name'} /></label>
    <button class="button main" disabled={!toTag(name)}>Add {name.trim()}</button>
  </form>
{:else if t}
  <div class="stack" style:--c="var(--{t.colour})">
    <div class="row">
      <input class="emoji" aria-label="Emoji" value={t.emoji} maxlength="8" onchange={(e) => edit({ emoji: e.currentTarget.value || '•' })} />
      <input class="grow" aria-label="Name" value={t.label} maxlength="40" onchange={(e) => e.currentTarget.value.trim() && edit({ label: e.currentTarget.value.trim() })} />
    </div>
    <div class="row colours" role="radiogroup" aria-label="Colour">
      {#each COLOURS as c (c)}<button type="button" role="radio" aria-checked={t.colour === c} aria-label={c} style:--x="var(--{c})" onclick={() => edit({ colour: c })}></button>{/each}
    </div>
    <Spark tag={t.tag} />

    {#if !t.formula && !['timer', 'form', 'tick'].includes(t.type)}
      <section>
        <h3>How it asks</h3>
        <p class="small dim">The data stays the same, so try them.</p>
        <div class="gallery">
          {#each fitting(t) as c (c.id)}
            {const View = $derived(c.view)}
            {const on = $derived(controlFor(t).id === c.id)}
            <div class={['opt', { on }]}>
              <button type="button" class="row spread" aria-pressed={on} onclick={() => edit({ input: c.id })}><b>{c.name}</b>{#if on}<Icon name="check" size={18} />{:else}<span class="small dim">Use</span>{/if}</button>
              <p class="small dim">{c.idea}</p>
              <View tracker={t} value={trial} usual={store.ix.usual(t.tag)} set={(v) => (trial = v)} />
            </div>
          {/each}
        </div>
      </section>
    {/if}

    {#if t.type === 'range' || t.type === 'value'}
      <div class="four">
        <label class="small dim">From<input type="number" value={t.min ?? 0} step="any" onchange={(e) => edit({ min: number(e) })} /></label>
        <label class="small dim">To<input type="number" value={t.max ?? 100} step="any" onchange={(e) => edit({ max: number(e) })} /></label>
        <label class="small dim">Steps of<input type="number" value={t.step ?? 1} min="0" step="any" onchange={(e) => edit({ step: number(e) || 1 })} /></label>
        <label class="small dim">Unit<input value={t.unit ?? ''} onchange={(e) => edit({ unit: e.currentTarget.value.trim() || undefined })} /></label>
      </div>
      {#if t.type === 'range'}
        <div class="two">
          <label class="small dim">Low end<input value={t.minLabel ?? ''} placeholder="Calm" onchange={(e) => edit({ minLabel: e.currentTarget.value.trim() || undefined })} /></label>
          <label class="small dim">High end<input value={t.maxLabel ?? ''} placeholder="Tense" onchange={(e) => edit({ maxLabel: e.currentTarget.value.trim() || undefined })} /></label>
        </div>
      {/if}
    {/if}
    {#if t.type === 'value' || t.type === 'range'}
      <label class="small dim">Several in a day
        <select value={t.math ?? (t.type === 'range' ? 'mean' : 'sum')} onchange={(e) => edit({ math: e.currentTarget.value as 'sum' | 'mean' })}><option value="sum">are added up</option><option value="mean">are averaged</option></select>
      </label>
    {/if}
    {#if t.type === 'choice'}
      <label class="small dim">Choices, one a line<textarea rows="3" value={(t.picks ?? []).join('\n')} onchange={(e) => edit({ picks: [...new Set(e.currentTarget.value.split('\n').map((x) => x.replace(/[()]/g, '').trim()).filter(Boolean))] })}></textarea></label>
    {/if}

    {#if t.type === 'form'}
      <section>
        <h3>Asked together</h3>
        <div class="row wrap">{#each others as o (o.tag)}<button type="button" class="chip" aria-pressed={t.items?.includes(o.tag) ?? false} onclick={() => edit({ items: toggle(t.items, o.tag) })}>{o.emoji} {o.label}</button>{/each}</div>
        {#if !others.length}<p class="dim small">Add something to ask about first.</p>{/if}
      </section>
    {/if}
    {#if t.type === 'timer'}
      {#each [['start', 'Ask when it starts', 'A plan, a warm-up, how you feel'], ['lap', 'Laps', 'Sets, chapters, rounds'], ['end', 'Ask when it ends', 'How it went, to compare with before']] as const as [m, title, about] (m)}
        <section>
          <div class="row spread">
            <h3>{title}</h3>
            {#if m === 'lap'}<label class="row small"><input type="checkbox" checked={t.ask?.lap !== undefined} onchange={(e) => edit({ ask: { ...t.ask, lap: e.currentTarget.checked ? [] : undefined } })} /> Lap button</label>{/if}
          </div>
          <p class="small dim">{about}</p>
          {#if m !== 'lap' || t.ask?.lap}
            <div class="row wrap">{#each others as o (o.tag)}<button type="button" class="chip" aria-pressed={t.ask?.[m]?.includes(o.tag) ?? false} onclick={() => edit({ ask: { ...t.ask, [m]: toggle(t.ask?.[m], o.tag) } })}>{o.emoji} {o.label}</button>{/each}</div>
          {/if}
        </section>
      {/each}
      <label class="small dim">Takes turns with others in
        <input value={t.lane ?? ''} placeholder="Nothing: runs beside everything" list="lanes" onchange={(e) => edit({ lane: e.currentTarget.value.trim() || undefined })} />
        <datalist id="lanes">{#each new Set(store.trackers.map((x) => x.lane).filter(Boolean)) as l (l)}<option value={l}></option>{/each}</datalist>
      </label>
    {/if}
    {#if t.type === 'value' || t.type === 'tick'}
      <label class="small dim">Worked out from others, instead of asked
        <input value={t.formula ?? ''} placeholder="8 - sleep" onchange={(e) => edit({ formula: e.currentTarget.value.trim() || undefined })} aria-invalid={!formulaOk} />
        {#if !formulaOk}<span class="warn">This cannot be worked out. Use tags, numbers and + − * / ( )</span>{:else if t.formula}<span>Latest: {[...store.ix.daily(t.tag).values()].slice(-1).map((v) => show(store.ix, t.tag, v))[0] ?? 'no day with all of them yet'}</span>{/if}
      </label>
    {/if}
    {#if t.type !== 'text' && t.type !== 'form' && t.type !== 'choice'}
      <div class="row spread small"><span class="dim">For you, better is</span>
        <span class="row">{#each [['up', 'more'], ['down', 'less'], [undefined, 'neither']] as const as [g, n] (n)}<button type="button" class="chip" aria-pressed={t.good === g} onclick={() => edit({ good: g })}>{n}</button>{/each}</span>
      </div>
    {/if}
    <div class="row spread wrap">
      <span class="row small"><span class="dim">On Now</span>
        {#each [[0, 'no'], [1, 'single'], [2, 'double']] as const as [s, n] (s)}{#if !(s === 1 && t.type === 'timer')}<button type="button" class="chip" aria-pressed={(tile?.size ?? 0) === s} onclick={() => place(t.tag, s)}>{n}</button>{/if}{/each}
      </span>
      {#if tile}<span class="row"><button type="button" class="chip" aria-label="Move earlier" onclick={() => shiftTile(t.tag, -1)}><Icon name="up" size={18} /></button><button type="button" class="chip" aria-label="Move later" onclick={() => shiftTile(t.tag, 1)}><Icon name="down" size={18} /></button></span>{/if}
    </div>
    <div class="row spread">
      <button type="button" class="button small danger" onclick={() => (ui.close(), removeTracker(t))}><Icon name="trash" size={16} /> Remove</button>
      <span class="small dim">Written as <code>#{t.tag}</code></span>
    </div>
  </div>
{:else}
  <div class="stack">
    <p>#{made} was only ever typed. Give it a name to choose how it looks and asks.</p>
    <button type="button" class="button main" onclick={() => store.put('tracker', made!, { tag: made!, label: store.tracker(made!).label, emoji: '•', colour: 'blue', type: store.tracker(made!).type })}>Set it up</button>
  </div>
{/if}

<style>
  .emoji {
    width: 58px !important;
    text-align: center;
    padding: 0 !important;
  }
  .colours {
    justify-content: space-between;
  }
  .colours button {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--x);
  }
  .colours [aria-checked='true'] {
    outline: 3px solid var(--ink);
    outline-offset: 2px;
  }
  .gallery {
    display: grid;
    gap: 10px;
    margin-top: 8px;
  }
  .opt {
    padding: 4px 12px 12px;
    border-radius: 12px;
    border: 1px solid var(--line);
    display: grid;
    gap: 6px;
  }
  .opt.on {
    border: 2px solid var(--ink);
  }
  .opt > button {
    min-height: 40px;
  }
  .four {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  section {
    display: grid;
    gap: 6px;
  }
  .warn {
    color: var(--warn);
  }
</style>
