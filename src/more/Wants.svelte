<script lang="ts">
  import { agents } from '../state/agents.svelte'
  /** An assistant would like to change something. Shown over any screen, since it may come from outside the app. */
</script>

{#if agents.asking}
  <div class="card stack wants" role="alertdialog" aria-label="An assistant wants to change something">
    <p class="small dim">An assistant would like to</p>
    <p><b>{agents.asking.what}</b></p>
    <div class="row"><button type="button" class="button main grow" onclick={() => agents.asking?.answer(true)}>Allow once</button><button type="button" class="button" onclick={() => agents.asking?.answer(false)}>No</button></div>
  </div>
{/if}

<style>
  .wants {
    position: fixed;
    z-index: 20;
    inset: auto 12px calc(84px + var(--safe-b));
    max-width: 440px;
    margin: 0 auto;
    border: 2px solid var(--accent);
    box-shadow: 0 10px 40px rgb(0 0 0 / 0.3);
    overflow-wrap: anywhere;
  }
</style>
