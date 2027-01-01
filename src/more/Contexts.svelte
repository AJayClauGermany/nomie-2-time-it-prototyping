<script lang="ts">
  import { toTag } from '../core/text'
  import { contextOf, contexts, daysText, editContext, goingOf, note, signOf, where } from '../state/contexts'
  import { store } from '../state/store.svelte'
  import Icon from '../ui/Icon.svelte'
  import Sign from '../ui/Sign.svelte'
  import { ui } from '../ui/ui.svelte'
  const list = $derived(contexts().map(({ name }) => ({ c: contextOf(name), on: goingOf(name), days: store.ix.during(name).size })))
  let fresh = $state('')
  const name = $derived(fresh.replace(/^\+/, '').split('.').map(toTag).filter(Boolean).join('.'))
  function begin(name: string) {
    note(name, 'start')
    ui.show({ kind: 'context', name })
  }
  function add(e: SubmitEvent) {
    e.preventDefault()
    if (!name) return
    if (!store.get('context', name)) editContext(name, { label: fresh.replace(/^\+/, '').trim() })
    begin(name)
    fresh = ''
  }
</script>

<div class="stack">
  <p class="dim small">Say it once, and every day counts as one of those until it is over. Later you can see what was different.</p>
  <ul>
    {#each list as { c, on, days } (c.name)}
      <li class="row">
        <button type="button" class="row grow line" onclick={() => ui.show({ kind: 'context', name: c.name })}><Sign of={c} emoji={signOf(c)} /><span class="grow"><b>{c.label}</b><br /><span class="small dim num">{on ? where(on) : days ? `${daysText(days)} so far` : 'Not yet'}</span></span></button>
        {#if on}<button type="button" class="button small" onclick={() => note(on.name, 'end')}>It is over</button>
        {:else}<button type="button" class="button small" aria-label="{c.label} starts now" onclick={() => begin(c.name)}>Starts now</button>{/if}
      </li>
    {/each}
  </ul>
  <form class="row" onsubmit={add}><input class="grow" bind:value={fresh} placeholder="Exams, moving house, a new job" aria-label="Something else" maxlength="60" /><button class="button" disabled={!name}><Icon name="plus" size={18} /> Starts now</button></form>
</div>

<style>
  .line {
    min-height: 52px;
    gap: 12px;
  }
  li {
    border-bottom: 1px solid var(--line);
  }
</style>
