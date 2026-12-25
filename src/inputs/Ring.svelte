<script lang="ts">
  // Adapted from svelte-time-tracker-ui-options, src/lib/range/SleepRing.svelte.
  import { clock, human, mod, turnMinutes } from '../core/time'
  import { cueChange } from './feedback.svelte'
  import { angleAt, drag, slider } from './gestures'

  /** A day on one ring, midnight at the top, so a night needs no special case. `by` says how far each end moved. */
  let { start, end, hour12 = false, step = 5, by }: { start: number; end: number; hour12?: boolean; step?: number; by: (start: number, end: number) => void } = $props()

  const C = 150
  const R = 118
  const polar = (r: number, minute: number) => {
    const a = (minute / 1440) * 2 * Math.PI - Math.PI / 2
    return { x: C + r * Math.cos(a), y: C + r * Math.sin(a) }
  }
  const len = $derived(mod(end - start, 1440))
  const a = $derived(polar(R, start))
  const b = $derived(polar(R, end))
  const path = $derived(`M${a.x} ${a.y}A${R} ${R} 0 ${len > 720 ? 1 : 0} 1 ${b.x} ${b.y}`)
  let held = $state<'start' | 'end' | 'both' | null>(null)
  let last = 0
  let rest = 0

  function move(minutes: number) {
    rest += minutes
    const whole = Math.trunc(rest / step) * step
    if (!whole) return
    rest -= whole
    cueChange(0, whole)
    if (held === 'start' && len - whole > 0 && len - whole < 1435) by(whole, 0)
    else if (held === 'end' && len + whole > 0 && len + whole < 1435) by(0, whole)
    else if (held === 'both') by(whole, whole)
  }
</script>

<svg
  viewBox="0 0 300 300" role="group" aria-label="From {clock(start, hour12)} to {clock(end, hour12)}"
  {@attach drag({
    start: (p) => {
      const r = Math.hypot(p.x - C, p.y - C)
      if (r < 84) return false
      const da = Math.hypot(p.x - a.x, p.y - a.y)
      const db = Math.hypot(p.x - b.x, p.y - b.y)
      last = angleAt(p, C, C) * 4
      rest = 0
      if (Math.min(da, db) < 28) held = da < db ? 'start' : 'end'
      else if (mod(last - start, 1440) < len) held = 'both'
      else return false
    },
    move: (p) => {
      const at = angleAt(p, C, C) * 4
      move(turnMinutes(last, at))
      last = at
    },
    end: () => (held = null),
  })}
>
  <circle cx={C} cy={C} r={R} class="rail" />
  <path d={path} class="arc" />
  {#each { length: 24 } as _, h}
    {const p = $derived(polar(h % 6 ? 88 : 82, h * 60))}
    {#if h % 6 === 0}<text x={p.x} y={p.y + 5} class="h">{hour12 ? ['12a', '6a', '12p', '6p'][h / 6] : h}</text>
    {:else}<circle cx={p.x} cy={p.y} r={h % 3 ? 1.2 : 2.2} class="dot" />{/if}
  {/each}
  <text x={C} y="146" class="len">{human(len * 60_000)}</text>
  <text x={C} y="170" class="sub">{clock(start, hour12)} – {clock(end, hour12)}</text>
  <g {...slider({ label: 'Start', value: start, min: 0, max: 1439, text: clock(start, hour12), step, big: 60, wrap: true, set: (v) => by(turnMinutes(start, v), 0) })}>
    <circle cx={a.x} cy={a.y} r={held === 'start' ? 23 : 19} class="knob" />
    <path d="M{a.x - 4} {a.y - 7}L{a.x + 7} {a.y}L{a.x - 4} {a.y + 7}Z" class="icon" />
  </g>
  <g {...slider({ label: 'End', value: end, min: 0, max: 1439, text: clock(end, hour12), step, big: 60, wrap: true, set: (v) => by(0, turnMinutes(end, v)) })}>
    <circle cx={b.x} cy={b.y} r={held === 'end' ? 23 : 19} class="knob" />
    <rect x={b.x - 6} y={b.y - 6} width="12" height="12" rx="2" class="icon" />
  </g>
</svg>

<style>
  svg {
    width: min(100%, 290px);
    margin: 0 auto;
    border-radius: 50%;
    user-select: none;
    -webkit-user-select: none;
  }
  .rail,
  .arc {
    fill: none;
    stroke-width: 38;
  }
  .rail {
    stroke: var(--sunk);
  }
  .arc {
    stroke: var(--c, var(--accent));
    stroke-linecap: round;
    cursor: grab;
  }
  .knob {
    fill: var(--ink);
  }
  .icon {
    fill: var(--page);
  }
  .dot {
    fill: var(--dim);
  }
  text {
    fill: var(--ink);
    text-anchor: middle;
    font-size: 14px;
  }
  .len {
    font-size: 24px;
    font-weight: 750;
  }
</style>
