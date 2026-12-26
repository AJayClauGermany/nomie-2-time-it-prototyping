<script lang="ts">
  import { cue } from './feedback.svelte'
  import { bounds, round, steps, type InputProps } from './shared'
  import Stops from './Stops.svelte'
  let { tracker, value, usual, set }: InputProps = $props()
  const b = $derived(bounds(tracker))
  // At most five faces, whatever the scale. More would be hard to tell apart.
  const all = $derived(steps(tracker).length <= 5 ? steps(tracker) : [0, 0.25, 0.5, 0.75, 1].map((s) => round(b.min + Math.round((s * (b.max - b.min)) / b.step) * b.step)))
  const share = (n: number) => ((n - b.min) / (b.max - b.min)) * (tracker.good === 'down' ? -2 : 2) + (tracker.good === 'down' ? 1 : -1)
</script>

<div class="faces" role="radiogroup" aria-label={tracker.label} style:--c="var(--{tracker.colour})">
  {#each all as n (n)}
    {const s = $derived(share(n))}
    <button type="button" role="radio" aria-checked={value === n} aria-label={String(n)} class={{ usual: usual === n }} onclick={() => (set(value === n ? null : n), cue('press'))}>
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="18" />
        <path d="M13 {16 - Math.abs(s)}v3M27 {16 - Math.abs(s)}v3M11 {26 - s * 2.5}Q20 {26 + s * 7} 29 {26 - s * 2.5}" />
      </svg>
      <span class="num">{n}</span>
    </button>
  {/each}
</div>
{#if tracker.stops?.length}<Stops {tracker} {value} cells={all.length} bare />{/if}

<style>
  .faces {
    display: flex;
    justify-content: space-around;
  }
  button {
    flex: 1;
    max-width: 64px;
    text-align: center;
    font-size: 0.8rem;
    color: var(--dim);
    padding: 2px 0;
  }
  svg {
    width: min(48px, 100%);
    margin: 0 auto 2px;
  }
  circle {
    fill: var(--sunk);
  }
  path {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.6;
    stroke-linecap: round;
  }
  [aria-checked='true'] {
    color: var(--ink);
    font-weight: 700;
  }
  [aria-checked='true'] circle {
    fill: var(--c);
  }
  [aria-checked='true'] path {
    stroke: #14140f;
  }
  .usual span {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
</style>
