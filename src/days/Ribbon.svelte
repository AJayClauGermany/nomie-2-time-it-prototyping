<script lang="ts">
  import { dayName } from '../charts/charts'
  import { addDays, clamp, clock as clockText, DAY, dayBegins, HOUR, human, medianMinute, MIN } from '../core/time'
  import type { Span } from '../core/types'
  import { load, save } from '../platform/local'
  import { clock } from '../state/clock.svelte'
  import { go } from '../state/route.svelte'
  import { store } from '../state/store.svelte'
  /** Two weeks as strips of 24 hours. Rhythm is easier to see across days than within one. */
  let { day }: { day: string } = $props()
  const list = $derived(Array.from({ length: 14 }, (_, i) => addDays(day, -i)))
  const nights = $derived(store.ix.calendar.nights.length > 0)
  let by = $state<'waking' | 'clock'>(load('ribbon', 'waking'))
  const waking = $derived(by === 'waking' && nights)
  /** Room left of the moment of getting up, and right of it. */
  const NIGHT = 10 * HOUR
  const wide = $derived(waking ? 30 * HOUR : DAY)
  const usualUp = $derived(medianMinute([...store.ix.clockTimes('sleep', 'end').values()].slice(-30)) || 8 * 60)
  const rows = $derived(
    list.map((d) => {
      const night = store.ix.calendar.night(d)
      const [a, b] = waking ? [store.ix.calendar.begins(d), store.ix.calendar.ends(d)] : [dayBegins(d, store.settings.dayStart), dayBegins(addDays(d, 1), store.settings.dayStart)]
      const zero = waking ? (night?.to ?? dayBegins(d, 0) + usualUp * MIN) - NIGHT : a
      const end = (s: Span) => s.end ?? clock.minute
      const bits = store.ix.spans
        .filter((s) => end(s) > a && s.start < b)
        .map((s) => ({ id: s.id, tag: s.tag, a: clamp((Math.max(s.start, a) - zero) / wide, 0, 1), b: clamp((Math.min(end(s), b) - zero) / wide, 0, 1), ms: end(s) - s.start }))
      return { d, bits }
    }),
  )
  const tags = $derived([...new Set(rows.flatMap((r) => r.bits.map((b) => b.tag)))])
  let only = $state<string | null>(null)
  const totals = $derived(new Map(tags.map((t) => [t, rows.flatMap((r) => r.bits).filter((b) => b.tag === t).reduce((a, b) => a + (b.b - b.a) * wide, 0)])))
</script>

<div class="row wrap">
  {#each tags as t (t)}<button type="button" class="chip key" aria-pressed={only === t} onclick={() => (only = only === t ? null : t)}><i style:background="var(--{store.tracker(t).colour})"></i>{store.tracker(t).emoji} {store.tracker(t).label} <span class="num small">{human(totals.get(t)! / 14)}</span></button>{/each}
</div>
<div class="row spread wrap">
  <p class="small dim">Average a day over these two weeks</p>
  {#if nights}
    <span class="row">
      {#each [['waking', 'Since getting up'], ['clock', 'By the clock']] as const as [k, n] (k)}<button type="button" class="chip" aria-pressed={by === k} onclick={() => ((by = k), save('ribbon', k))}>{n}</button>{/each}
    </span>
  {/if}
</div>
<div class="ribbons">
  {#each rows as r (r.d)}
    <button type="button" class="r" onclick={() => go(`days/${r.d}`)} aria-label={dayName(r.d)}>
      <span class="small dim">{dayName(r.d)}</span>
      <span class="track">
        {#if waking}<u style:left="{(NIGHT / wide) * 100}%"></u>{/if}
        {#each r.bits as b (b.id)}<i class={{ off: only && only !== b.tag }} style:left="{b.a * 100}%" style:width="{(b.b - b.a) * 100}%" style:background="var(--{store.tracker(b.tag).colour})" title="{store.tracker(b.tag).label}, {human(b.ms)}"></i>{/each}
      </span>
    </button>
  {/each}
  <div class="axis small dim num"><span></span><span>{#if waking}{#each [-8, 0, 4, 8, 12, 16] as h (h)}<b style:left="{((h * HOUR + NIGHT) / wide) * 100}%">{h === 0 ? 'up' : `${h > 0 ? '+' : '−'}${Math.abs(h)}${h === 16 ? ' h' : ''}`}</b>{/each}{:else}{#each [0, 6, 12, 18] as h (h)}<b style:left="{(h / 24) * 100}%">{clockText((store.settings.dayStart + h) * 60, store.settings.hour12)}</b>{/each}{/if}</span></div>
</div>

<style>
  .key i {
    width: 10px;
    height: 10px;
    border-radius: 3px;
  }
  .ribbons {
    display: grid;
    gap: 3px;
  }
  .r,
  .axis {
    display: grid;
    grid-template-columns: 90px 1fr;
    gap: 6px;
    align-items: center;
  }
  .track {
    position: relative;
    height: 28px;
    border-radius: 5px;
    overflow: hidden;
    background: var(--sunk);
  }
  .track i {
    position: absolute;
    top: 0;
    bottom: 0;
    min-width: 2px;
    border-right: 1px solid var(--page);
    transition: opacity 0.2s;
  }
  .track u {
    position: absolute;
    top: 0;
    bottom: 0;
    z-index: 1;
    border-left: 2px solid var(--ink);
  }
  .r > .small {
    white-space: nowrap;
  }
  .off {
    opacity: 0.15;
  }
  .axis > span {
    position: relative;
    height: 20px;
  }
  .axis b {
    position: absolute;
    white-space: nowrap;
    font-weight: 400;
  }
</style>
