<script lang="ts">
  import { untrack } from 'svelte'
  import { newId } from '../core/id'
  import { RANGES } from '../core/periods'
  import { HOUR } from '../core/time'
  import type { Colour, Range, Widget, WidgetType } from '../core/types'
  import { WIDGETS, widgetOf } from '../core/widgets'
  import { putWidgets } from '../state/dashboards'
  import { sources } from '../state/sources'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import { ui } from './ui.svelte'
  import WidgetCard from './WidgetCard.svelte'
  /** What one thing on a dashboard shows. Seen below while it is put together. */
  let { board, id }: { board: string; id?: string } = $props()
  const d = $derived(store.get('dashboard', board))
  const old = untrack(() => d?.widgets.find((w) => w.id === id))
  const all = sources()
  const plugins = $derived(store.all('plugin').filter((p) => p.on))
  let type = $state<WidgetType>(old?.type ?? 'value')
  let of = $state(old ? (old.of ?? '') : (all[0]?.of ?? ''))
  let range = $state<Range>(old?.range ?? 'last-7')
  let wide = $state(old?.wide ?? false)
  let text = $state(old?.text ?? '')
  let usual = $state(old?.usual ?? false)
  let plugin = $state(old?.plugin ?? '')
  const is = $derived(widgetOf(type))
  const scale = $derived(of && !/^[@+=]/.test(of) && store.ix.isTime(of) ? HOUR : 1)
  const wasScale = old?.of && !/^[@+=]/.test(old.of) && untrack(() => store.ix.isTime(old.of!)) ? HOUR : 1
  let at = $state<number | null>(old?.line ? old.line.at / wasScale : null)
  let above = $state<Colour | ''>(old?.line?.above ?? 'green')
  let below = $state<Colour | ''>(old?.line?.below ?? 'orange')
  const COLOURS: Colour[] = ['blue', 'orange', 'aqua', 'yellow', 'magenta', 'green', 'violet', 'red']
  const free = $derived(type === 'note' || type === 'map')
  const w = $derived<Widget>({
    id: old?.id ?? 'new', type, ...(is.of && of ? { of } : {}), ...(is.range ? { range } : {}), ...(wide ? { wide } : {}), ...(text.trim() ? { text: text.trim() } : {}),
    ...(type === 'value' && usual ? { usual } : {}), ...(type === 'plugin' ? { plugin: plugin || plugins[0]?.id } : {}),
    ...(is.line && at !== null && Number.isFinite(at) ? { line: { at: at * scale, ...(above ? { above } : {}), ...(below ? { below } : {}) } } : {}),
  })
  const fine = $derived(!!d && (!is.of || free || !!of) && (type !== 'text' || !!text.trim()) && (type !== 'plugin' || plugins.length > 0))
  function save(e: SubmitEvent) {
    e.preventDefault()
    const undo = store.step(() => putWidgets(board, old ? d!.widgets.map((x) => (x.id === old.id ? w : x)) : [...d!.widgets, { ...w, id: newId() }]))
    say(old ? 'Changed' : 'Added', undo)
    ui.close()
  }
</script>

<form class="stack" onsubmit={save}>
  <div class="kinds" role="radiogroup" aria-label="What to show">
    {#each WIDGETS.filter((x) => x.type !== 'plugin' || plugins.length || type === 'plugin') as x (x.type)}<button type="button" role="radio" aria-checked={type === x.type} onclick={() => { type = x.type; if (['bar', 'line', 'map', 'day', 'goals', 'text', 'todos', 'focus', 'positivity'].includes(x.type)) wide = true }}><b>{x.name}</b><span class="small dim">{x.about}</span></button>{/each}
  </div>
  {#if is.of}<label class="small dim">Of<select bind:value={of}>{#if free}<option value="">Anything</option>{/if}{#each [...Map.groupBy(all, (x) => x.group)] as [g, items] (g)}<optgroup label={g}>{#each items as x (x.of)}<option value={x.of}>{x.text}</option>{/each}</optgroup>{/each}</select></label>{/if}
  {#if is.range}<label class="small dim">Over<select bind:value={range}>{#each RANGES as [k, n] (k)}<option value={k}>{n}</option>{/each}</select></label>{/if}
  {#if type === 'plugin'}<label class="small dim">Which<select bind:value={() => plugin || (plugins[0]?.id ?? ''), (v) => (plugin = v)}>{#each plugins as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select></label>
  {:else if type === 'text'}<label class="small dim">Text, also with **Markdown**<textarea rows="4" bind:value={text}></textarea></label>
  {:else}<label class="small dim">Heading, if it should be another<input bind:value={text} maxlength="60" /></label>{/if}
  {#if type === 'value'}<label class="row"><input type="checkbox" bind:checked={usual} /> Say what is usual</label>{/if}
  {#if is.line}
    <details open={at !== null || undefined}><summary>Another colour above and below</summary>
      <div class="three">
        <label class="small dim">{scale === 1 ? 'Line at' : 'Hours'}<input type="number" step="any" bind:value={at} /></label>
        {#each [['Above', () => above, (v: Colour | '') => (above = v)], ['Below', () => below, (v: Colour | '') => (below = v)]] as const as [name, get, set] (name)}<label class="small dim">{name}<select bind:value={get, set}><option value="">As it is</option>{#each COLOURS as c (c)}<option value={c}>{c}</option>{/each}</select></label>{/each}
      </div>
    </details>
  {/if}
  <label class="row"><input type="checkbox" bind:checked={wide} /> Across the whole width</label>
  {#if fine}<div class="try" inert><WidgetCard {w} /></div>{/if}
  <button class="button main" disabled={!fine}>{old ? 'Save' : 'Add to the dashboard'}</button>
</form>

<style>
  .kinds {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .kinds button {
    display: grid;
    align-content: start;
    min-height: 56px;
    padding: 8px 12px;
    border-radius: 12px;
    background: var(--sunk);
    text-align: left;
  }
  .kinds [aria-checked='true'] {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .three {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }
  summary {
    min-height: 44px;
    align-content: center;
    cursor: pointer;
  }
  .try {
    border: 1px dashed var(--line);
    border-radius: var(--r);
  }
</style>
