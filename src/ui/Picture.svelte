<script lang="ts">
  import { face } from '../platform/media'
  import { say } from '../state/toast.svelte'
  import Icon from './Icon.svelte'
  import Sign from './Sign.svelte'
  /** An emoji, or a picture of one's own in its place. */
  let { emoji, usual = emoji, picture, set }: { emoji: string; /** What stands there without an emoji. */ usual?: string; picture?: string; set: (f: { emoji?: string; picture?: string }) => void } = $props()
  async function take(files: FileList | null) {
    if (!files?.[0]) return
    try {
      set({ picture: await face(files[0]) })
    } catch {
      say('This picture could not be read')
    }
  }
</script>

<div class="row">
  {#if picture}
    <span class="now"><Sign of={{ picture }} size="44px" /></span>
    <button type="button" class="chip" aria-label="Without a picture" onclick={() => set({ picture: undefined })}><Icon name="x" size={16} /></button>
  {:else}
    <input class="emoji" aria-label="Emoji" value={emoji} placeholder={usual} maxlength="8" onchange={(e) => set({ emoji: e.currentTarget.value.trim() || undefined })} />
    <label class="chip"><Icon name="camera" size={18} /><span class="sr">A picture instead of the emoji</span><input class="sr" type="file" accept="image/*" onchange={(e) => (void take(e.currentTarget.files), (e.currentTarget.value = ''))} /></label>
  {/if}
</div>

<style>
  .emoji {
    width: 58px !important;
    text-align: center;
    padding: 0 !important;
  }
  .row {
    gap: 4px;
  }
  .chip {
    padding: 0 10px;
    min-height: 44px;
  }
</style>
