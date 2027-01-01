<script lang="ts">
  import { cue } from './feedback.svelte'
  import { grouped, pickText } from './picks'
  import type { InputProps } from './shared'
  let { tracker, value, set }: InputProps = $props()
  const on = $derived(Array.isArray(value) ? value : value === null ? [] : [value])
  const picks = $derived(tracker.picks ?? [])
  let query = $state('')
  const groups = $derived(grouped(picks, query))
  function tap(p: string) {
    if (!tracker.many) set(on.includes(p) ? null : p)
    else {
      const next = picks.filter((x) => (x === p) !== on.includes(x))
      set(next.length ? next : null)
    }
    cue('press')
  }
</script>

{#if picks.length > 12}<input type="search" bind:value={query} placeholder="Find" aria-label="Find in {tracker.label}" />{/if}
<div class="stack" role={tracker.many ? 'group' : 'radiogroup'} aria-label={tracker.label}>
  {#each groups as g (g.name)}
    {#if g.name}<span class="small dim">{g.name}</span>{/if}
    <div class="row wrap">
      {#each g.picks as p (p)}<button type="button" class="chip" role={tracker.many ? 'checkbox' : 'radio'} aria-checked={on.includes(p)} onclick={() => tap(p)}>{pickText(p)}</button>{/each}
    </div>
  {/each}
</div>

<style>
  .stack {
    gap: 6px;
  }
  input {
    margin-bottom: 8px;
  }
</style>
