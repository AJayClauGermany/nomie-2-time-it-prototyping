<script lang="ts">
  import { onMount } from 'svelte'
  import { scan } from '../platform/camera'
  import { readCode, type Code } from '../state/peers.svelte'
  /** Camera and a field to paste into. The field is always there: not every device has a camera, or wants to use it. */
  let { kinds, found, open = false }: { kinds: Code['kind'][]; found: (c: Code) => void; open?: boolean } = $props()
  let video = $state<HTMLVideoElement>()
  let on = $state(false)
  let error = $state('')
  let stop: (() => void) | undefined
  onMount(() => {
    if (open) void start()
    return () => stop?.()
  })
  function use(text: string) {
    const c = readCode(text)
    if (!c || !kinds.includes(c.kind)) return false
    stop?.()
    on = false
    found(c)
    return true
  }
  async function start() {
    error = ''
    on = true
    try {
      stop = await scan(video!, use)
    } catch (e) {
      on = false
      error = e instanceof DOMException && e.name === 'NotAllowedError' ? 'The camera is not allowed. Paste the code instead, or change it in the site settings.' : 'No camera found. Paste the code instead.'
    }
  }
</script>

<!-- svelte-ignore a11y_media_has_caption -->
<video bind:this={video} playsinline muted hidden={!on}></video>
{#if !on}<button type="button" class="button main" onclick={start}>Open the camera</button>{/if}
<label class="small dim">Or paste the code<input autocomplete="off" autocapitalize="off" spellcheck="false" oninput={(e) => { const t = e.currentTarget.value.trim(); error = !t || use(t) ? '' : 'This is not the code that is needed here.' }} /></label>
{#if error}<p class="warn small">{error}</p>{/if}

<style>
  video {
    width: 100%;
    max-height: 46dvh;
    object-fit: cover;
    border-radius: 14px;
    background: #000;
  }
  .warn {
    color: var(--warn);
  }
</style>
