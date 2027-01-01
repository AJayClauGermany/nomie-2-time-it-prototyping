<script lang="ts">
  import { low } from '../lang/lang'
  import { weekdays } from '../core/periods'
  import { clock as clockText } from '../core/time'
  import { store } from '../state/store.svelte'
  import { hours, weekdayName } from './charts'
  /** When in the week something happens. One hue, darker for more often. */
  let { tag }: { tag: string } = $props()
  const t = $derived(store.tracker(tag))
  const grid = $derived(hours(store.past, tag))
  const h12 = $derived(store.settings.hour12)
  let on = $state('')
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (the label says the same) -->
<div class="heat" style:--c="var(--{t.colour})" onpointerover={(e) => (on = (e.target as HTMLElement).title)} role="img" aria-label="Hours of the week with {low(t.label)}">
  {#each weekdays(store.settings.weekStart) as d (d)}
    <span class="small dim">{weekdayName(d)}</span>
    {#each grid[d] as v, h (h)}<i style:--v="{Math.round(v * 100)}%" title="{weekdayName(d)} {clockText(h * 60, h12)}: {Math.round(v * 100)}% of weeks"></i>{/each}
  {/each}
  <span></span>
  {#each [0, 6, 12, 18] as h (h)}<small class="dim num">{clockText(h * 60, h12).replace(':00', '')}</small>{/each}
</div>
<p class="small dim num">{on || 'Darker means in more weeks'}</p>

<style>
  .heat {
    display: grid;
    grid-template-columns: 40px repeat(24, 1fr);
    gap: 2px;
    align-items: center;
  }
  i {
    height: 20px;
    border-radius: 3px;
    background: color-mix(in oklab, var(--c) var(--v), var(--sunk));
  }
  small {
    grid-column: span 6;
    font-size: 0.78rem;
  }
</style>
