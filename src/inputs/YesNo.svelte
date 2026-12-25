<script lang="ts">
  import { cue } from './feedback.svelte'
  import type { InputProps } from './shared'
  let { tracker, value, set }: InputProps = $props()
</script>

<div class="row" role="radiogroup" aria-label={tracker.label}>
  {#each [['Yes', 1], ['No', 0]] as const as [name, n] (n)}
    <button type="button" class="button grow" role="radio" aria-checked={value === n} onclick={() => (set(value === n ? null : n), cue('press'))}>{name}</button>
  {/each}
</div>

<style>
  [aria-checked='true'] {
    background: var(--ink);
    color: var(--page);
  }
</style>
