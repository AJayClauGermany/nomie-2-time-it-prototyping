<script lang="ts">
  import { show } from '../core/insights'
  import { store } from '../state/store.svelte'
  /** The last two weeks of one thing, small enough to sit anywhere. */
  let { tag, days = 14 }: { tag: string; days?: number } = $props()
  const list = $derived(store.ix.recentDays(days).map((d) => ({ d, v: store.ix.daily(tag).get(d) })))
  const max = $derived(Math.max(...list.map((x) => x.v ?? 0), 1e-9))
  // Without a 0 to stand on, only where it is says something, not how tall.
  const flat = $derived(!store.ix.isTime(tag) && !['sum', 'rise'].includes(store.ix.wayOf(tag)) && store.tracker(tag).type !== 'range')
  const seen = $derived(list.flatMap((x) => (x.v === undefined ? [] : [x.v])))
  const low = $derived(flat && seen.length ? Math.min(...seen) : 0)
  const tall = (v: number) => (flat ? 14 + ((v - low) / Math.max(max - low, 1e-9)) * 80 : Math.max(6, (v / max) * 100))
  const any = $derived(list.some((x) => x.v))
</script>

{#if any}
  <div class="spark" role="img" aria-label="Last {days} days">
    {#each list as x (x.d)}<i class={{ flat: flat && x.v !== undefined }} title="{x.d}: {x.v === undefined ? '–' : show(store.ix, tag, x.v)}" style:height="{x.v ? tall(x.v) : 0}%"></i>{/each}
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
  .flat {
    background: none;
    border-top: 5px solid var(--c);
    border-radius: 3px;
  }
</style>
