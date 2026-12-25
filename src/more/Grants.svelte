<script lang="ts">
  import { store } from '../state/store.svelte'
  /** Which trackers someone else may see or change. Shows what was asked for first; everything can be switched off. */
  let { tags = $bindable(), only, label }: { tags: string[]; only?: string[]; label: string } = $props()
  const list = $derived(only ?? store.trackers.map((t) => t.tag))
  const toggle = (t: string) => (tags = tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])
</script>

<div>
  <p class="small dim">{label}</p>
  <div class="row wrap">
    {#each list as t (t)}{const tr = $derived(store.tracker(t))}<button type="button" class="chip" aria-pressed={tags.includes(t)} onclick={() => toggle(t)}>{tr.emoji} {tr.label}</button>{:else}<span class="small">Nothing</span>{/each}
  </div>
</div>
