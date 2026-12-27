<script lang="ts">
  import { gaps } from '../core/span'
  import { addDays, clock as clockText, human, minuteOf, offsetAt } from '../core/time'
  import { newId } from '../core/id'
  import DayColumn from '../days/DayColumn.svelte'
  import Ribbon from '../days/Ribbon.svelte'
  import { lab } from '../lab/experiments.svelte'
  import { dayName } from '../charts/charts'
  import { clock } from '../state/clock.svelte'
  import { go, route } from '../state/route.svelte'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import Icon from '../ui/Icon.svelte'
  import ContextStrip from '../ui/ContextStrip.svelte'
  import Stream from '../ui/Stream.svelte'

  const today = $derived(store.today)
  const day = $derived(/^\d{4}-\d\d-\d\d$/.test(route.parts[1] ?? '') ? route.parts[1] : today)
  const how = $derived(lab.pick('day'))
  const empty = $derived(day <= today && store.ix.spans.length ? gaps(store.ix.calendar.begins(day), store.ix.calendar.ends(day), store.ix.spans, clock.minute) : [])
  /** The nights around it, where days go by them. */
  const slept = $derived(store.ix.calendar.night(day))
  const sleeps = $derived(store.ix.calendar.night(addDays(day, 1)))
  let filling = $state(-1)
  const timers = $derived(store.trackers.filter((t) => t.type === 'timer').sort((a, b) => store.ix.finished(b.tag).length - store.ix.finished(a.tag).length))
  function fill(tag: string, from: number, to: number) {
    const undo = store.step(() => store.put('span', newId(from), { tag, start: from, off: offsetAt(from), end: to, endOff: offsetAt(to) }))
    say(`${store.tracker(tag).label} added`, undo)
    filling = -1
  }
  const time = (ms: number) => clockText(minuteOf(ms), store.settings.hour12)
  const found = $derived.by(() => {
    const q = query.trim().toLowerCase()
    return q.length < 2 ? [] : store.ix.notes.filter((n) => n.text.toLowerCase().includes(q)).slice(-40).toReversed()
  })
  let query = $state('')
</script>

<header>
  <h1>{day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : dayName(day)}</h1>
  {#if slept || sleeps}
    <p class="small dim num">{#if slept}Up from {time(slept.to)}{/if}{#if slept && sleeps}{' '}to {time(sleeps.from)}, {human(sleeps.from - slept.to)}{:else if sleeps}Until {time(sleeps.from)}{/if}</p>
  {/if}
  <div class="row">
    <button type="button" class="chip" aria-label="Day before" onclick={() => go(`days/${addDays(day, -1)}`)}><Icon name="left" size={18} /></button>
    <input type="date" aria-label="Day" value={day} max={today} onchange={(e) => e.currentTarget.value && go(`days/${e.currentTarget.value}`)} />
    <button type="button" class="chip" aria-label="Day after" disabled={day >= today} onclick={() => go(`days/${addDays(day, 1)}`)}><Icon name="right" size={18} /></button>
  </div>
</header>

<ContextStrip {day} />
{#if how === 'ribbon'}
  <Ribbon {day} />
{:else if how === 'column'}
  <DayColumn {day} />
{:else}
  <Stream {day} />
  {#if empty.length}
    <section class="stack gaps">
      <h2>Not accounted for</h2>
      {#each empty as g, i (g.from)}
        <div>
          <button type="button" class="row spread gap" aria-expanded={filling === i} onclick={() => (filling = filling === i ? -1 : i)}><span class="num">{time(g.from)} – {time(g.to)}</span><span class="dim small num">{human(g.to - g.from)}</span></button>
          {#if filling === i}<div class="scroll">{#each timers as t (t.tag)}<button type="button" class="chip" onclick={() => fill(t.tag, g.from, g.to)}>{t.emoji} {t.label}</button>{/each}</div>{/if}
        </div>
      {/each}
      <p class="small dim">Gaps are fine. Fill one only if it matters to you.</p>
    </section>
  {/if}
{/if}

<section class="stack">
  <label class="small dim">Search everything<input type="search" bind:value={query} placeholder="A word, @someone or #something" /></label>
  {#each found as n (n.id)}
    <a class="hit" href="#/days/{store.ix.dayOf(n.at, n.off)}"><span class="dim small">{dayName(store.ix.dayOf(n.at, n.off))}</span> <span class="cut">{n.text}</span></a>
  {/each}
  {#if query.trim().length > 1 && !found.length}<p class="dim">Nothing with “{query}”.</p>{/if}
</section>

<style>
  header input {
    width: 142px !important;
    padding: 6px 8px !important;
  }
  h1 {
    white-space: nowrap;
  }
  header .chip {
    padding: 0 13px;
  }
  header {
    display: grid;
    gap: 2px;
  }
  header .row {
    margin-top: 8px;
  }
  .gaps {
    gap: 6px;
  }
  .gap {
    width: 100%;
    min-height: 44px;
    padding: 0 12px;
    border-radius: 10px;
    border: 1px dashed var(--line);
    margin-bottom: 6px;
  }
  .hit {
    display: grid;
    color: inherit;
    text-decoration: none;
    padding: 6px 0;
    border-bottom: 1px solid var(--line);
  }
</style>
