<script lang="ts">
  import { show, showDay } from '../core/insights'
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
  /** Only what adds up can be drawn as something that stands on 0. */
  const way = $derived(store.past.wayOf(tag))
  const scale = $derived(t.type === 'range')
  const dots = $derived(!isTime && way !== 'sum' && way !== 'rise')
  const spread = $derived(store.past.spread(tag))
  const values = $derived(list.map((d) => daily.get(d)))
  const have = $derived([...daily.values()].slice(-60))
  const mid = $derived(have.length >= 3 ? median(have) : undefined)
  /** How far off a day may be, drawn as a line through its end. */
  const give = $derived(store.past.giveOf(tag))
  const seen = $derived(list.flatMap((d, i) => (values[i] === undefined ? [] : [values[i] - (give.get(d) ?? 0), values[i] + (give.get(d) ?? 0)])))
  const room = $derived(seen.length ? Math.max(Math.max(...seen) - Math.min(...seen), Math.abs(seen[0]) * 0.02, 1e-3) * 0.15 : 1)
  const min = $derived(scale ? (t.min ?? 1) : dots && seen.length ? Math.min(...seen) - room : Math.min(0, ...seen))
  const max = $derived(scale ? (t.max ?? 5) : dots && seen.length ? Math.max(...seen) + room : Math.max(...seen, isTime ? HOUR / 4 : 1) * 1.05)
  const ticks = $derived((isTime ? hourTicks(min, max, HOUR) : niceTicks(min, max)).map((v) => ({ v, text: isTime ? (v % HOUR ? `${Math.round(v / (HOUR / 60))}m` : `${v / HOUR}h`) : String(v) })))
  const lasting = $derived(store.past.episodes.filter((e) => !e.brief))
  const shade = $derived(list.map((d) => [...new Set(lasting.filter((e) => covers(e, d)).map((e) => titleOf(e.name)))].join(', ') || undefined))
  const cols = $derived<Col[]>(list.map((d, i) => ({ key: d, title: dayName(d), tick: dayTick(d), cells: [{ name: t.label, text: values[i] === undefined ? '–' : `${spread.has(d) ? 'about ' : ''}${showDay(store.past, tag, d)}` }] })))
</script>

<Plot {cols} {shade} domain={[min, max]} {ticks} label="{t.label} a day, last {days} days" note={[mid === undefined ? '' : `┄ usual ${show(store.past, tag, mid)}`, list.some((d) => spread.has(d)) ? 'Pale: shared out over days without a reading' : '', list.some((d) => give.has(d)) ? 'Thin line: from where to where it may be' : ''].filter(Boolean).join('. ')}>
  {#snippet marks({ x, bar, y, w, on })}
    {#if way === 'last'}<polyline points={values.flatMap((v, i) => (v === undefined ? [] : [`${x(i)},${y(v)}`])).join(' ')} fill="none" style:stroke="var(--{t.colour})" stroke-width="2" stroke-linejoin="round" />{/if}
    {#each values as v, i (list[i])}
      {#if v !== undefined}
        {#if dots}<circle cx={x(i)} cy={y(v)} r="4.5" style:fill="var(--{t.colour})" stroke="var(--card)" stroke-width="2" />
        {:else if v}<path d={barPath(x(i), Math.min(bar, 24), y(0), y(v))} style:fill="var(--{t.colour})" opacity={(on < 0 || on === i ? 1 : 0.55) * (spread.has(list[i]) ? 0.5 : 1)} />{/if}
        {const by = $derived(give.get(list[i]))}
        {#if by}{const [a, b] = $derived([v - by, v + by].map((n) => y(Math.min(max, Math.max(min, n)))))}{const half = $derived(Math.min(4, bar / 2))}<path d="M{x(i) - half} {a}h{half * 2}M{x(i)} {a}V{b}M{x(i) - half} {b}h{half * 2}" class="give" />{/if}
      {/if}
    {/each}
    {#if mid !== undefined}
      <line x1={x(0) - 8} x2={x(0) + w} y1={y(mid)} y2={y(mid)} class="mid" />
    {/if}
  {/snippet}
</Plot>

<style>
  .give {
    fill: none;
    stroke: var(--ink);
    stroke-width: 1.5;
  }
  .mid {
    stroke: var(--ink);
    stroke-width: 1.5;
    stroke-dasharray: 4 4;
  }
</style>
