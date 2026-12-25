<script lang="ts">
  import { dayName } from '../charts/charts'
  import { addDays, clock as clockText, DAY, dayBegins, HOUR, human } from '../core/time'
  import { clock } from '../state/clock.svelte'
  import { go } from '../state/route.svelte'
  import { store } from '../state/store.svelte'
  /** Two weeks as strips of 24 hours. Rhythm is easier to see across days than within one. */
  let { day }: { day: string } = $props()
  const list = $derived(Array.from({ length: 14 }, (_, i) => addDays(day, -i)))
  const start = $derived(store.settings.dayStart)
  const rows = $derived(
    list.map((d) => {
      const from = dayBegins(d, start)
      const spans = store.ix.spans.filter((s) => (s.end ?? clock.minute) > from && s.start < from + DAY)
      return { d, bits: spans.map((s) => ({ id: s.id, tag: s.tag, a: Math.max(0, (s.start - from) / DAY), b: Math.min(1, ((s.end ?? clock.minute) - from) / DAY), ms: (s.end ?? clock.minute) - s.start })) }
    }),
  )
  const tags = $derived([...new Set(rows.flatMap((r) => r.bits.map((b) => b.tag)))])
  let only = $state<string | null>(null)
  const totals = $derived(new Map(tags.map((t) => [t, rows.flatMap((r) => r.bits).filter((b) => b.tag === t).reduce((a, b) => a + (b.b - b.a) * 24 * HOUR, 0)])))
</script>

<div class="row wrap">
  {#each tags as t (t)}<button type="button" class="chip key" aria-pressed={only === t} onclick={() => (only = only === t ? null : t)}><i style:background="var(--{store.tracker(t).colour})"></i>{store.tracker(t).emoji} {store.tracker(t).label} <span class="num small">{human(totals.get(t)! / 14)}</span></button>{/each}
</div>
<p class="small dim">Average a day over these two weeks</p>
<div class="ribbons">
  {#each rows as r (r.d)}
    <button type="button" class="r" onclick={() => go(`days/${r.d}`)} aria-label={dayName(r.d)}>
      <span class="small dim">{dayName(r.d)}</span>
      <span class="track">
        {#each r.bits as b (b.id)}<i class={{ off: only && only !== b.tag }} style:left="{b.a * 100}%" style:width="{(b.b - b.a) * 100}%" style:background="var(--{store.tracker(b.tag).colour})" title="{store.tracker(b.tag).label}, {human(b.ms)}"></i>{/each}
      </span>
    </button>
  {/each}
  <div class="axis small dim num"><span></span><span>{#each [0, 6, 12, 18] as h (h)}<b style:left="{(h / 24) * 100}%">{clockText((start + h) * 60, store.settings.hour12)}</b>{/each}</span></div>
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
    font-weight: 400;
  }
</style>
