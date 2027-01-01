<script lang="ts">
  import { exportCsv } from '../platform/files'
  import { store } from '../state/store.svelte'
  /** Which table, of when and of what. Without a choice, everything is in it. */
  let logs = $state(false)
  let from = $state('')
  let until = $state('')
  let tags = $state<string[]>([])
  const all = $derived([...store.ix.samples.keys()].filter((t) => logs || store.ix.def(t)?.type !== 'text').sort((a, b) => store.tracker(a).label.localeCompare(store.tracker(b).label)))
  const toggle = (t: string) => (tags = tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])
</script>

<div class="stack in">
  <div class="row wrap" role="radiogroup" aria-label="Rows">
    <button type="button" class="chip" role="radio" aria-checked={!logs} onclick={() => (logs = false)}>A row for each day</button>
    <button type="button" class="chip" role="radio" aria-checked={logs} onclick={() => (logs = true)}>A row for each time</button>
  </div>
  <p class="small dim">{logs ? 'Every value with its time, note, people and place. Notes without a value are in it too, unless you choose below.' : 'One column for each thing, added up or averaged as in the app.'}</p>
  <div class="two"><label class="small dim">From<input type="date" bind:value={from} max={until || store.today} /></label><label class="small dim">Until<input type="date" bind:value={until} min={from} /></label></div>
  <details>
    <summary class="small">{tags.length ? `Only ${tags.length}: ${tags.map((t) => store.tracker(t).label).join(', ')}` : 'Everything you track. Choose…'}</summary>
    <div class="row wrap">{#each all as t (t)}{const tr = $derived(store.tracker(t))}<button type="button" class="chip" aria-pressed={tags.includes(t)} onclick={() => toggle(t)}>{tr.emoji} {tr.label}</button>{/each}</div>
  </details>
  <div><button type="button" class="button main small" onclick={() => exportCsv({ ...(from ? { from } : {}), ...(until ? { until } : {}), ...(tags.length ? { tags: [...tags] } : {}) }, logs)}>Save the table</button></div>
</div>

<style>
  .in {
    border-top: 1px solid var(--line);
    padding-top: 12px;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  summary {
    padding: 10px 0;
  }
</style>
