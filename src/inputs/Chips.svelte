<script lang="ts">
  import { cue } from './feedback.svelte'
  import type { InputProps } from './shared'
  let { tracker, value, set }: InputProps = $props()
  const on = $derived(Array.isArray(value) ? value : value === null ? [] : [value])
  function tap(p: string) {
    if (!tracker.many) set(on.includes(p) ? null : p)
    else {
      const next = (tracker.picks ?? []).filter((x) => (x === p) !== on.includes(x))
      set(next.length ? next : null)
    }
    cue('press')
  }
</script>

<div class="row wrap" role={tracker.many ? 'group' : 'radiogroup'} aria-label={tracker.label}>
  {#each tracker.picks ?? [] as p (p)}
    <button type="button" class="chip" role={tracker.many ? 'checkbox' : 'radio'} aria-checked={on.includes(p)} onclick={() => tap(p)}>{p}</button>
  {/each}
</div>
