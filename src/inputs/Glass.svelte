<script lang="ts">
  import { cue } from './feedback.svelte'
  import { bounds, type InputProps } from './shared'
  let { tracker, value, usual, set }: InputProps = $props()
  const b = $derived(bounds(tracker))
  const n = $derived(typeof value === 'number' ? value : 0)
  const shown = $derived(Math.min(b.max, Math.max(6, n + 1, usual ?? 0), 12))
</script>

<div class="glasses" role="group" aria-label={tracker.label} style:--c="var(--{tracker.colour})">
  {#each { length: shown } as _, i}
    <button type="button" aria-label={String(i + 1)} aria-pressed={i < n} onclick={() => (set(i + 1 === n ? i : i + 1), cue(i < n ? 'down' : 'up'))}>
      <svg viewBox="0 0 24 30" aria-hidden="true">
        <path d="M3 2h18l-2.4 26H5.4z" class="out" />
        {#if i < n}<path d="M4.3 9h15.4L18.2 26.500H5.800z" class="in" />{/if}
        {#if usual !== undefined && i + 1 === Math.round(usual)}<circle cx="12" cy="29" r="1" />{/if}
      </svg>
    </button>
  {/each}
</div>

<style>
  .glasses {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
  }
  button {
    width: 40px;
    height: 46px;
    display: grid;
    place-items: center;
  }
  svg {
    width: 28px;
  }
  .out {
    fill: none;
    stroke: var(--dim);
    stroke-width: 1.8;
    stroke-linejoin: round;
  }
  .in {
    fill: var(--c);
  }
  circle {
    fill: var(--ink);
  }
</style>
