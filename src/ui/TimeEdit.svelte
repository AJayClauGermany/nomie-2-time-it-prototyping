<script lang="ts">
  import { locale } from '../lang/lang'
  import { clock as clockText, dayOf, human, MIN, minuteOf, offsetAt } from '../core/time'
  import type { Span } from '../core/types'
  import { holdRepeat } from '../inputs/gestures'
  import Ring from '../inputs/Ring.svelte'
  import { lab } from '../lab/experiments.svelte'
  import { clock } from '../state/clock.svelte'
  import { store } from '../state/store.svelte'
  /** Corrects when something started and ended, in three ways to compare. */
  let { span }: { span: Span } = $props()
  const h12 = $derived(store.settings.hour12)
  const end = $derived(span.end ?? clock.second)
  const how = $derived(end - span.start >= 23.5 * 60 * MIN && lab.pick('edit') === 'ring' ? 'fields' : lab.pick('edit'))

  function set(start: number, stop: number | undefined) {
    if (start > (stop ?? clock.now()) || (stop ?? 0) > clock.now() + MIN) return
    store.put('span', span.id, { start, off: offsetAt(start), ...(stop !== undefined ? { end: stop, endOff: offsetAt(stop) } : {}) })
  }
  const by = (a: number, b: number) => set(span.start + a * MIN, span.end === undefined ? undefined : span.end + b * MIN)
  const field = (ms: number) => new Date(ms + offsetAt(ms) * MIN).toISOString().slice(0, 16)
  const day = (ms: number) => new Date(`${dayOf(ms, undefined, 0)}T12:00`).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' })
</script>

{#snippet nudge(name: string, ms: number, move: (m: number) => void)}
  <div class="line">
    <span class="grow"><b>{name}</b> <span class="num">{clockText(minuteOf(ms), h12)}</span> <small class="dim">{day(ms)}</small></span>
    <span class="four">{#each [-30, -5, 5, 30] as m (m)}<button type="button" class="button small num" aria-label="{name} {Math.abs(m)} minutes {m < 0 ? 'earlier' : 'later'}" {@attach holdRepeat(() => move(m))}>{m > 0 ? '+' : '−'}{Math.abs(m)}</button>{/each}</span>
  </div>
{/snippet}

{#if how === 'ring'}
  <Ring start={minuteOf(span.start)} end={minuteOf(end)} hour12={h12} by={(a, b) => by(a, b)} />
{:else if how === 'fields'}
  <div class="two">
    <label class="small dim">Started<input type="datetime-local" value={field(span.start)} max={field(end)} onchange={(e) => e.currentTarget.value && set(new Date(e.currentTarget.value).getTime(), span.end)} /></label>
    {#if span.end !== undefined}<label class="small dim">Stopped<input type="datetime-local" value={field(span.end)} min={field(span.start)} max={field(clock.minute)} onchange={(e) => e.currentTarget.value && set(span.start, new Date(e.currentTarget.value).getTime())} /></label>{/if}
  </div>
{:else}
  {@render nudge('Start', span.start, (m) => by(m, 0))}
  {#if span.end !== undefined}{@render nudge('End', span.end, (m) => by(0, m))}{/if}
{/if}
{#if how !== 'ring'}<p class="dim small num">{human(end - span.start)} in all</p>{/if}

<style>
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .line > .grow {
    flex: 1 1 170px;
  }
  .four {
    flex: 1 1 200px;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }
  .button {
    min-height: 44px;
    padding: 0 8px;
  }
  .two {
    display: grid;
    gap: 10px;
    grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  }
</style>
