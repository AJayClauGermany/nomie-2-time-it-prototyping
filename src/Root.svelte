<script lang="ts">
  import App from './App.svelte'
  import { lock } from './state/lock.svelte'
  import Locked from './screens/Locked.svelte'
  // Until it was opened once, nothing of the app is there at all. Later it stays behind the door, so that what runs goes
  // on, alerts come, and nothing that was half written is lost.
  let opened = $state(!lock.locked)
  $effect(() => {
    if (!lock.locked) opened = true
  })
</script>

{#if opened}<div hidden={lock.locked} class="all"><App /></div>{/if}
{#if lock.locked}<Locked />{/if}

<style>
  .all:not([hidden]) {
    display: contents;
  }
</style>
