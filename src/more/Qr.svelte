<script lang="ts">
  import { qrPath } from '../core/qr'
  import { say } from '../state/toast.svelte'
  let { code, label }: { code: string; label: string } = $props()
  const url = $derived(`${location.origin}${location.pathname}#/pair/${code}`)
  const q = $derived(qrPath(url))
  async function copy() {
    await navigator.clipboard.writeText(url)
    say('Copied. Whoever has it can connect, so only send it to yourself.')
  }
</script>

<!-- Always dark on white: many readers do not understand the opposite. -->
<svg viewBox="0 0 {q.size} {q.size}" role="img" aria-label={label} shape-rendering="crispEdges"><rect width={q.size} height={q.size} fill="#fff" /><path d={q.d} fill="#000" /></svg>
<button type="button" class="button small" onclick={copy}>Copy instead</button>

<style>
  svg {
    width: min(100%, 320px);
    margin: 0 auto;
    border-radius: 12px;
  }
  button {
    justify-self: center;
  }
</style>
