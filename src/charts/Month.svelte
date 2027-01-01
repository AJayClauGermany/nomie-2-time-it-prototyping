<script lang="ts">
  import { locale } from '../lang/lang'
  import { addMonths, monthGrid, monthOf, weekdays } from '../core/periods'
  import { sourceOf } from '../core/source'
  import { store } from '../state/store.svelte'
  import Icon from '../ui/Icon.svelte'
  import { dayName, dayTick, weekdayName } from './charts'
  /** One thing as a calendar, darker for more. A day with a 0 is there, and differs from one without anything. */
  let { of, name }: { of: string; name: string } = $props()
  let month = $state(monthOf(store.today))
  const s = $derived(sourceOf(store.ix, of))
  const grid = $derived(monthGrid(month, store.settings.weekStart))
  /** By what is usual, so that one odd day does not make all others pale. */
  const sorted = $derived([...s.days.values()].filter((v) => v !== 0).sort((a, b) => a - b))
  const [low, high] = $derived([s.way === 'sum' || s.way === 'rise' ? 0 : (sorted[Math.floor(sorted.length * 0.05)] ?? 0), sorted[Math.floor(sorted.length * 0.95)] ?? 1])
  const shade = (v: number) => Math.round(18 + 82 * Math.max(0, Math.min(1, high === low ? 1 : (v - low) / (high - low))))
  const title = $derived(new Date(`${month}T12:00`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }))
  const times = $derived(grid.flat().filter((d) => d.slice(0, 7) === month.slice(0, 7) && s.days.get(d)).length)
</script>

<div class="row spread">
  <button type="button" class="chip" aria-label="Month before" disabled={month <= (store.ix.days[0] ?? month)} onclick={() => (month = addMonths(month, -1))}><Icon name="left" size={18} /></button>
  <b role="status">{title}</b>
  <button type="button" class="chip" aria-label="Month after" disabled={month >= monthOf(store.today)} onclick={() => (month = addMonths(month, 1))}><Icon name="right" size={18} /></button>
</div>
<table style:--c="var(--{s.colour})" aria-label="{name}, {title}">
  <thead><tr>{#each weekdays(store.settings.weekStart) as d (d)}<th class="small dim">{weekdayName(d)}</th>{/each}</tr></thead>
  <tbody>
    {#each grid as week (week[0])}
      <tr>{#each week as d (d)}
        {const v = $derived(s.days.get(d))}
        <td class={{ other: d.slice(0, 7) !== month.slice(0, 7) }}>{#if d <= store.today}<a href="#/days/{d}" class={['num', { on: !!v, zero: v === 0, today: d === store.today, deep: v !== undefined && shade(v) > 60 }]} style:--v="{v ? shade(v) : 0}%" aria-label="{dayName(d)}: {v === undefined ? 'nothing' : s.show(v)}" title={v === undefined ? undefined : s.show(v)}>{dayTick(d)}</a>{:else}<span class="num dim">{dayTick(d)}</span>{/if}</td>
      {/each}</tr>
    {/each}
  </tbody>
</table>
<p class="small dim num">On {times} {times === 1 ? 'day' : 'days'}. Darker is more</p>

<style>
  table {
    width: 100%;
    table-layout: fixed;
    border-spacing: 3px;
  }
  th {
    font-weight: 400;
  }
  td {
    padding: 0;
  }
  a,
  span {
    display: grid;
    place-items: center;
    min-height: 44px;
    border-radius: 9px;
    color: inherit;
    text-decoration: none;
  }
  a {
    background: color-mix(in oklab, var(--c) var(--v), var(--card));
  }
  .deep {
    color: #14140f;
    font-weight: 600;
  }
  .zero {
    border: 1px dashed var(--line);
  }
  .today {
    outline: 2px solid var(--ink);
    outline-offset: -2px;
  }
  .other {
    opacity: 0.4;
  }
</style>
