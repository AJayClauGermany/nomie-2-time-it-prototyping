<script lang="ts">
  import { cueChange } from './feedback.svelte'
  import { wordFor } from '../core/stops'
  import { bounds, round, steps, type InputProps } from './shared'
  /** A ruler moved by the browser's own scrolling: momentum, snapping and wheels come for free. */
  let { tracker, value, usual, set }: InputProps = $props()
  const b = $derived(bounds(tracker))
  const all = $derived(steps(tracker).slice(0, 2001))
  const W = 12
  let el = $state<HTMLElement>()
  let quiet = true
  const start = $derived(typeof value === 'number' ? value : (usual ?? b.min))

  $effect(() => {
    if (!el) return
    const want = Math.round((start - b.min) / b.step) * W
    if (Math.abs(el.scrollLeft - want) > W) {
      quiet = true
      el.scrollLeft = want
    }
  })
</script>

<div class="tape" style:--c="var(--{tracker.colour})">
  <output class={["num", { dim: value === null }]}>{round(start)} <small>{tracker.unit ?? ''}{wordFor(tracker, start) ?? ''}</small></output>
  <div
    class="rail" bind:this={el} role="slider" tabindex="0" aria-label={tracker.label} aria-valuenow={start} aria-valuemin={b.min} aria-valuemax={b.max}
    onpointerdown={() => (quiet = false)} onwheel={() => (quiet = false)} onkeydown={() => (quiet = false)} ontouchstart={() => (quiet = false)}
    onscroll={(e) => {
      if (quiet) return
      const n = all[Math.min(all.length - 1, Math.max(0, Math.round(e.currentTarget.scrollLeft / W)))]
      if (n !== value) {
        cueChange(start, n, b.step * 10)
        set(n)
      }
    }}
  >
    <div class="marks" style:width="{all.length * W}px">
      {#each all as n, i (n)}{#if i % 5 === 0}<i class={{ big: i % 10 === 0 }} style:left="{i * W}px">{#if i % 10 === 0}<span class="num">{n}</span>{/if}</i>{/if}{/each}
    </div>
  </div>
</div>

<style>
  .tape {
    position: relative;
  }
  output {
    display: block;
    text-align: center;
    font-size: 1.5rem;
    font-weight: 700;
  }
  small {
    font-size: 0.9rem;
    font-weight: 400;
  }
  .tape::after {
    content: '';
    position: absolute;
    left: 50%;
    bottom: 0;
    height: 56px;
    width: 3px;
    margin-left: -1.5px;
    border-radius: 2px;
    background: var(--c);
    pointer-events: none;
  }
  .rail {
    overflow-x: auto;
    scrollbar-width: none;
    height: 56px;
    border-radius: 10px;
    background: var(--sunk);
    padding: 0 50%;
    scroll-snap-type: x proximity;
  }
  .marks {
    position: relative;
    height: 100%;
    background: repeating-linear-gradient(to right, var(--line) 0 1px, transparent 1px 12px) 0 0 / 100% 12px no-repeat;
  }
  i {
    position: absolute;
    top: 0;
    width: 1px;
    height: 18px;
    background: var(--dim);
    font-style: normal;
  }
  .big {
    height: 26px;
  }
  span {
    position: absolute;
    top: 28px;
    translate: -50% 0;
    font-size: 0.8rem;
  }
</style>
