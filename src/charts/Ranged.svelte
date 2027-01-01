<script lang="ts">
  import { locale } from '../lang/lang'
  import { monthEnd, monthOf, rangeOf, weekOf, type Bucket } from '../core/periods'
  import { byHour, over, sourceOf } from '../core/source'
  import { addDays, clock as clockText, daysBetween, HOUR, weekday } from '../core/time'
  import type { Range, Widget } from '../core/types'
  import { store } from '../state/store.svelte'
  import { barPath, dayName, dayTick, weekdayName } from './charts'
  import Plot, { hourTicks, niceTicks, type Col } from './Plot.svelte'
  /** A small chart of one thing over a range, as bars or as a line. */
  let { of, name, range, kind, line, height = 130 }: { of: string; name: string; range: Range; kind: 'bar' | 'line'; line?: Widget['line']; height?: number } = $props()
  const s = $derived(sourceOf(store.ix, of))
  const start = $derived(store.settings.weekStart)
  const span = $derived(rangeOf(range, store.today, start))
  const long = $derived(daysBetween(...span) + 1)
  const hourly = $derived(long === 1)
  const month = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(locale(), { month: 'short' })
  /** Days while there is room for them, then weeks, then months. */
  const buckets = $derived.by(() => {
    const [from, to] = span
    const out: Bucket[] = []
    for (let d = from; d <= to; d = addDays(out.at(-1)!.to, 1)) {
      const end = long <= 35 ? d : long <= 100 ? addDays(weekOf(d, start), 6) : monthEnd(monthOf(d))
      out.push({ from: d, to: end < to ? end : to })
    }
    return out
  })
  const values = $derived(hourly ? byHour(store.ix, of, span[0]) : buckets.map((b) => over(s, b.from, b.to)))
  const title = (b: Bucket) => (b.from === b.to ? dayName(b.from) : `${dayName(b.from)} – ${dayName(b.to)}`)
  const hour = (h: number) => clockText(h * 60, store.settings.hour12)
  const cols = $derived<Col[]>(values.map((v, i) => ({
    key: String(i), title: hourly ? hour(i) : title(buckets[i]),
    tick: hourly ? hour(i).replace(/:00/, '') : long <= 7 ? weekdayName(weekday(buckets[i].from)) : long <= 35 ? dayTick(buckets[i].from) : long <= 100 ? `${dayTick(buckets[i].from)} ${month(buckets[i].from)}` : month(buckets[i].from),
    cells: [{ name, text: v === undefined ? '–' : s.show(v) }],
  })))
  const seen = $derived(values.filter((v) => v !== undefined))
  const at = $derived(line?.at)
  const all = $derived(at === undefined ? seen : [...seen, at])
  const adds = $derived(s.way === 'sum' || s.way === 'rise')
  const flat = $derived(kind === 'line' && !adds)
  const [low, high] = $derived([Math.min(...all), Math.max(...all)])
  const room = $derived(Math.max(high - low, Math.abs(high) * 0.05, 1e-3) * 0.12)
  const min = $derived(flat ? low - room : Math.min(0, low))
  const max = $derived(flat ? high + room : Math.max(high, s.time ? HOUR / 4 : 1) * 1.05)
  const text = (v: number) => (s.time ? (v % HOUR ? `${Math.round(v / 60_000)}m` : `${v / HOUR}h`) : Math.abs(v) >= 10_000 ? `${Number((v / 1000).toPrecision(3))}K` : String(v))
  const ticks = $derived((s.time ? hourTicks(min, max, HOUR, 3) : niceTicks(min, max, 3)).map((v) => ({ v, text: text(v) })))
  const colour = (v: number) => `var(--${(at !== undefined && (v > at ? line?.above : v < at ? line?.below : undefined)) || s.colour})`
</script>

{#if seen.length}
  <Plot {cols} domain={[min, max]} {ticks} {height} label="{name}, {cols[0].title} to {cols.at(-1)!.title}" note={at === undefined ? '' : `┄ ${s.show(at)}`}>
    {#snippet marks({ x, bar, y, on })}
      {#if kind === 'line'}<polyline points={values.flatMap((v, i) => (v === undefined ? [] : [`${x(i)},${y(v)}`])).join(' ')} fill="none" style:stroke="var(--{s.colour})" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />{/if}
      {#each values as v, i (i)}
        {#if v !== undefined}
          {#if kind === 'line'}{#if values.length < 20 || on === i || (at !== undefined && v !== at)}<circle cx={x(i)} cy={y(v)} r="4" style:fill={colour(v)} stroke="var(--card)" stroke-width="2" />{/if}
          {:else if v}<path d={barPath(x(i), bar, y(Math.max(0, min)), y(v))} style:fill={colour(v)} opacity={on < 0 || on === i ? 1 : 0.55} />{/if}
        {/if}
      {/each}
      {#if at !== undefined}<line x1={x(0) - bar / 2} x2={x(values.length - 1) + bar / 2} y1={y(at)} y2={y(at)} stroke="var(--dim)" stroke-width="1.5" stroke-dasharray="6 4" />{/if}
    {/snippet}
  </Plot>
{:else}<p class="dim small">Nothing then.</p>{/if}
