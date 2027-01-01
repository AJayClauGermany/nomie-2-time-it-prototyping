<script lang="ts">
  import { rangeOf } from '../core/periods'
  import { levelOf, mood } from '../core/positivity'
  import { dayRange } from '../core/time'
  import type { Range } from '../core/types'
  import { store } from '../state/store.svelte'
  /** How much of it was good. The words beside it say the same as the colours. */
  let { range = 'last-30', bare = false }: { range?: Range; /** Inside something that has a frame already. */ bare?: boolean } = $props()
  const m = $derived(mood(store.ix, new Set(dayRange(...rangeOf(range, store.today, store.settings.weekStart)))))
  const parts = $derived([{ id: 'green', name: 'good', n: m.good }, { id: 'line', name: 'neutral', n: m.neutral }, { id: 'orange', name: 'not good', n: m.bad }])
</script>

<section class={['stack', { card: !bare }]}>
  {#if !bare}<h2>The last 30 days</h2>{/if}
  {#if m.all.length}
    <p class="big">{levelOf(m.mean!).emoji} {levelOf(m.mean!).name}<span class="dim small num"> {m.mean! > 0 ? '+' : ''}{m.mean!.toFixed(1)} on average</span></p>
    <div class="bar" role="img" aria-label={parts.map((p) => `${p.n} ${p.name}`).join(', ')}>{#each parts as p (p.id)}{#if p.n}<i style:flex={p.n} style:background="var(--{p.id})"></i>{/if}{/each}</div>
    <p class="row wrap small">{#each parts as p (p.id)}<span class="num"><i class="dot" style:background="var(--{p.id})"></i> {p.n} {p.name}</span>{/each}</p>
  {:else}<p class="dim">Nothing with an opinion behind it.</p>{/if}
</section>

<style>
  .stack {
    gap: 8px;
  }
  .big {
    font-weight: 650;
  }
  .bar {
    display: flex;
    gap: 2px;
    height: 12px;
  }
  .bar i {
    border-radius: 4px;
    min-width: 4px;
  }
  .dot {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
</style>
