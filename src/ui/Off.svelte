<script lang="ts">
  import { store } from '../state/store.svelte'
  /** Where a link leads to something that is turned off. */
  let { what, name }: { what: 'goals' | 'dashboards' | 'streaks'; name: string } = $props()
</script>

<section class="card stack"><p>{name} are off. Turn them on, and they show what is there already.</p><button type="button" class="button main" onclick={() => store.set(what, true)}>Turn on</button></section>
