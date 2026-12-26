<script lang="ts">
  import { toTag } from '../core/text'
  import { isUnder, lineOf } from '../core/tree'
  import { kindsOf } from '../state/log'
  import { store } from '../state/store.svelte'
  import Icon from './Icon.svelte'
  /** Goes from general to particular, one row at a time. Stopping early is fine: less detail is not wrong. */
  let { top, name = $bindable() }: { top: string; name: string } = $props()
  const FEW = 6
  let all = $state<Record<string, boolean>>({})
  let adding = $state('')
  let fresh = $state('')
  const levels = $derived(lineOf(name).filter((t) => t === top || isUnder(t, top)).toReversed())
  function add(e: SubmitEvent) {
    e.preventDefault()
    const leaf = toTag(fresh)
    if (leaf) name = `${adding}.${leaf}`
    adding = fresh = ''
  }
</script>

{#each levels as level (level)}
  {const list = $derived([...new Set([...kindsOf(level), ...levels.filter((l) => isUnder(l, level) && !l.slice(level.length + 1).includes('.'))])])}
  {const shown = $derived(all[level] ? list : list.filter((k, i) => i < FEW || k === name || isUnder(name, k)))}
  {#if list.length || level === name}
    <div class="level row wrap" role="group" aria-label="Kinds of {store.tracker(level).label}">
      {#each shown as k (k)}
        {const on = $derived(k === name || isUnder(name, k))}
        <button type="button" class="chip" aria-pressed={on} onclick={() => (name = on ? level : k)}>{store.tracker(k).label}</button>
      {/each}
      {#if list.length > shown.length}<button type="button" class="chip quiet" onclick={() => (all[level] = true)}>{list.length - shown.length} more</button>{/if}
      {#if adding === level}
        <!-- svelte-ignore a11y_autofocus (the button was pressed to type this) -->
        <form class="row grow" onsubmit={add}><input bind:value={fresh} autofocus maxlength="40" aria-label="Another kind of {store.tracker(level).label}" /><button class="button small" disabled={!toTag(fresh)}>Add</button></form>
      {:else}<button type="button" class="chip quiet" aria-label="Another kind of {store.tracker(level).label}" onclick={() => (adding = level)}><Icon name="plus" size={15} />{list.length ? '' : 'More exact'}</button>{/if}
    </div>
  {/if}
{/each}

<style>
  .level + .level {
    margin-left: 14px;
    padding-left: 10px;
    border-left: 2px solid var(--line);
  }
  .quiet {
    background: none;
    color: var(--dim);
    padding: 0 9px;
  }
</style>
