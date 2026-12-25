<script lang="ts">
  import { cueChange } from './feedback.svelte'
  import { drag, slider } from './gestures'
  import { bounds, snap, type InputProps } from './shared'
  /** The sky clears as the value rises. For feelings that a number does not fit. */
  let { tracker, value, usual, set }: InputProps = $props()
  const b = $derived(bounds(tracker))
  const n = $derived(typeof value === 'number' ? value : (usual ?? (b.min + b.max) / 2))
  const s = $derived(tracker.good === 'down' ? 1 - (n - b.min) / (b.max - b.min) : (n - b.min) / (b.max - b.min))
  const words = ['Storm', 'Rain', 'Cloudy', 'Bright', 'Clear']
  const move = (p: { x: number; w: number }) => {
    let part = Math.min(1, Math.max(0, p.x / p.w))
    if (tracker.good === 'down') part = 1 - part
    const next = snap(b.min + part * (b.max - b.min), tracker)
    if (next !== value) cueChange(n, next, 1e9)
    set(next)
  }
</script>

<div
  class={["sky", { untouched: value === null }]} style:--s={s}
  {...slider({ label: tracker.label, value: n, min: b.min, max: b.max, step: b.step, text: words[Math.round(s * 4)], set: (v) => set(snap(v, tracker)) })}
  {@attach drag({ start: (p) => move(p), move, touch: 'pan-y' })}
>
  <svg viewBox="0 0 300 92" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <circle cx={30 + s * 240} cy={74 - s * 44} r="17" fill="#ffd34d" opacity={0.25 + s * 0.75} />
    {#each [[60, 34, 26], [120, 26, 32], [190, 32, 28], [245, 24, 26]] as [x, y, r], i}
      <g opacity={Math.max(0, Math.min(1, 1.15 - s * 1.25 - i * 0.05))} transform="translate({s * (i % 2 ? 40 : -40)} 0)">
        <ellipse cx={x} cy={y} rx={r * 1.6} ry={r * 0.6} fill="#c9ced8" /><ellipse cx={x + 12} cy={y - 8} rx={r * 0.8} ry={r * 0.55} fill="#dfe3ea" />
        {#if s < 0.45}{#each [0, 1, 2] as k}<path d="M{x - 18 + k * 18} {y + 20}l-5 {14 + (0.45 - s) * 30}" stroke="#d7e6ff" stroke-width="2" stroke-linecap="round" />{/each}{/if}
      </g>
    {/each}
  </svg>
  <b>{value === null ? 'Drag the sun' : words[Math.round(s * 4)]}</b>
</div>

<style>
  .sky {
    position: relative;
    height: 92px;
    border-radius: 12px;
    overflow: hidden;
    cursor: ew-resize;
    user-select: none;
    -webkit-user-select: none;
    background: color-mix(in oklab, #3f86d8 calc(var(--s) * 100%), #3c4252);
  }
  .untouched {
    filter: grayscale(0.7);
  }
  svg {
    width: 100%;
    height: 100%;
  }
  b {
    position: absolute;
    left: 12px;
    bottom: 8px;
    color: #fff;
    pointer-events: none;
    text-shadow: 0 1px 3px rgb(0 0 0 / 0.5);
  }
</style>
