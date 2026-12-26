<script lang="ts">
  import { life as lifeOf, reaches } from '../core/span'
  import { clock as clockText, human, medianMinute, minuteOf } from '../core/time'
  import { token } from '../core/text'
  import { cue } from '../inputs/feedback.svelte'
  import Composer from '../now/Composer.svelte'
  import { wake } from '../platform/device.svelte'
  import { aimIn, write } from '../state/actions'
  import { alerts } from '../state/alerts.svelte'
  import { finish } from '../state/asks.svelte'
  import { clock } from '../state/clock.svelte'
  import { go } from '../state/route.svelte'
  import { store } from '../state/store.svelte'
  import Icon from '../ui/Icon.svelte'

  /**
   * For the phone on the nightstand. Almost black, no small targets, nothing to aim at: tap anywhere for "I am
   * awake", hold for "I am up". Everything else is behind the pen.
   */
  let { id }: { id: string } = $props()
  const span = $derived(store.get('span', id))
  const life = $derived(span && lifeOf(span, store.ix.bySpan.get(id) ?? [], clock.minute))
  const woke = $derived(store.ix.notes.filter((n) => n.span === id && /#woke\b/.test(n.text)))
  let writing = $state(false)
  let setting = $state(false)
  const alarm = $derived(span && life && reaches(span, life))
  const usualUp = $derived(store.ix.finished('sleep').length > 2 ? medianMinute([...store.ix.clockTimes('sleep', 'end').values()].slice(-14)) : 7 * 60)
  let time = $state('')
  function wakeAt(e: SubmitEvent) {
    e.preventDefault()
    if (!span) return
    const minute = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
    const now = new Date(clock.now())
    let at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, minute).getTime()
    if (at <= clock.now()) at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, minute).getTime()
    aimIn(span, at - clock.now())
    alerts.arm(true)
    setting = false
  }
  let hold = $state(0)
  let frame = 0
  let from = 0
  let shift = $state({ x: 0, y: 0 })

  // The same pixels lit for eight hours leave a mark on some screens, so the clock wanders a little.
  $effect(() => {
    void clock.minute
    shift = { x: Math.round(Math.random() * 40 - 20), y: Math.round(Math.random() * 60 - 30) }
  })
  $effect(() => {
    if (span && span.end !== undefined) go('now')
  })
  $effect(() => {
    void wake.keep(true)
    return () => void wake.keep(false)
  })

  function down(e: PointerEvent) {
    if (e.button !== 0) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    from = performance.now()
    const tick = () => {
      hold = Math.min(1, (performance.now() - from) / 1100)
      if (hold >= 1) return up(true)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
  }
  function up(done = false) {
    cancelAnimationFrame(frame)
    if (!from) return
    const long = done || hold >= 1
    const tap = performance.now() - from < 350
    from = 0
    hold = 0
    if (long && span) {
      cue('done')
      const s = span
      go('now', () => finish(s))
    } else if (tap) {
      write(token('woke'), { span: id })
      cue('press')
    }
  }
</script>

<main class="night">
  <button type="button" class="pad" aria-label="Tap when you are awake. Hold to get up." onpointerdown={down} onpointerup={() => up()} onpointercancel={() => ((from = 0), (hold = 0), cancelAnimationFrame(frame))} onclick={(e) => e.detail === 0 && (from = performance.now(), up())} oncontextmenu={(e) => e.preventDefault()}>
    <span class="mid" style:translate="{shift.x}px {shift.y}px">
      <svg viewBox="-60 -60 120 120" aria-hidden="true"><circle r="54" /><circle r="54" class="up" pathLength="1" stroke-dasharray="{hold} 2" /></svg>
      <b class="num">{clockText(minuteOf(clock.minute), store.settings.hour12)}</b>
      <span>{life ? human(life.total) : ''}{woke.length ? ` · awake ${woke.length}×` : ''}</span>
    </span>
    <span class="how">Tap: I’m awake · Hold: I’m up</span>
  </button>
  <button type="button" class="corner left" aria-label="Leave this screen, keep sleeping" onclick={() => go('now')}><Icon name="down" /></button>
  <button type="button" class="corner right" aria-label="Write down a dream" onclick={() => ((writing = !writing), (setting = false))}><Icon name="pen" /></button>
  <button type="button" class="corner alarm num" aria-label={alarm ? `Alarm at ${clockText(minuteOf(alarm), store.settings.hour12)}` : 'Set an alarm'} onclick={() => ((setting = !setting), (writing = false), (time = clockText(alarm ? minuteOf(alarm) : Math.round(usualUp / 5) * 5)))}><Icon name="bell" />{#if alarm}{clockText(minuteOf(alarm), store.settings.hour12)}{/if}</button>
  {#if setting}
    <form class="write row" onsubmit={wakeAt}>
      <label class="grow row">Wake me at<input type="time" bind:value={time} required /></label>
      {#if span?.aim}<button type="button" class="button" onclick={() => (store.put('span', id, { aim: undefined }), (setting = false))}>Off</button>{/if}
      <button class="button">Set</button>
      <p class="small">Works while this screen stays open. Until you trust it, set a second one.</p>
    </form>
  {/if}
  {#if writing}<div class="write"><Composer span={id} placeholder="A dream, a thought…" onsaved={() => (writing = false)} /></div>{/if}
</main>

<style>
  main {
    position: fixed;
    inset: 0;
    z-index: 10;
    color-scheme: dark;
    background: #000;
    color: #8a5a44;
    display: grid;
  }
  .pad {
    display: grid;
    place-items: center;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    outline-offset: -6px;
  }
  .mid {
    position: relative;
    display: grid;
    place-content: center;
    justify-items: center;
    width: 300px;
    height: 300px;
  }
  .mid b {
    font-size: 4.6rem;
    font-weight: 300;
    line-height: 1.1;
  }
  svg {
    position: absolute;
    inset: 0;
    rotate: -90deg;
  }
  circle {
    fill: none;
    stroke: #20140f;
    stroke-width: 2;
  }
  .up {
    stroke: #c47a56;
    stroke-width: 4;
  }
  .how {
    position: absolute;
    bottom: calc(30px + var(--safe-b));
    font-size: 0.9rem;
    color: #7a5140;
  }
  .corner {
    position: absolute;
    top: calc(10px + var(--safe-t));
    width: 52px;
    height: 52px;
    display: grid;
    place-items: center;
  }
  .alarm {
    left: 50%;
    translate: -50%;
    width: auto;
    min-width: 72px;
    display: flex;
    gap: 6px;
    align-items: center;
    justify-content: center;
  }
  .write.row {
    flex-wrap: wrap;
    padding-inline: 18px;
  }
  .write input {
    width: auto;
  }
  .write .button {
    background: #2c1d16;
    color: #d79a78;
  }
  .left {
    left: 10px;
  }
  .right {
    right: 10px;
  }
  .write {
    position: absolute;
    inset: auto 0 0;
    padding: 12px 12px calc(12px + var(--safe-b));
    background: #0b0908;
    --card: #14100e;
    --ink: #b98a74;
    --line: #2c1d16;
    --dim: #8a5a44;
    color: var(--ink);
  }
</style>
