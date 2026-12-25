<script lang="ts">
  import type { InputProps } from './shared'
  let { tracker, value, set }: InputProps = $props()
</script>

<select aria-label={tracker.label} value={value ?? ''} onchange={(e) => set(e.currentTarget.value || null)}>
  <option value="">–</option>
  {#each tracker.picks ?? [] as p (p)}<option>{p}</option>{/each}
</select>
