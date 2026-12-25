<script lang="ts">
  import { mediaUrl } from '../platform/media'
  import { peers } from '../state/peers.svelte'
  import { store } from '../state/store.svelte'
  /** A picture or recording. If only another device has it, the preview still shows and says where it is. */
  let { id }: { id: string } = $props()
  const m = $derived(store.get('media', id))
  let url = $state<string | null | undefined>()
  $effect(() => {
    // Looks again when another device brought it, or when it was let go of.
    void m?.on
    const p = mediaUrl(id)
    void p.then((u) => (url = u))
    return () => void p.then((u) => u && URL.revokeObjectURL(u))
  })
  const elsewhere = $derived(url === null ? `On ${m?.on?.filter((d) => d !== store.me.id).map(peers.nameOf).join(', ') || 'another device'}` : '')
</script>

{#if m?.type.startsWith('image/')}
  <figure>
    {#if url || m.thumb}<img src={url ?? m.thumb} alt="Attached" />{/if}
    {#if elsewhere}<figcaption class="small dim">{elsewhere}</figcaption>{/if}
  </figure>
{:else if url}
  <!-- svelte-ignore a11y_media_has_caption -->
  <audio controls preload="metadata" src={url}></audio>
{:else if elsewhere}
  <span class="chip small">🎙️ {m?.seconds ? `${m.seconds} s · ` : ''}{elsewhere}</span>
{/if}

<style>
  figure {
    margin: 0;
  }
  img {
    display: block;
    max-width: 100%;
    max-height: 260px;
    border-radius: 12px;
  }
  audio {
    width: 100%;
    max-width: 340px;
    height: 44px;
    display: block;
  }
</style>
