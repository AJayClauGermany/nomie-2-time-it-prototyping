<script lang="ts">
  import { ago } from '../core/time'
  import { log, madeBy, takeBack } from '../state/plugins.svelte'
  import { clock } from '../state/clock.svelte'
  let { who }: { who: string } = $props()
  const mine = $derived(log.entries.filter((e) => e.who.startsWith(who)))
  const names = $derived([...new Set(mine.map((e) => e.who))])
</script>

{#if mine.length}
  <section class="card stack">
    <h2>What was asked for</h2>
    {#each names as n (n)}
      {const made = $derived(madeBy(n))}
      {const count = $derived(made.notes.length + made.spans.length)}
      {#if count}<div class="row spread"><span class="small">{n.replace(/^\w+:/, '')} wrote {count} {count === 1 ? 'entry' : 'entries'}</span><button type="button" class="button small" onclick={() => takeBack(n)}>Take it all back</button></div>{/if}
    {/each}
    <ul class="small">
      {#each mine.slice(0, 30) as e, i (i)}<li><span class="dim num">{ago(e.at, clock.minute)}</span> {e.who.replace(/^\w+:/, '')}: <code>{e.what}</code> {#if e.denied}<b class="warn">{e.denied}</b>{:else}<span class="dim num">got {e.got} characters</span>{/if}</li>{/each}
    </ul>
    <button type="button" class="button small quiet" onclick={() => log.clear()}>Clear this list</button>
  </section>
{/if}

<style>
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 6px;
    max-height: 340px;
    overflow: auto;
    overflow-wrap: anywhere;
  }
  .warn {
    color: var(--warn);
  }
</style>
