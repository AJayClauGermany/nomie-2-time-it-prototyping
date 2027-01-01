<script lang="ts">
  import { addAll } from '../state/trackers'
  import { store } from '../state/store.svelte'
  /** Tabs that fill themselves. */
  const ALL = [['trackers', 'All trackers'], ['people', 'All people, places, things'], ['contexts', 'Everything that can go on']] as const
  const left = $derived(ALL.filter(([id]) => !store.boards.some((b) => b.all === id)))
</script>

{#if left.length}<div class="row wrap"><span class="small dim">A tab with</span>{#each left as [id, name] (id)}<button type="button" class="chip" onclick={() => addAll(id)}>{name}</button>{/each}</div>{/if}
