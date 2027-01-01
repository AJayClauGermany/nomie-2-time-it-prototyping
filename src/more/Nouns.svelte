<script lang="ts">
  import { toTag } from '../core/text'
  import { ago } from '../core/time'
  import { clock } from '../state/clock.svelte'
  import { editNoun, faceOf, nouns } from '../state/nouns'
  import Icon from '../ui/Icon.svelte'
  import Sign from '../ui/Sign.svelte'
  import { ui } from '../ui/ui.svelte'
  let what = $state<'all' | 'person' | 'place' | 'thing'>('all')
  let fresh = $state('')
  const all = $derived(nouns())
  const list = $derived(all.filter((x) => what === 'all' || x.noun.what === what))
  function add(e: SubmitEvent) {
    e.preventDefault()
    const name = fresh.replace(/^@/, '').split('.').map(toTag).filter(Boolean).join('.')
    if (!name) return
    editNoun(name, { label: fresh.replace(/^@/, '').trim() })
    fresh = ''
    ui.show({ kind: 'noun', name })
  }
</script>

<p class="dim small">Write <code>@mom</code>, <code>@office</code> or <code>@disneyland</code> in any note. It can be as vague as you like: nobody needs to know which office.</p>
<form class="row" onsubmit={add}><input class="grow" bind:value={fresh} placeholder="Mom, office, the red bike" aria-label="New card" maxlength="60" /><button class="button" disabled={!toTag(fresh)}>Add</button></form>
{#if all.length}
  <div class="scroll" role="radiogroup" aria-label="Show">{#each [['all', 'All'], ['person', 'People'], ['place', 'Places'], ['thing', 'Things']] as const as [id, name] (id)}<button type="button" class="chip" role="radio" aria-checked={what === id} onclick={() => (what = id)}>{name}</button>{/each}</div>
  <section class="card">
    {#each list as x (x.noun.name)}
      <button type="button" class="line row" onclick={() => ui.show({ kind: 'noun', name: x.noun.name })}><Sign of={x.noun} emoji={faceOf(x.noun)} /><span class="grow"><b>{x.noun.label}</b>{#if x.noun.about}<br /><span class="small dim">{x.noun.about.split('\n')[0].slice(0, 60)}</span>{/if}</span><span class="small dim num">{x.times ? `${x.times}×, ${ago(x.last, clock.now())}` : ''}</span><Icon name="right" size={16} /></button>
    {:else}<p class="dim">None yet.</p>{/each}
  </section>
{/if}

<style>
  .line {
    width: 100%;
    min-height: 52px;
    gap: 12px;
  }
</style>
