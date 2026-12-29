<script lang="ts">
  import { untrack } from 'svelte'
  import { loosely } from '../core/about'
  import { readValue } from '../core/text'
  import { human, MIN } from '../core/time'
  import { amount, neat } from '../core/units'
  import { ROUGHLY, worth } from '../core/worth'
  import { bounds, round, type InputProps, type Loose } from './shared'
  import Stops from './Stops.svelte'
  /** From where to where: a slider with two ends, and both can be typed. For what nobody measured. */
  let { tracker, value, usual, set, fixed = false, done }: Pick<InputProps, 'tracker' | 'usual'> & {
    value: Loose | null
    set: (value: Loose) => void
    /** The middle stays where it is, so both ends move together. */
    fixed?: boolean
    /** An end was let go of. */
    done?: () => void
  } = $props()

  const isTime = $derived(tracker.type === 'timer')
  /** The slider counts lengths in minutes. */
  const each = $derived(isTime ? MIN : 1)
  const b = $derived(bounds(tracker))
  const isScale = $derived(tracker.type === 'range')
  const nice = (x: number) => {
    const all = isTime ? [15, 30, 60, 120, 180, 240, 360, 480, 720, 1440] : [1, 2, 2.5, 5, 10].map((k) => k * 10 ** Math.floor(Math.log10(x)))
    return all.find((n) => n >= x) ?? x
  }
  const roof = (x: number) => ((isScale || tracker.max !== undefined) && x <= b.max ? b.max : nice(Math.max(x, 1) * 1.5))
  const ground = (x: number) => (isScale || (tracker.min !== undefined && x >= b.min) ? b.min : x < 0 ? -nice(-x * 1.5) : 0)

  const middle = $derived(value?.n ?? usual ?? (isTime ? 30 * MIN : (b.min + b.max) / 2))
  const by = $derived(value && value.by !== true ? value.by : Math.abs(middle) * ROUGHLY)
  // It stays as long as it is while an end is moved, and grows when one is let go of at its edge.
  let top = $state(untrack(() => roof((middle + by) / each)))
  let bottom = $state(untrack(() => ground((middle - by) / each)))
  const max = $derived((middle + by) / each > top ? roof((middle + by) / each) : top)
  const min = $derived((middle - by) / each < bottom ? ground((middle - by) / each) : bottom)
  const step = $derived(tracker.step ?? (isScale ? 1 : isTime ? (max <= 120 ? 1 : 5) : Math.max(max >= 20 ? 1 : 0.1, nice((max - min) / 200))))
  /** Nobody chose these ends, so they need not be odd ones. */
  const tidy = (x: number) => Math.min(max, Math.max(min, round(Math.round(x / step) * step)))
  const chosen = $derived(!!value && value.by !== true)
  const ends = $derived([middle - by, middle + by].map((x) => (chosen ? round(x / each) : tidy(x / each))))
  const at = (x: number) => (x - min) / (max - min || 1)

  function move(i: 0 | 1, to: number, push = false) {
    let [low, high] = ends
    if (fixed) {
      const half = Math.max(step, i ? to - middle / each : middle / each - to)
      return set({ n: middle, by: Math.min(half * each, middle) })
    }
    const wide = high - low
    if (i) [low, high] = to > low ? [low, to] : push ? [Math.max(Math.min(min, to - step), to - wide), to] : [low, low + step]
    else [low, high] = to < high ? [to, high] : push ? [to, to + wide] : [high - step, high]
    set({ n: round((low + high) / 2) * each, by: round((high - low) / 2) * each })
  }
  function letGo() {
    if (ends[1] >= max) top = roof(ends[1])
    if (ends[0] <= min) bottom = ground(ends[0])
    done?.()
  }
  function typed(i: 0 | 1, e: Event & { currentTarget: HTMLInputElement }) {
    const s = e.currentTarget.value.trim()
    const n = worth(readValue(s), s, tracker)
    if (s && n !== null) {
      // 400 as the lower end of 200 to 300 means that the upper one is not 300 either.
      move(i, round(n / each), true)
      letGo()
    }
    e.currentTarget.value = text(ends[i])
  }
  const text = (x: number) => (isTime && x ? human(x * each) : String(round(x)))
  const say = (n: number) => (isTime ? human(n) : amount(neat(n), tracker.unit))
  const names = ['at least', 'at most']
</script>

<div class={['between', { untouched: !chosen }]} style:--c="var(--{tracker.colour})">
  <div class="row">
    {#each [0, 1] as const as i (i)}
      {#if i}<span class="dim small">to</span>{/if}
      <input class="num" type="text" inputmode={isTime ? 'text' : 'decimal'} autocomplete="off" aria-label="{tracker.label}, {names[i]}" value={value ? text(ends[i]) : ''} placeholder={text(ends[i])} onchange={(e) => typed(i, e)} />
    {/each}
  </div>
  <div class="track" style:--from={at(ends[0])} style:--to={at(ends[1])}>
    <i></i>
    {#each [0, 1] as const as i (i)}
      <input type="range" {min} {max} {step} value={ends[i]} aria-label="{tracker.label}, {i ? 'upper' : 'lower'} end" aria-valuetext={say(ends[i] * each)}
        oninput={(e) => {
          move(i, Number(e.currentTarget.value))
          // An end that met the other one stays there, also on screen.
          e.currentTarget.value = String(ends[i])
        }} onchange={letGo} />
    {/each}
  </div>
  {#if isScale}<Stops {tracker} left={14} right={14} />{:else}<div class="row spread small dim num"><span>{text(min)}</span><span>{text(max)}</span></div>{/if}
  <p class="small dim" role="status">{!value ? 'From where to where?' : chosen ? `Counts as ${say(middle)}, give or take` : `${loosely(say, middle, true).replace(/^a/, 'A')}. Move an end if you know more`}</p>
</div>

<style>
  .between {
    display: grid;
    gap: 6px;
    min-width: 0;
  }
  .row > input {
    flex: 1;
    min-width: 0;
    text-align: center;
    font-weight: 650;
  }
  .track {
    position: relative;
    height: 44px;
  }
  .track::before,
  .track i {
    content: '';
    position: absolute;
    top: 19px;
    left: 0;
    right: 0;
    height: 6px;
    border-radius: 3px;
    background: var(--line);
  }
  /* The middle of a handle is never at the very edge, so what is between them ends where they are. */
  .track i {
    left: calc(14px + (100% - 28px) * var(--from));
    right: auto;
    width: calc((100% - 28px) * (var(--to) - var(--from)));
    background: var(--c);
  }
  .track input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 44px;
    margin: 0;
    padding: 0;
    background: none;
    border: 0;
    appearance: none;
    -webkit-appearance: none;
    /* Only the handles, so that the one on top does not cover the other. */
    pointer-events: none;
  }
  .track input::-webkit-slider-runnable-track {
    background: none;
  }
  .track input::-moz-range-track {
    background: none;
  }
  .track input::-webkit-slider-thumb {
    -webkit-appearance: none;
    pointer-events: auto;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    border: 3px solid var(--card);
    background: var(--c);
    box-shadow: 0 0 0 1px var(--dim);
    cursor: grab;
  }
  .track input::-moz-range-thumb {
    pointer-events: auto;
    box-sizing: border-box;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    border: 3px solid var(--card);
    background: var(--c);
    box-shadow: 0 0 0 1px var(--dim);
    cursor: grab;
  }
  .untouched i {
    opacity: 0.45;
  }
  p {
    text-align: center;
  }
</style>
