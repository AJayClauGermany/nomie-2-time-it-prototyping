<script lang="ts">
  import { packs } from '../core/library'
  import type { TrackerType } from '../core/types'
  import { findSingles, singles } from '../core/singles'
  import type { Tracker } from '../core/types'
  import { templates } from '../state/templates'
  import { addPack, addSingle, board } from '../state/trackers'
  import { store } from '../state/store.svelte'
  import Icon from './Icon.svelte'
  import { ui } from './ui.svelte'

  let q = $state('')
  const kinds: { type: TrackerType; down?: boolean; emoji: string; name: string; about: string }[] = [
    { type: 'timer', emoji: '⏱️', name: 'Stopwatch', about: 'Start, stop, lap. With questions if you like' },
    { type: 'timer', down: true, emoji: '⏳', name: 'Countdown', about: 'Tells you when the time is up. Stop, go on, or start the next' },
    { type: 'tick', emoji: '👆', name: 'Count', about: 'One tap each time it happens' },
    { type: 'range', emoji: '🎚️', name: 'Scale', about: 'How much, how strong, how good' },
    { type: 'value', emoji: '🔢', name: 'Amount', about: 'A number with a unit' },
    { type: 'choice', emoji: '🔘', name: 'Choice', about: 'One of a few words' },
    { type: 'yesno', emoji: '✅', name: 'Yes or no', about: 'Did it happen today?' },
    { type: 'text', emoji: '✍️', name: 'Words', about: 'A thought under its own name' },
    { type: 'form', emoji: '📝', name: 'Card', about: 'Several of these, asked together' },
  ]
  const shown = $derived(new Set(board().tiles.map((t) => t.tag)))
</script>

{#snippet some(list: Omit<Tracker, 'id'>[])}
  <div class="row wrap">{#each list as t (t.tag)}<button type="button" class="chip" disabled={store.byTag.has(t.tag)} onclick={() => addSingle(t)}>{t.emoji} {t.label}{#if store.byTag.has(t.tag)}<Icon name="check" size={14} />{/if}</button>{/each}</div>
{/snippet}

<div class="stack">
  <label class="find"><span class="sr">Find something to track</span><input type="search" bind:value={q} placeholder="Find: pain, steps, cooking" /></label>
  {#if q.trim()}
    {#each findSingles(q) as s (s.name)}<section class="stack"><h3>{s.name}</h3>{@render some(s.list)}</section>{:else}<p class="dim">Nothing ready made. Make your own below.</p>{/each}
  {/if}
  <section class="stack" hidden={!!q.trim()}>
    <h3>Ready made</h3>
    {#each templates() as t (t.id)}<button type="button" class="pack row" onclick={() => ui.show({ kind: 'offer', template: t })}><span class="em" aria-hidden="true">{t.trackers.slice(0, 3).map((x) => x.emoji).join('')}</span><span class="grow"><b>{t.name}</b><small class="dim">{t.about ?? 'Your template'}</small></span><Icon name="right" /></button>{/each}
    {#each packs as p (p.id)}
      {const have = $derived(p.trackers.every((t) => store.byTag.has(t.tag)))}
      <button type="button" class="pack row" disabled={have} onclick={() => (addPack(p), ui.close())}>
        <span class="em" aria-hidden="true">{p.trackers.slice(0, 3).map((t) => t.emoji).join('')}</span>
        <span class="grow"><b>{p.name}</b><small class="dim">{p.about}</small></span>
        <Icon name={have ? 'check' : 'plus'} />
      </button>
    {/each}
    <details><summary>One at a time</summary><div class="stack">{#each singles as s (s.name)}<h4>{s.name}</h4>{@render some(s.list)}{/each}</div></details>
  </section>
  <section class="stack">
    <h3>Your own</h3>
    <div class="grid">
      {#each kinds as k (k.name)}
        <button type="button" class="pack" onclick={() => ui.show({ kind: 'tracker', type: k.type, down: k.down })}><span aria-hidden="true">{k.emoji}</span> <b>{k.name}</b><small class="dim">{k.about}</small></button>
      {/each}
    </div>
  </section>
  <section class="stack">
    <h3>What you have</h3>
    <div class="row wrap">
      {#each store.trackers as t (t.tag)}<button type="button" class="chip" onclick={() => ui.show({ kind: 'tracker', tag: t.tag })}>{t.emoji} {t.label}{#if !shown.has(t.tag)}<span class="dim small">not on Now</span>{/if}</button>{/each}
    </div>
  </section>
</div>

<style>
  h4 {
    margin: 6px 0 0;
    font-size: 0.92rem;
  }
  summary {
    padding: 10px 0;
    font-weight: 600;
  }
  .pack {
    padding: 12px;
    border-radius: 12px;
    background: var(--sunk);
  }
  .grid > :last-child:nth-child(odd) {
    grid-column: 1 / -1;
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  small {
    display: block;
    font-size: 0.86rem;
    line-height: 1.35;
  }
  .em {
    font-size: 1.3rem;
    min-width: 74px;
  }
  .stack {
    gap: 10px;
  }
  .stack .stack + .stack {
    margin-top: 10px;
  }
</style>
