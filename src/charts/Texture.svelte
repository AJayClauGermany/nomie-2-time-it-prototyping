<script lang="ts">
  import { low } from '../lang/lang'
  import { life } from '../core/span'
  import { tokensOf } from '../core/index'
  import { prose } from '../core/text'
  import { clock as clockText, HOUR, human, minuteOf } from '../core/time'
  import type { Note, Span } from '../core/types'
  import { store } from '../state/store.svelte'
  import { ui } from '../ui/ui.svelte'
  import { dayName } from './charts'
  /**
   * What happened before, during and after the last stretches of one timer, lined up by their start or their end.
   * Marks are the trackers' own emoji, so nothing has to be looked up in a legend.
   */
  let { tag, rows = 14 }: { tag: string; rows?: number } = $props()
  let by = $state<'start' | 'end'>('end')
  let on = $state<{ note: Note; span: Span } | null>(null)
  const t = $derived(store.tracker(tag))
  const spans = $derived(store.past.finished(tag).slice(-rows).toReversed())
  const usual = $derived(store.past.usual(tag) ?? HOUR)
  const before = $derived(Math.max(HOUR, Math.min(6 * HOUR, usual * 0.8)))
  const after = $derived(Math.max(HOUR, Math.min(4 * HOUR, usual * 0.5)))
  const longest = $derived(Math.max(...spans.map((s) => s.end! - s.start), HOUR / 4))
  const ends = $derived(by === 'end' ? `the end` : `the start`)
  const from = $derived(by === 'end' ? -longest - before : -before)
  const to = $derived(by === 'end' ? after : longest + after)
  const x = (ms: number) => ((ms - from) / (to - from)) * 100
  const lines = $derived(
    spans.map((s) => {
      const zero = by === 'end' ? s.end! : s.start
      const notes = store.past.notes.filter((n) => n.at >= zero + from && n.at <= zero + to && n.text)
      return { s, l: life(s, store.past.bySpan.get(s.id) ?? [], s.end!), zero, notes }
    }),
  )
  const face = (n: Note) => {
    const own = tokensOf(n).filter((k) => k.type === 'tracker')
    return own.length ? store.tracker(own[0].name).emoji : '·'
  }
</script>

<div class="row spread">
  <div class="row" role="radiogroup" aria-label="Line up by">
    <button type="button" class="chip" role="radio" aria-checked={by === 'end'} onclick={() => (by = 'end')}>By the end</button>
    <button type="button" class="chip" role="radio" aria-checked={by === 'start'} onclick={() => (by = 'start')}>By the start</button>
  </div>
</div>
<div class="tex" style:--c="var(--{t.colour})">
  {#each lines as { s, l, zero, notes } (s.id)}
    <button type="button" class="small dim" onclick={() => ui.show({ kind: 'span', id: s.id })}>{dayName(store.ix.dayOf(s.end!, s.endOff ?? s.off)).replace(/,.*/, '')} {store.ix.dayOf(s.end!, s.endOff ?? s.off).slice(8)}</button>
    <div class="track">
      {#each l.parts as [a, b] (a)}<i style:left="{x(a - zero)}%" style:width="{x(b - zero) - x(a - zero)}%"></i>{/each}
      {#each notes as n (n.id)}<button type="button" class={{ dot: face(n) === '·' }} style:left="{x(n.at - zero)}%" aria-label={prose(n.text) || n.text} onpointerenter={() => (on = { note: n, span: s })} onclick={() => (on?.note === n ? ui.show({ kind: 'note', id: n.id }) : (on = { note: n, span: s }))}>{face(n)}</button>{/each}
      <u style:left="{x(0)}%"></u>
    </div>
  {/each}
</div>
<p class="small dim say">{#if on}<span class="num">{clockText(minuteOf(on.note.at, on.note.off), store.settings.hour12)}</span>, {human(on.note.at - (by === 'end' ? on.span.end! : on.span.start))} {on.note.at < (by === 'end' ? on.span.end! : on.span.start) ? 'before' : 'after'} {ends}: {on.note.text}{:else}Tap a mark to read it. The line is {ends} of {low(t.label)}.{/if}</p>

<style>
  .tex {
    display: grid;
    grid-template-columns: 52px 1fr;
    gap: 3px 6px;
    align-items: center;
    margin-top: 10px;
  }
  .track {
    position: relative;
    height: 26px;
    overflow: hidden;
    border-radius: 5px;
    background: var(--sunk);
  }
  i {
    position: absolute;
    top: 5px;
    bottom: 5px;
    border-radius: 4px;
    background: color-mix(in oklab, var(--c) 55%, transparent);
  }
  u {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1.5px;
    background: var(--ink);
  }
  .track button {
    position: absolute;
    top: 1px;
    translate: -50% 0;
    height: 24px;
    min-width: 20px;
    font-size: 14px;
    line-height: 24px;
    text-align: center;
    z-index: 1;
  }
  .dot {
    font-weight: 900;
  }
  .say {
    min-height: 2.8em;
    margin-top: 6px;
  }
</style>
