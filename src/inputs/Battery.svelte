<script lang="ts">
  import Level from './Level.svelte'
  import type { InputProps } from './shared'
  let props: InputProps = $props()
</script>

<Level {...props} look="battery" />
