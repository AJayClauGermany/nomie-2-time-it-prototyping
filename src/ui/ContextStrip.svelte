<script lang="ts">
  import { covers, isOn, withOn } from '../core/contexts'
  import { nounText } from '../state/nouns'
  import { signOf, contextOf, where } from '../state/contexts'
  import { store } from '../state/store.svelte'
  import Icon from './Icon.svelte'
  import { ui } from './ui.svelte'
  /** What a day is in. Today, only what still goes on, and a way to say that something begins. The latest first. */
  let { day }: { day?: string } = $props()
  const list = $derived(store.ix.episodes.filter((e) => (day ? !e.brief && covers(e, day) : isOn(e, store.ix.now))).toReversed())
</script>

{#if list.length || !day}
  <div class="scroll" role="group" aria-label="What is going on">
    {#if !day}<button type="button" class={['chip', { bare: list.length }]} aria-label="Something is going on" onclick={() => ui.show({ kind: 'context' })}><Icon name="plus" size={16} />{#if !list.length} Travelling, ill, on holiday?{/if}</button>{/if}
    {#each list as e (e.name + e.from)}
      <button type="button" class="chip" onclick={() => ui.show({ kind: 'context', name: e.name })}><span aria-hidden="true">{signOf(contextOf(e.name))}</span> <b>{contextOf(e.name).label}</b> <span class="dim num">{where(e, day)}</span>{#each withOn(e, day ?? store.today) as n (n)}{' '}<span>{nounText(n)}</span>{/each}</button>
    {/each}
  </div>
{/if}

<style>
  .bare {
    padding: 0 10px;
  }
</style>
