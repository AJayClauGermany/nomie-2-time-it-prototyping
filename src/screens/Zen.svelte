<script lang="ts">
  import { low } from '../lang/lang'
  import { life as lifeOf } from '../core/span'
  import { clock as clockText, hms, human, minuteOf } from '../core/time'
  import type { Zen, ZenPart } from '../core/types'
  import { cue } from '../inputs/feedback.svelte'
  import { wake } from '../platform/device.svelte'
  import { mark, togglePause, usualAim } from '../state/actions'
  import { begin, finish } from '../state/asks.svelte'
  import { clock } from '../state/clock.svelte'
  import { go } from '../state/route.svelte'
  import { store } from '../state/store.svelte'
  import Icon from '../ui/Icon.svelte'

  /**
   * Nothing but the time, as large as it gets: for a phone leaning against a kettlebell. What else is on it is up to
   * the person, for each timer. A tap brings the buttons back for a moment, unless it was given something else to do.
   */
  let { tag }: { tag: string } = $props()
  const t = $derived(store.tracker(tag))
  const zen: Zen = $derived(t.zen ?? { show: [] })
  const span = $derived(store.running.find((s) => s.tag === tag))
  const notes = $derived((span && store.ix.bySpan.get(span.id)) ?? [])
  const life = $derived(span && lifeOf(span, notes, Math.max(clock.second, notes.at(-1)?.at ?? 0)))
  const aim = $derived(span ? span.aim : usualAim(tag))
  const down = $derived(!!aim && !!t.aim && !t.aim.up)
  const left = $derived((aim ?? 0) - (life?.active ?? 0))
  const time = $derived(down ? (left > 0 ? hms(Math.ceil(left / 1000) * 1000) : `+${hms(-left)}`) : hms(life?.active ?? 0))
  const has = (p: ZenPart) => zen.show.includes(p)
  const usual = $derived(store.ix.usual(tag))

  let near = $state(false)
  let setting = $state(false)
  let hide: ReturnType<typeof setTimeout> | undefined
  /** Brings the buttons back, and lets them go again. */
  function peek() {
    near = true
    clearTimeout(hide)
    hide = setTimeout(() => (near = false), 5000)
  }
  peek()
  $effect(() => () => clearTimeout(hide))
  $effect(() => {
    void wake.keep(true)
    return () => void wake.keep(false)
  })

  function lap() {
    if (!span || life?.isPaused) return
    mark(span.id, 'lap')
    cue('major')
  }
  function tap() {
    if (setting) {
      setting = false
      peek()
    } else if (!span) start()
    else if (zen.tap === 'lap' && !life?.isPaused) lap()
    else if (zen.tap === 'pause') pause()
    else peek()
  }
  function start() {
    begin(tag)
    cue('done')
  }
  function pause() {
    if (span) togglePause(span.id)
    cue('press')
  }
  function stop() {
    const s = span
    cue('done')
    if (s) go('now', () => finish(s))
  }
  const edit = (f: Partial<Zen>) => store.put('tracker', tag, { zen: { ...zen, ...f } })
  const toggle = (p: ZenPart) => edit({ show: has(p) ? zen.show.filter((x) => x !== p) : [...zen.show, p] })
  const INFO: [ZenPart, string][] = [['name', 'Name'], ['laps', 'Laps'], ['length', 'Length'], ['clock', 'Time of day']]
  const BUTTONS: [ZenPart, string][] = [['stop', 'Stop'], ['lap', 'Lap'], ['pause', 'Pause']]
  const buttons = $derived(BUTTONS.filter(([p]) => has(p) || near || setting))
</script>

<main class={['zen', zen.look, { near: near || setting, setting }]} style:--c="var(--{t.colour})" style:--n={time.length}>
  <!-- svelte-ignore a11y_no_static_element_interactions (shows what is there anyway once it moves) -->
  <button type="button" class="pad" onclick={tap} onpointermove={(e) => e.pointerType === 'mouse' && !near && peek()} aria-label={!span ? `Start ${low(t.label)}` : zen.tap === 'lap' ? 'Lap' : zen.tap === 'pause' ? (life?.isPaused ? 'Go on' : 'Pause') : 'Show the buttons'}>
    {#if has('name')}<span class="above">{t.emoji} {t.label}</span>{/if}
    <span class={['time num', { paused: life?.isPaused || !span }]} role="timer">{time}</span>
    <span class="below num">
      {#if !span}<span>Tap to start</span>{:else if life?.isPaused}<span>Paused</span>{/if}
      {#if has('laps') && life}<span>{life.laps.length ? `Lap ${life.laps.length + 1} · ${hms(life.current.active)} · last ${hms(life.laps.at(-1)!.active)}` : 'Lap 1'}</span>{/if}
      {#if has('length') && (aim || usual)}<span>{aim ? `of ${human(aim)}` : `usually ${human(usual!)}`}</span>{/if}
      {#if has('clock')}<span>{clockText(minuteOf(clock.minute), store.settings.hour12)}</span>{/if}
    </span>
  </button>

  {#if span && buttons.length}
    <div class="acts">
      {#each buttons as [p, name] (p)}
        {#if p === 'stop'}<button type="button" onclick={stop}><Icon name="stop" size={26} /><span>{name}</span></button>
        {:else if p === 'lap'}<button type="button" disabled={life?.isPaused} onclick={lap}><Icon name="lap" size={26} /><span>{name}</span></button>
        {:else}<button type="button" onclick={pause}><Icon name={life?.isPaused ? 'play' : 'pause'} size={26} /><span>{life?.isPaused ? 'Go on' : name}</span></button>{/if}
      {/each}
    </div>
  {/if}

  <button type="button" class="corner left" aria-label="Leave this view, keep counting" onclick={() => go('now')}><Icon name="down" size={26} /></button>
  <button type="button" class="corner right" aria-label="What to show" aria-expanded={setting} onclick={() => ((setting = !setting), peek())}><Icon name="gear" size={24} /></button>

  {#if setting}
    <section class="set stack" aria-label="What to show">
      <div class="row wrap"><b>Besides the time</b>{#each INFO as [p, name] (p)}<button type="button" class="chip" aria-pressed={has(p)} onclick={() => toggle(p)}>{name}</button>{/each}</div>
      <div class="row wrap"><b>Buttons that stay</b>{#each BUTTONS as [p, name] (p)}<button type="button" class="chip" aria-pressed={has(p)} onclick={() => toggle(p)}>{name}</button>{/each}</div>
      <div class="row wrap" role="radiogroup" aria-label="A tap anywhere"><b>A tap anywhere</b>{#each [[undefined, 'Shows the buttons'], ['lap', 'Laps'], ['pause', 'Pauses']] as const as [v, name] (name)}<button type="button" class="chip" role="radio" aria-checked={zen.tap === v} onclick={() => edit({ tap: v })}>{name}</button>{/each}</div>
      <div class="row wrap" role="radiogroup" aria-label="Background"><b>Background</b>{#each [[undefined, 'Like the app'], ['dark', 'Black'], ['colour', 'Its colour']] as const as [v, name] (name)}<button type="button" class="chip" role="radio" aria-checked={zen.look === v} onclick={() => edit({ look: v })}>{name}</button>{/each}</div>
      <label class="row"><input type="checkbox" checked={zen.open ?? false} onchange={(e) => edit({ open: e.currentTarget.checked || undefined })} /> Open this whenever {low(t.label)} starts</label>
    </section>
  {/if}
</main>

<style>
  main {
    position: fixed;
    inset: 0;
    z-index: 10;
    container-type: size;
    background: var(--page);
    color: var(--ink);
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto auto;
  }
  .dark {
    color-scheme: dark;
    background: #000;
    color: #fff;
  }
  .colour {
    color-scheme: light;
    background: color-mix(in oklab, var(--c) 45%, #fff);
    color: #14140f;
  }
  .pad {
    grid-row: 1;
    min-width: 0;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 2cqmin;
    text-align: center;
    user-select: none;
    -webkit-user-select: none;
    outline-offset: -6px;
  }
  /* Digits are about 0.6 em wide. As large as fits, both ways. */
  .time {
    font-size: min(calc(150cqw / var(--n)), 62cqh);
    line-height: 1;
    font-weight: 700;
    letter-spacing: -0.03em;
    white-space: nowrap;
  }
  .setting .time {
    font-size: min(calc(150cqw / var(--n)), 22cqh);
  }
  .paused {
    opacity: 0.5;
  }
  .above,
  .below {
    font-size: clamp(1.1rem, 4.4cqmin, 2.4rem);
  }
  .below {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0 1.2em;
  }
  .acts {
    grid-row: 2;
    display: flex;
    justify-content: center;
    gap: 14px;
    padding: 0 16px calc(18px + var(--safe-b));
  }
  .acts button {
    flex: 0 1 150px;
    min-height: 72px;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 2px;
    border-radius: 18px;
    background: color-mix(in oklab, currentColor 12%, transparent);
    font-weight: 600;
  }
  .corner {
    position: absolute;
    top: calc(8px + var(--safe-t));
    width: 56px;
    height: 56px;
    display: grid;
    place-items: center;
    opacity: 0.35;
    transition: opacity 0.3s;
  }
  .near .corner,
  .corner:focus-visible {
    opacity: 1;
  }
  .left {
    left: 8px;
  }
  .right {
    right: 8px;
  }
  .set {
    grid-row: 3;
    max-height: 56cqh;
    overflow-y: auto;
    padding: 16px 16px calc(16px + var(--safe-b));
    background: var(--card);
    color: var(--ink);
    border-radius: 18px 18px 0 0;
  }
  .set b {
    flex-basis: 100%;
    font-size: 0.92rem;
  }
  @media (min-width: 700px) {
    .set b {
      flex-basis: 170px;
    }
  }
</style>
