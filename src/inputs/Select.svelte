<script lang="ts">
  import { grouped, pickText } from './picks'
  import type { InputProps } from './shared'
  let { tracker, value, set }: InputProps = $props()
</script>

<select aria-label={tracker.label} value={value ?? ''} onchange={(e) => set(e.currentTarget.value || null)}>
  <option value="">–</option>
  {#each grouped(tracker.picks ?? []) as g (g.name)}{#if g.name}<optgroup label={g.name}>{#each g.picks as p (p)}<option value={p}>{pickText(p)}</option>{/each}</optgroup>{:else}{#each g.picks as p (p)}<option value={p}>{pickText(p)}</option>{/each}{/if}{/each}
</select>
