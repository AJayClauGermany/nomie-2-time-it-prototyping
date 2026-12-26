<script lang="ts">
  import { cueChange } from './feedback.svelte'
  import { drag, slider } from './gestures'
  import { bounds, snap, type InputProps } from './shared'
  import Stops from './Stops.svelte'
  /** A battery to fill, or a thermometer to raise. Both are one drag or one tap. */
  let { tracker, value, usual, set, look }: InputProps & { look: 'battery' | 'thermo' } = $props()
  const b = $derived(bounds(tracker))
  const n = $derived(typeof value === 'number' ? value : (usual ?? b.min))
  const part = $derived((n - b.min) / (b.max - b.min))
  const cells = $derived((b.max - b.min) / b.step <= 10 ? Math.round((b.max - b.min) / b.step) : 0)
  const move = (p: { x: number; w: number }) => {
    const next = snap(b.min + Math.min(1, Math.max(0, p.x / p.w)) * (b.max - b.min), tracker)
    if (next !== value) cueChange(n, next, 1e9)
    set(next)
  }
</script>

<div
  class={['level', look, { untouched: value === null }]}
  style:--c="var(--{tracker.colour})"
  {...slider({ label: tracker.label, value: n, min: b.min, max: b.max, step: b.step, big: b.step * 2, text: `${n}`, set: (v) => set(snap(v, tracker)) })}
  {@attach drag({ start: (p) => move(p), move, touch: 'pan-y' })}
>
  <i style:width="{Math.max(look === 'battery' ? 6 : 0, part * 100)}%"></i>
  {#each { length: Math.max(0, cells - 1) } as _, k}<s style:left="{((k + 1) / cells) * 100}%"></s>{/each}
</div>
<Stops {tracker} {value} left={look === 'thermo' ? 18 : 0} right={look === 'thermo' ? 0 : 8} />

<style>
  .level {
    position: relative;
    height: 44px;
    margin-bottom: 4px;
    background: var(--sunk);
    cursor: ew-resize;
    user-select: none;
    -webkit-user-select: none;
  }
  .battery {
    margin-right: 8px;
    border-radius: 9px;
    border: 3px solid var(--sunk);
  }
  .battery::after {
    content: '';
    position: absolute;
    right: -11px;
    top: 10px;
    bottom: 10px;
    width: 6px;
    border-radius: 0 4px 4px 0;
    background: var(--sunk);
  }
  .thermo {
    height: 26px;
    margin: 9px 0 13px 18px;
    border-radius: 0 13px 13px 0;
  }
  .thermo::before {
    content: '';
    position: absolute;
    left: -20px;
    top: -8px;
    width: 42px;
    height: 42px;
    border-radius: 50%;
    background: var(--c);
    z-index: 1;
  }
  i {
    display: block;
    height: 100%;
    background: var(--c);
    border-radius: 6px;
    transition: width 0.12s;
  }
  .thermo i {
    border-radius: 0 13px 13px 0;
  }
  .untouched i,
  .untouched.thermo::before {
    opacity: 0.35;
  }
  s {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    margin-left: -1px;
    background: var(--card);
  }
</style>
