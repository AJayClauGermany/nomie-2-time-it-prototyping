<script lang="ts">
  import { cue } from './feedback.svelte'
  import { steps, type InputProps } from './shared'
  let { tracker, value, usual, set }: InputProps = $props()
</script>

<div class="scale" role="radiogroup" aria-label={tracker.label} style:--c="var(--{tracker.colour})">
  {#each steps(tracker).slice(0, 21) as n (n)}
    <button type="button" role="radio" aria-checked={value === n} class={["num", { usual: usual === n }]} onclick={() => (set(value === n ? null : n), cue('press'))}>{n}</button>
  {/each}
</div>
{#if tracker.minLabel || tracker.maxLabel}<div class="row spread small dim"><span>{tracker.minLabel}</span><span>{tracker.maxLabel}</span></div>{/if}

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
