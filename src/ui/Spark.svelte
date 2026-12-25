<script lang="ts">
  import { show } from '../core/insights'
  import { store } from '../state/store.svelte'
  /** The last two weeks of one thing, small enough to sit anywhere. */
  let { tag, days = 14 }: { tag: string; days?: number } = $props()
  const list = $derived(store.ix.recentDays(days).map((d) => ({ d, v: store.ix.daily(tag).get(d) })))
  const max = $derived(Math.max(...list.map((x) => x.v ?? 0), 1e-9))
  const any = $derived(list.some((x) => x.v))
</script>

{#if any}
  <div class="spark" role="img" aria-label="Last {days} days">
    {#each list as x (x.d)}<i title="{x.d}: {x.v === undefined ? '–' : show(store.ix, tag, x.v)}" style:height="{x.v ? Math.max(6, (x.v / max) * 100) : 0}%"></i>{/each}
  </div>
{/if}

<style>
  .spark {
    display: flex;
    align-items: flex-end;
    gap: 2px;
    height: 44px;
    border-bottom: 1px solid var(--line);
  }
  i {
    flex: 1;
    max-width: 24px;
    border-radius: 3px 3px 0 0;
    background: var(--c);
  }
</style>
