<script lang="ts">
  import { cue } from './feedback.svelte'
  import { steps, type InputProps } from './shared'
  import Stops from './Stops.svelte'
  let { tracker, value, usual, set }: InputProps = $props()
  const all = $derived(steps(tracker).slice(0, 21))
</script>

<div class="scale" role="radiogroup" aria-label={tracker.label} style:--c="var(--{tracker.colour})">
  {#each all as n (n)}
    <button type="button" role="radio" aria-checked={value === n} class={["num", { usual: usual === n }]} onclick={() => (set(value === n ? null : n), cue('press'))}>{n}</button>
  {/each}
</div>
<Stops {tracker} {value} cells={all.length} bare />

<style>
  .scale {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(30px, 1fr));
    gap: 3px;
  }
  button {
    min-height: 44px;
    text-align: center;
    background: var(--sunk);
    border-radius: 7px;
  }
  .usual {
    box-shadow: inset 0 -3px var(--dim);
  }
  [aria-checked='true'] {
    background: var(--ink);
    color: var(--page);
    font-weight: 700;
  }
</style>
