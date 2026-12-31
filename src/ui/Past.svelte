<script lang="ts">
  import { dateOf } from '../core/time'
  /** Whether a change also counts for what was logged before it, and the earlier ones that were kept. */
  let { ask, answer, kept }: { ask?: string; answer: (old: boolean) => void; kept: { until: number; text: string; drop: () => void }[] } = $props()
</script>

{#if ask}
  <div class="ask" role="group" aria-label="Change what was logged?" {@attach (el) => el.scrollIntoView({ block: 'nearest' })}>
    <p>{ask} Change that too?</p>
    <div class="row wrap"><button type="button" class="button small main" onclick={() => answer(false)}>No, only from now on</button><button type="button" class="button small quiet" onclick={() => answer(true)}>Yes, that too</button></div>
  </div>
{/if}
{#each kept.toSorted((a, b) => b.until - a.until) as k (`${k.until} ${k.text}`)}
  <div class="was small"><span class="dim">Until {dateOf(k.until)}: {k.text}</span>
    <button type="button" class="chip" onclick={k.drop}>Use the newer one for that too</button></div>
{/each}

<style>
  .ask,
  .was {
    display: grid;
    gap: 8px;
    justify-items: start;
  }
  .ask {
    scroll-margin: 16px;
    padding: 12px;
    border-radius: 12px;
    background: var(--sunk);
  }
</style>
