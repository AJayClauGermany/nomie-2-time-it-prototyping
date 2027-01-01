<script lang="ts">
  import { show } from '../core/insights'
  import { HOUR } from '../core/time'
  import { store } from '../state/store.svelte'
  import { barPath, byWeekday, weekdayName } from './charts'
  import Plot, { hourTicks, niceTicks, type Col } from './Plot.svelte'
  let { tag }: { tag: string } = $props()
  const t = $derived(store.tracker(tag))
  const data = $derived(byWeekday(store.past, tag, store.settings.weekStart))
  const isTime = $derived(store.past.isTime(tag))
  const max = $derived(Math.max(...data.map((d) => d.v), 1e-6) * 1.12)
  const ticks = $derived((isTime ? hourTicks(0, max, HOUR) : niceTicks(0, max)).map((v) => ({ v, text: isTime ? (v % HOUR ? `${Math.round(v / 60_000)}m` : `${v / HOUR}h`) : String(v) })))
  const cols = $derived<Col[]>(data.map((d) => ({ key: String(d.d), title: weekdayName(d.d), tick: weekdayName(d.d), cells: [{ name: 'Middle value', text: show(store.past, tag, d.v) }, { name: 'days', text: String(d.n) }] })))
</script>

<Plot {cols} domain={[0, max]} {ticks} label="{t.label} by day of the week">
  {#snippet marks({ x, bar, y })}
    {#each data as d, i (d.d)}{#if d.v}<path d={barPath(x(i), bar, y(0), y(d.v))} style:fill="var(--{t.colour})" />{/if}{/each}
  {/snippet}
</Plot>
