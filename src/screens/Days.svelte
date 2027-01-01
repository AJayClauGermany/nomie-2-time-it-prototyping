<script lang="ts">
  import { gaps } from '../core/span'
  import { addDays, clock as clockText, human, minuteOf, offsetAt } from '../core/time'
  import { addMonths } from '../core/periods'
  import { levelOf, mood } from '../core/positivity'
  import { onThisDay } from '../core/search'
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
  const good = $derived(mood(store.ix, new Set([day])))
  const before = $derived(onThisDay(store.ix, day, addMonths).length)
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

<div class="scroll" role="group" aria-label="Look back">
  <a class="chip" href="#/search"><Icon name="search" size={16} /> Search</a>
  {#if before}<a class="chip" href="#/back/{day}"><Icon name="clock" size={16} /> On this day</a>{/if}
  <a class="chip" href="#/look"><Icon name="insights" size={16} /> One thing</a>
  {#if store.ix.notes.some((n) => n.place)}<a class="chip" href="#/places"><Icon name="pin" size={16} /> Map</a>{/if}
  {#if store.ix.notes.some((n) => n.text.includes('['))}<a class="chip" href="#/more/todos"><Icon name="check" size={16} /> To do</a>{/if}
</div>
{#if good.all.length}<p class="small"><a href="#/look/%3Dgood">{levelOf(good.mean!).emoji} {levelOf(good.mean!).name}</a> <span class="dim num">{good.good} good{good.bad ? `, ${good.bad} not` : ''}</span></p>{/if}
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
</style>
