<script lang="ts">
  import { cue } from './feedback.svelte'
  import type { InputProps } from './shared'
  let { tracker, value, set }: InputProps = $props()
</script>

<div class="row wrap" role="radiogroup" aria-label={tracker.label}>
  {#each tracker.picks ?? [] as p (p)}
    <button type="button" class="chip" role="radio" aria-checked={value === p} onclick={() => (set(value === p ? null : p), cue('press'))}>{p}</button>
  {/each}
</div>
