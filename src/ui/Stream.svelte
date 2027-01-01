<script lang="ts">
  import { loosely } from '../core/about'
  import { giveOfSpan, life } from '../core/span'
  import { clock as clockText, dayOf, human, minuteOf } from '../core/time'
  import { inline } from '../core/markdown'
  import type { Note, Span } from '../core/types'
  import { clock } from '../state/clock.svelte'
  import { store } from '../state/store.svelte'
  import NoteLine from './NoteLine.svelte'
  import Parts from './Parts.svelte'
  import { ui } from './ui.svelte'

  /** One day as it reads: stretches of time with what happened in them, and everything else in between. */
  let { day }: { day: string } = $props()
  type Item = { at: number; id: string; span?: Span; note?: Note }
  const items = $derived.by(() => {
    const { spans, notes: all } = store.ix.on(day)
    const inside = new Set(spans.map((s) => s.id))
    const notes = all.filter((n) => !(n.span && inside.has(n.span)) && !n.pinned)
    return ([...spans.map((span) => ({ at: span.start, id: span.id, span })), ...notes.map((note) => ({ at: note.at, id: note.id, note }))] as Item[]).sort((a, b) => a.at - b.at)
  })
  const pinned = $derived(store.ix.on(day).notes.filter((n) => n.pinned))
  /** The first thing after midnight, if the day went on for that long. */
  const past = $derived(items.find((x) => dayOf(x.at, (x.span ?? x.note)!.off, 0) > day)?.id)
  const h12 = $derived(store.settings.hour12)
</script>

{#if pinned.length}<div class="pinned" role="group" aria-label="At the top">{#each pinned as n (n.id)}<NoteLine note={n} />{/each}</div>{/if}
<ol>
  {#each items as x (x.id)}
    <li>
      {#if x.id === past}<p class="past small dim">After midnight</p>{/if}
      {#if x.note}
        <NoteLine note={x.note} />
      {:else if x.span}
        {const s = $derived(x.span)}
        {const t = $derived(store.tracker(s.tag))}
        {const notes = $derived(store.ix.bySpan.get(s.id) ?? [])}
        {const l = $derived(life(s, notes, clock.minute))}
        <div class="span" style:--c="var(--{t.colour})">
          <button type="button" class="head" onclick={() => ui.show({ kind: 'span', id: s.id })}>
            <span class="num dim small">{clockText(minuteOf(s.start, s.off), h12)}</span>
            <span class="grow"><span aria-hidden="true">{t.emoji}</span> <b>{t.label}</b> <span class="num">{loosely(human, l.active, giveOfSpan(s, l.active))}</span></span>
            <span class="num dim small">{s.end === undefined ? 'running' : clockText(minuteOf(s.end, s.endOff ?? s.off), h12)}</span>
          </button>
          {#if l.laps.length}<p class="small laps">{#each l.laps as lap, i (lap.from)}{#if lap.note?.text}<span><span class="dim num">{i + 1}</span> <Parts parts={inline(lap.note.text)} at={lap.note.at} /></span>{/if}{/each}</p>{/if}
          {#each notes.filter((n) => (n.text || n.media) && n.mark !== 'lap' && !n.pinned) as n (n.id)}<NoteLine note={n} />{/each}
        </div>
      {/if}
    </li>
  {:else}
    {#if !pinned.length}<li class="dim">Nothing here.</li>{/if}
  {/each}
</ol>

<style>
  .pinned {
    padding: 4px 10px;
    margin: 0 -10px 8px;
    border-radius: 10px;
    background: var(--sunk);
  }
  ol {
    display: grid;
    gap: 6px;
  }
  .past {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 0 6px;
  }
  .past::after {
    content: '';
    flex: 1;
    border-top: 1px dashed var(--line);
  }
  .span {
    border-left: 4px solid var(--c);
    border-radius: 6px;
    background: color-mix(in oklab, var(--c) 9%, var(--card));
    padding: 2px 10px 6px;
    margin-left: -10px;
  }
  .head {
    display: flex;
    width: 100%;
    gap: 8px;
    align-items: baseline;
    min-height: 40px;
    align-content: center;
    padding-top: 8px;
  }
  .head > :first-child {
    width: 48px;
  }
  .laps {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    padding: 2px 0 4px 56px;
  }
</style>
