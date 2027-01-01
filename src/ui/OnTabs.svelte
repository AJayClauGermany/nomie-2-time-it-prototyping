<script lang="ts">
  import { store } from '../state/store.svelte'
  import { place } from '../state/trackers'
  /** Someone, somewhere or something that goes on can have a tile on Now, to note it with one tap. */
  let { tag }: { tag: string } = $props()
  const boards = $derived(store.boards.filter((b) => !b.all))
</script>

<div class="row wrap" role="group" aria-label="On Now"><span class="small dim">One tap away on</span>
  {#each boards as b (b.id)}{const on = $derived(b.tiles.some((t) => t.tag === tag))}<button type="button" class="chip" aria-pressed={on} onclick={() => place(tag, on ? 0 : 1, b.id)}>{b.name}</button>{/each}
</div>
