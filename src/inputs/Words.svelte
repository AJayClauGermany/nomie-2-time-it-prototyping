<script lang="ts">
  import type { InputProps } from './shared'
  let { tracker, value, set }: InputProps = $props()
</script>

<textarea rows="2" aria-label={tracker.label} placeholder="A few words, or use your keyboard’s microphone" value={value ?? ''} oninput={(e) => set(e.currentTarget.value.trim() ? e.currentTarget.value : null)}></textarea>
