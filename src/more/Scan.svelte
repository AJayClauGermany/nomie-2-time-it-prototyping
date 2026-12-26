<script lang="ts">
  import { onMount } from 'svelte'
  import { readPhoto, scan } from '../platform/camera'
  import { why } from '../platform/permissions.svelte'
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
  async function photo(file: File | undefined) {
    if (!file) return
    error = ''
    const text = await readPhoto(file).catch(() => undefined)
    if (!text || !use(text)) error = text ? 'This is not the code that is needed here.' : 'There is no code to be seen in it. Closer, and without glare?'
  }
  async function start() {
    error = ''
    on = true
    try {
      stop = await scan(video!, use)
    } catch (e) {
      on = false
      error = `${why(e, 'camera')} A photo of the code works too, or paste it.`
    }
  }
</script>

<!-- svelte-ignore a11y_media_has_caption -->
<video bind:this={video} playsinline muted hidden={!on}></video>
{#if !on}
  <div class="row wrap"><button type="button" class="button main grow" onclick={start}>Open the camera</button>
    <!-- The phone's own camera app takes it, so it works even where a page may not use the camera. -->
    <label class="button">Take a photo of it<input class="sr" type="file" accept="image/*" capture="environment" onchange={(e) => (void photo(e.currentTarget.files?.[0]), (e.currentTarget.value = ''))} /></label></div>
{/if}
<label class="small dim">Or paste the code<input autocomplete="off" autocapitalize="off" spellcheck="false" oninput={(e) => { const t = e.currentTarget.value.trim(); error = !t || use(t) ? '' : 'This is not the code that is needed here.' }} /></label>
{#if error}<p class="warn small" role="alert">{error}</p><a class="small" href="#/more/permissions">Permissions</a>{/if}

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
