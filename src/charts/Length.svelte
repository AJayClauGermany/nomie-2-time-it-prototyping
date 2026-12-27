<script lang="ts">
  import { show } from '../core/insights'
  import { median } from '../core/stats'
  import { HOUR } from '../core/time'
  import { covers } from '../core/contexts'
  import { titleOf } from '../state/contexts'
  import { store } from '../state/store.svelte'
  import { barPath, dayName, dayTick } from './charts'
  import Plot, { hourTicks, niceTicks, type Col } from './Plot.svelte'
  let { tag, days = 28 }: { tag: string; days?: number } = $props()
  const t = $derived(store.tracker(tag))
  const list = $derived(store.past.recentDays(days))
  const daily = $derived(store.past.daily(tag))
  const isTime = $derived(store.past.isTime(tag))
  const dots = $derived(t.type === 'range')
  const values = $derived(list.map((d) => daily.get(d)))
  const have = $derived([...daily.values()].slice(-60))
  const mid = $derived(have.length >= 3 ? median(have) : undefined)
  const min = $derived(dots ? (t.min ?? 1) : Math.min(0, ...values.map((v) => v ?? 0)))
  const max = $derived(dots ? (t.max ?? 5) : Math.max(...values.map((v) => v ?? 0), isTime ? HOUR / 4 : 1) * 1.05)
  const ticks = $derived((isTime ? hourTicks(min, max, HOUR) : niceTicks(min, max)).map((v) => ({ v, text: isTime ? (v % HOUR ? `${Math.round(v / (HOUR / 60))}m` : `${v / HOUR}h`) : String(v) })))
  const lasting = $derived(store.past.episodes.filter((e) => !e.brief))
  const shade = $derived(list.map((d) => [...new Set(lasting.filter((e) => covers(e, d)).map((e) => titleOf(e.name)))].join(', ') || undefined))
  const cols = $derived<Col[]>(list.map((d, i) => ({ key: d, title: dayName(d), tick: dayTick(d), cells: [{ name: t.label, text: values[i] === undefined ? '–' : show(store.past, tag, values[i]) }] })))
</script>

<Plot {cols} {shade} domain={[min, max]} {ticks} label="{t.label} a day, last {days} days" note={mid === undefined ? '' : `┄ usual ${show(store.past, tag, mid)}`}>
  {#snippet marks({ x, bar, y, w, on })}
    {#each values as v, i (list[i])}
      {#if v !== undefined}
        {#if dots}<circle cx={x(i)} cy={y(v)} r="4.5" style:fill="var(--{t.colour})" stroke="var(--card)" stroke-width="2" />
        {:else if v}<path d={barPath(x(i), Math.min(bar, 24), y(0), y(v))} style:fill="var(--{t.colour})" opacity={on < 0 || on === i ? 1 : 0.55} />{/if}
      {/if}
    {/each}
    {#if mid !== undefined}
      <line x1={x(0) - 8} x2={x(0) + w} y1={y(mid)} y2={y(mid)} class="mid" />
    {/if}
  {/snippet}
</Plot>

<style>
  .mid {
    stroke: var(--ink);
    stroke-width: 1.5;
    stroke-dasharray: 4 4;
  }
</style>
