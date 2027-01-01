<script lang="ts">
  import { t } from '../lang/lang'
  import { locale } from '../lang/lang'
  import { LOOKS, windowOf, type Look } from '../core/periods'
  import { byHour, moving, over, running, sourceOf, trend } from '../core/source'
  import { clock as clockText, HOUR } from '../core/time'
  import { store } from '../state/store.svelte'
  import { dayName, dayTick, weekdayName, barPath } from './charts'
  import Plot, { hourTicks, niceTicks, type Col } from './Plot.svelte'
  import { weekday } from '../core/time'
  import Icon from '../ui/Icon.svelte'

  /** One thing over a day, a week, a month, or longer, and the time before that. */
  let { of, name, look = $bindable('month'), onday }: { of: string; name: string; look?: Look; onday?: (day: string) => void } = $props()
  let back = $state(0)
  let extra = $state<'' | 'average' | 'total' | 'trend'>('')
  let log = $state(false)

  const start = $derived(store.settings.weekStart)
  const s = $derived(sourceOf(store.ix, of))
  const w = $derived(windowOf(look, store.today, back, start))
  const hourly = $derived(look === 'day')
  const values = $derived(hourly ? byHour(store.ix, of, w.from) : w.buckets.map((b) => (b.from > store.today ? undefined : over(s, b.from, b.to))))
  const month = (d: string, how: 'short' | 'long' = 'short') => new Date(`${d}T12:00`).toLocaleDateString(locale(), { month: how })
  const title = $derived(
    look === 'day' ? dayName(w.from) : look === 'week' ? `${dayName(w.from)} – ${dayName(w.to)}` : look === 'month' ? `${month(w.from, 'long')} ${w.from.slice(0, 4)}` : look === 'year' ? w.from.slice(0, 4) : `${dayName(w.from)} – ${dayName(w.to)} ${w.to.slice(0, 4)}`,
  )
  const names = $derived<[string, string][]>(hourly
    ? values.map((_, h) => [`${clockText(h * 60, store.settings.hour12)} – ${clockText(h * 60 + 60, store.settings.hour12)}`, clockText(h * 60, store.settings.hour12).replace(/:00/, '')])
    : w.buckets.map((b) => (b.from === b.to ? [dayName(b.from), look === 'week' ? weekdayName(weekday(b.from)) : dayTick(b.from)] : look === 'year' ? [`${month(b.from, 'long')} ${b.from.slice(0, 4)}`, month(b.from)] : [`${dayName(b.from)} – ${dayName(b.to)}`, `${dayTick(b.from)} ${month(b.from)}`])))

  const WIDE = { day: 3, week: 3, month: 7, quarter: 4, half: 4, year: 3 }
  const unit = { day: t('hours'), week: t('days'), month: t('days'), quarter: t('weeks'), half: t('weeks'), year: t('months') }
  const single = { day: t('hour'), week: t('day'), month: t('day'), quarter: t('week'), half: t('week'), year: t('month') }
  const adds = $derived(s.way === 'sum' || s.way === 'rise')
  const line = $derived(extra === 'average' ? moving(values, WIDE[look]) : extra === 'total' ? running(values) : undefined)
  const slope = $derived(extra === 'trend' ? trend(values) : undefined)
  const words = $derived(extra === 'average' ? `Average of ${WIDE[look]} ${unit[look]}` : extra === 'total' ? 'So far' : '')
  // On a log scale there is no 0, and nothing below it.
  const can = $derived(values.every((v) => v === undefined || v >= 0) && values.some((v) => v))
  const f = $derived(log && can ? (v: number) => Math.log10(Math.max(v, least / 2)) : (v: number) => v)
  const seen = $derived([...values, ...(line ?? [])].filter((v) => v !== undefined))
  const least = $derived(Math.min(...seen.filter((v) => v > 0), 1e9))
  const dots = $derived(!adds && !s.time)
  const low = $derived(seen.length ? Math.min(...seen) : 0)
  const high = $derived(seen.length ? Math.max(...seen) : 1)
  const room = $derived(Math.max(high - low, Math.abs(high) * 0.05, 1e-3) * 0.12)
  const min = $derived(log && can ? f(least / 2) : dots ? low - room : Math.min(0, low))
  const max = $derived(log && can ? f(high) + 0.05 : dots ? high + room : Math.max(high, s.time ? HOUR / 4 : 1) * 1.05)
  const text = (v: number) => (s.time ? (v % HOUR ? `${Math.round(v / 60_000)}m` : `${v / HOUR}h`) : v >= 10_000 ? `${Number((v / 1000).toPrecision(3))}K` : String(v))
  const ticks = $derived.by(() => {
    if (!(log && can)) return (s.time ? hourTicks(min, max, HOUR) : niceTicks(min, max)).map((v) => ({ v, text: text(v) }))
    const unit = s.time ? 60_000 : 1
    const out: { v: number; text: string }[] = []
    for (let e = Math.ceil(Math.log10(least / 2 / unit)); 10 ** e * unit <= high * 1.1; e++) out.push({ v: f(10 ** e * unit), text: text(10 ** e * unit) })
    return out
  })
  const colour = $derived(`var(--${s.colour})`)
  const cols = $derived<Col[]>(values.map((v, i) => ({
    key: hourly ? String(i) : w.buckets[i].from, title: names[i][0], tick: names[i][1],
    cells: [{ name, text: v === undefined ? '–' : s.show(v) }, ...(line ? [{ name: words, text: line[i] === undefined ? '–' : s.show(line[i]) }] : [])],
  })))
  const have = $derived(values.filter((v) => v !== undefined))
  const whole = $derived(hourly ? s.days.get(w.from) : over(s, w.from, w.to))
  const dayValues = $derived([...s.days].filter(([d]) => d >= w.from && d <= w.to).map(([, v]) => v))
  const first = $derived(store.ix.days[0] ?? store.today)
  const show = (path: (number | undefined)[], x: (i: number) => number, y: (v: number) => number) => path.flatMap((v, i) => (v === undefined ? [] : [`${x(i)},${y(f(v))}`])).join(' ')
</script>

<div class="stack tight">
  <div class="scroll" role="radiogroup" aria-label="How much at once">{#each LOOKS as l (l.id)}<button type="button" class="chip" role="radio" aria-checked={look === l.id} onclick={() => ((look = l.id), (back = 0))}>{l.name}</button>{/each}</div>
  <div class="row spread">
    <button type="button" class="chip" aria-label="Before" disabled={w.from <= first} onclick={() => back++}><Icon name="left" size={18} /></button>
    <b class="num" role="status">{title}</b>
    <button type="button" class="chip" aria-label="After" disabled={!back} onclick={() => back--}><Icon name="right" size={18} /></button>
  </div>
  {#if have.length}
    <dl class="row wrap">
      {#if whole !== undefined}<div><dt class="small dim">{{ sum: 'In all', rise: 'In all', mean: 'Average', last: 'Last', max: 'Highest', min: 'Lowest' }[s.way]}</dt><dd class="num">{s.show(whole)}</dd></div>{/if}
      {#if !hourly && dayValues.length > 1}
        {#if adds}<div><dt class="small dim">A day</dt><dd class="num">{s.show(dayValues.reduce((a, b) => a + b, 0) / dayValues.length)}</dd></div>{/if}
        <div><dt class="small dim">Lowest day</dt><dd class="num">{s.show(Math.min(...dayValues))}</dd></div>
        <div><dt class="small dim">Highest day</dt><dd class="num">{s.show(Math.max(...dayValues))}</dd></div>
      {/if}
    </dl>
    <Plot {cols} domain={[min, max]} {ticks} label="{name}, {title}" note={extra === 'trend' && slope ? `┄ ${slope.by >= 0 ? 'rises' : 'falls'} by ${s.show(Math.abs(slope.by))} every ${single[look]}` : line ? `— ${words}` : ''}>
      {#snippet marks({ x, bar, y, on })}
        {#if dots && !line}<polyline points={show(values, x, y)} fill="none" style:stroke={colour} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />{/if}
        {#each values as v, i (i)}
          {#if v !== undefined}
            {#if dots}<circle cx={x(i)} cy={y(f(v))} r="4.5" style:fill={colour} stroke="var(--card)" stroke-width="2" opacity={line ? 0.45 : 1} />
            {:else if v}<path d={barPath(x(i), bar, y(Math.max(min, f(0))), y(f(v)))} style:fill={colour} opacity={line ? 0.45 : on < 0 || on === i ? 1 : 0.55} />{/if}
          {/if}
        {/each}
        {#if line}<polyline points={show(line, x, y)} fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />{/if}
        {#if slope && !(log && can)}<line x1={x(0)} x2={x(values.length - 1)} y1={y(slope.at)} y2={y(slope.at + slope.by * (values.length - 1))} stroke="var(--dim)" stroke-width="1.5" stroke-dasharray="6 4" />{/if}
      {/snippet}
    </Plot>
    <div class="row wrap" role="group" aria-label="Also show">
      {#each [['average', 'Moving average'], ['total', 'Running total'], ['trend', 'Trend']] as const as [id, label] (id)}{#if id !== 'total' || adds}<button type="button" class="chip" aria-pressed={extra === id} onclick={() => (extra = extra === id ? '' : id)}>{label}</button>{/if}{/each}
      {#if can}<button type="button" class="chip" aria-pressed={log} onclick={() => (log = !log)}>Log scale</button>{/if}
      {#if hourly && onday}<button type="button" class="chip" onclick={() => onday(w.from)}>Open this day</button>{/if}
    </div>
  {:else}<p class="dim">Nothing then.</p>{/if}
</div>

<style>
  .tight {
    gap: 10px;
  }
  dl {
    gap: 4px 20px;
  }
  dd {
    font-weight: 600;
  }
</style>
