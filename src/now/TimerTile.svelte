<script lang="ts">
  import { low } from '../lang/lang'
  import { loosely } from '../core/about'
  import { show } from '../core/insights'
  import { giveOfSpan, life as lifeOf, reaches } from '../core/span'
  import { clock as clockText, human, MIN, minuteOf } from '../core/time'
  import type { Tracker } from '../core/types'
  import { cue } from '../inputs/feedback.svelte'
  import { longPress } from '../inputs/gestures'
  import Questions from '../inputs/Questions.svelte'
  import { lab } from '../lab/experiments.svelte'
  import { aimIn, mark, stop, togglePause, usualAim } from '../state/actions'
  import { answer, asks, begin, finish, skipLap, type Answers } from '../state/asks.svelte'
  import { clock } from '../state/clock.svelte'
  import { go } from '../state/route.svelte'
  import { store } from '../state/store.svelte'
  import Icon from '../ui/Icon.svelte'
  import Sign from '../ui/Sign.svelte'
  import { ui } from '../ui/ui.svelte'
  import Face from './Face.svelte'

  /** A stopwatch with everything it can do on it. Nothing here needs another screen. */
  let { tracker, big = false, row = false }: { tracker: Tracker; big?: boolean; row?: boolean } = $props()

  const span = $derived(store.running.find((s) => s.tag === tracker.tag))
  const notes = $derived((span && store.ix.bySpan.get(span.id)) ?? [])
  const life = $derived(span && lifeOf(span, notes, Math.max(clock.second, notes.at(-1)?.at ?? 0)))
  const usual = $derived(store.ix.usual(tracker.tag))
  const last = $derived(store.ix.finished(tracker.tag).at(-1))
  const lapAsk = $derived(span && asks.lap(span))
  const canLap = $derived(!!tracker.ask?.lap)
  const tapLaps = $derived(canLap && lab.pick('lap') === 'tile')
  const waits = $derived(asks.waiting.find((w) => w.tracker.tag === tracker.tag && (span ? w.span.id === span.id : true)))
  const inline = $derived(waits && lab.pick('stop') === 'inline' ? waits : undefined)

  const aim = $derived(span ? span.aim : usualAim(tracker.tag))
  const others = $derived((tracker.aim?.ms ?? []).filter((ms) => ms !== aim))
  const next = $derived(tracker.aim?.next ? store.byTag.get(tracker.aim.next) : undefined)
  /** When it got to zero, if it did and goes on. */
  const zero = $derived.by(() => {
    if (!span || !life) return
    const at = reaches(span, life)
    return at !== undefined && at <= clock.second ? at : undefined
  })
  let own = $state<number | null>(null)

  let earlier = $state(false)
  let answers = $state<Answers>({})
  let lapAnswers = $state<Answers>({})
  let flash = $state(0)

  /** Holding it anywhere starts it, and stops it again. No need to aim. */
  function hold() {
    if (span) finish(span)
    else begin(tracker.tag)
    cue('done')
  }
  function lap() {
    if (!span || life?.isPaused) return
    // A lap that was not described yet stays as it is. Tapping on is always possible.
    mark(span.id, 'lap')
    lapAnswers = {}
    flash++
    cue('major')
  }
  const lastLap = $derived(lapAsk?.tags.map((t) => [t, store.ix.last(t)?.value] as const).filter(([, v]) => v !== undefined))

  function saveLap(values: Answers) {
    if (!lapAsk) return
    answer({ note: lapAsk.note.id }, values)
    lapAnswers = {}
  }
</script>

<article {@attach longPress(hold, '.title, .go, .stop')} class={['tile', { big, row, live: !!span }]} style:--c="var(--{tracker.colour})" style:--on={tracker.colour === 'violet' ? 'light-dark(#fff, #14140f)' : '#14140f'} aria-label={tracker.label}>
  {#if flash}{#key flash}<i class="flash"></i>{/key}{/if}
  <header class="row">
    <button type="button" class="title grow row" onclick={() => (span ? ui.show({ kind: 'span', id: span.id }) : ui.show({ kind: 'tracker', tag: tracker.tag }))} aria-label="{tracker.label}, details">
      <span class="emoji"><Sign of={tracker} size="1.2em" /></span>
      <span class="grow">
        <b class="cut">{tracker.label}</b>
        {#if span}<small class="dim num">since {clockText(minuteOf(span.start, span.off), store.settings.hour12)}</small>
        {:else if tracker.aim && aim}<small class="dim num cut">{human(aim)}{tracker.aim.then === 'next' && next ? `, then ${low(next.label)}` : ''}</small>
        {:else if last}<small class="dim num cut">{loosely(human, last.end! - last.start, giveOfSpan(last, last.end! - last.start))}, until {clockText(minuteOf(last.end!, last.endOff ?? last.off), store.settings.hour12)}</small>
        {:else}<small class="dim">Not timed yet</small>{/if}
      </span>
    </button>
    {#if !span}
      <button type="button" class="button small" aria-label="Started earlier" aria-expanded={earlier} onclick={() => (earlier = !earlier)}><Icon name="clock" size={18} /></button>
      <button type="button" class="button go" onclick={() => (begin(tracker.tag), cue('done'))}><Icon name="play" size={18} /> Start</button>
    {/if}
  </header>

  {#if !span && earlier}
    <div class="scroll" role="group" aria-label="Started how long ago">
      {#each [5, 10, 15, 30, 60, 120] as m (m)}<button type="button" class="chip num" onclick={() => (begin(tracker.tag, clock.now() - m * MIN), (earlier = false))}>{human(m * MIN)} ago</button>{/each}
    </div>
  {/if}

  {#if !span && tracker.aim}
    <form class="scroll" aria-label="Other lengths" onsubmit={(e) => (e.preventDefault(), own && (begin(tracker.tag, undefined, own * MIN), (own = null), cue('done')))}>
      {#each others as ms (ms)}<button type="button" class="chip num" onclick={() => (begin(tracker.tag, undefined, ms), cue('done'))}><Icon name="play" size={13} /> {human(ms)}</button>{/each}
      <span class={['own chip', { set: own }]}><input type="number" inputmode="decimal" min="0.1" max="1440" step="any" aria-label="Other length, in minutes" placeholder="Other" bind:value={own} />{#if own}min<button class="chip on" aria-label="Start {own} minutes"><Icon name="play" size={13} /></button>{/if}</span>
    </form>
  {/if}

  {#if span && life}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions, a11y_no_static_element_interactions, a11y_click_events_have_key_events (the same lap has a button) -->
    <div class={['dial', { tap: tapLaps }]} onclick={() => tapLaps && lap()}>
      <Face face={lab.pick(aim && tracker.aim ? 'left' : 'face')} {life} {usual} {big} {aim} up={!tracker.aim || tracker.aim.up} />
      {#if tapLaps}<span class="small dim">Tap anywhere here to lap</span>{/if}
    </div>
    <div class="acts">
      <button type="button" class="button stop" onclick={() => (finish(span), cue('done'))}><Icon name="stop" size={18} /> Stop</button>
      {#if canLap}<button type="button" class="button lap" disabled={life.isPaused} onclick={lap}><Icon name="lap" size={18} /> Lap</button>{/if}
      <button type="button" class="button icon" onclick={() => togglePause(span.id)} aria-label={life.isPaused ? 'Resume' : 'Pause'}><Icon name={life.isPaused ? 'play' : 'pause'} size={18} /></button>
      {#if tracker.tag !== 'sleep'}<button type="button" class="button icon" onclick={() => go(`zen/${tracker.tag}`)} aria-label="Zen: only the time" title="Zen: only the time"><Icon name="full" size={18} /></button>{/if}
      {#if tracker.tag === 'sleep' && !row}<button type="button" class="button icon" onclick={() => go(`night/${span.id}`)} aria-label="Nightstand"><Icon name="moon" size={18} /></button>{/if}
    </div>

    {#if zero}
      <div class="row wrap" role="group" aria-label="Time is up">
        {#if next}<button type="button" class="chip" onclick={() => (finish(span), begin(next.tag), cue('done'))}><Icon name="play" size={13} /> {next.label}</button>{/if}
        <button type="button" class="chip" onclick={() => aimIn(span, 5 * MIN)}>5 more minutes</button>
        <button type="button" class="chip num" onclick={() => (stop(span.id, { at: zero }), cue('done'))}>Stopped at {clockText(minuteOf(zero), store.settings.hour12)}</button>
      </div>
    {/if}

    {#if lapAsk}
      <div class="ask">
        <div class="row spread"><b>Lap {life.laps.length}</b><button type="button" class="button small quiet" onclick={() => skipLap(lapAsk.note.id)}>Skip</button></div>
        {#if lastLap?.length === lapAsk.tags.length}
          <button type="button" class="button same" onclick={() => saveLap(Object.fromEntries(lastLap.map(([t, v]) => [t, v ?? null])))}><Icon name="check" size={18} /> Same as last: {lastLap.map(([t, v]) => show(store.ix, t, v!)).join(' × ')}</button>
        {/if}
        {#key lapAsk.note.id}<Questions tags={lapAsk.tags} bind:answers={lapAnswers} latest form="card" />{/key}
        {#if Object.values(lapAnswers).some((v) => v != null)}<button type="button" class="button main" onclick={() => saveLap(lapAnswers)}>Save lap {life.laps.length}</button>{/if}
      </div>
    {/if}
  {/if}

  {#if inline}
    <div class="ask">
      <div class="row spread">
        <b>{inline.mark === 'start' ? 'Before you go' : `How was it? ${loosely(human, inline.span.end! - inline.span.start, giveOfSpan(inline.span, inline.span.end! - inline.span.start))}`}</b>
        <button type="button" class="button small quiet" onclick={() => (answer({ span: inline.span.id, mark: inline.mark }, {}), (answers = {}))}>Skip</button>
      </div>
      {#key inline.span.id + inline.mark}<Questions tags={inline.tags} bind:answers />{/key}
      <button type="button" class="button main" disabled={!Object.values(answers).some((v) => v != null)} onclick={() => (answer({ span: inline.span.id, mark: inline.mark }, answers), (answers = {}))}>Save</button>
    </div>
  {:else if waits && span}
    <button type="button" class="chip on" onclick={() => ui.show({ kind: 'ask', tags: waits.tags, title: `Before ${low(tracker.label)}`, span: waits.span.id, mark: waits.mark })}>{waits.tags.length} {waits.tags.length === 1 ? 'question' : 'questions'} from the start</button>
  {/if}
</article>

<style>
  .tile {
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    position: relative;
    overflow: hidden;
    grid-column: span 2;
    display: grid;
    gap: 12px;
    align-content: center;
    padding: 12px;
    border-radius: var(--r);
    background: var(--card);
    box-shadow: inset 4px 0 var(--c);
    padding-left: 16px;
  }
  .live {
    background: color-mix(in oklab, var(--c) 13%, var(--card));
  }
  .title {
    min-height: 44px;
    min-width: 0;
  }
  .title > .grow {
    display: grid;
  }
  small {
    font-size: 0.84rem;
  }
  .emoji {
    font-size: 1.6rem;
    line-height: 1;
  }
  .go {
    background: var(--c);
    color: var(--on);
    min-height: 48px;
  }
  .button.small {
    min-height: 48px;
    background: none;
    color: var(--dim);
    padding: 0 8px;
  }
  .button.quiet {
    min-height: 40px;
    color: var(--accent);
  }
  .dial.tap {
    cursor: pointer;
    user-select: none;
    -webkit-user-select: none;
    padding: 10px 0;
    margin: -6px 0;
  }
  .acts {
    display: flex;
    gap: 8px;
  }
  .acts .button {
    flex: 1;
    min-height: 54px;
    background: color-mix(in oklab, var(--c) 24%, var(--card));
  }
  .acts .stop {
    background: var(--ink);
    color: var(--page);
  }
  .acts .icon {
    flex: 0 0 54px;
    padding: 0;
  }
  .own {
    gap: 4px;
  }
  .own input {
    width: 44px;
    min-height: 0;
    padding: 2px 0;
    border: 0;
    border-radius: 0;
    background: none;
    appearance: textfield;
    -moz-appearance: textfield;
  }
  .own input::-webkit-inner-spin-button {
    display: none;
  }
  .own:focus-within {
    outline: 3px solid var(--accent);
  }
  .own input:focus {
    outline: none;
  }
  .own.set input {
    text-align: right;
  }
  .own button {
    min-height: 30px;
    padding: 0 8px;
    margin-right: -8px;
  }
  .ask {
    display: grid;
    gap: 12px;
    padding-top: 10px;
    border-top: 1px solid var(--line);
  }
  .same {
    white-space: normal;
  }
  .flash {
    position: absolute;
    inset: 0;
    background: var(--c);
    pointer-events: none;
    animation: flash 0.5s ease-out forwards;
  }
  @keyframes flash {
    from {
      opacity: 0.7;
    }
    to {
      opacity: 0;
    }
  }
  .big {
    padding: 20px 18px 18px 22px;
    gap: 20px;
  }
  .big:not(.live) > header {
    flex-wrap: wrap;
  }
  .big:not(.live) .go {
    flex: 1 0 100%;
    min-height: 88px;
    font-size: 1.3rem;
  }
  .row.tile {
    gap: 8px;
    padding-block: 6px;
    border-radius: 10px;
  }
  .row.tile {
    display: grid;
  }
</style>
