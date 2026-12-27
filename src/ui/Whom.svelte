<script lang="ts">
  import { isWhere, type Episode } from '../core/contexts'
  import { dayName } from '../charts/charts'
  import { addNoun, dropNoun, usedIn } from '../state/contexts'
  import { FACES, surely } from '../core/nouns'
  import { toTag } from '../core/text'
  import { knownNoun, nounOf, nouns, nounText } from '../state/nouns'
  import Icon from './Icon.svelte'
  import { ui } from './ui.svelte'

  /** Where something was, or with whom. */
  let { e }: { e: Episode } = $props()
  let fresh = $state('')
  const have = $derived(e.with ?? [])
  const before = $derived(usedIn(e.name).filter((n) => !have.some((x) => x.name === n)).slice(0, 5))
  const placed = $derived(have.some((x) => nounOf(x.name).what === 'place'))
  const asks = $derived(isWhere(e.name) ? (placed ? 'With whom, or where to next?' : 'Where?') : 'With whom, or where?')
  const id = $props.id()
  /** Nobody can tell whether Paris is a city or a friend, so the likelier one is only the first of two buttons. */
  const known = $derived(knownNoun(fresh.trim()))
  const likely = $derived(surely(toTag(fresh)) ?? (isWhere(e.name) && !placed ? 'place' : 'person'))
  const WHAT = { place: 'A place', person: 'Someone' }
  function add(what?: 'place' | 'person') {
    if (toTag(fresh)) addNoun(e, fresh, what)
    fresh = ''
  }
</script>

<div class="stack whom" role="group" aria-label="Where and with whom">
  {#if have.length}
    <div class="row wrap">
      {#each have as x (x.name + x.first)}
        <span class="one"><button type="button" class="chip" onclick={() => ui.show({ kind: 'noun', name: x.name })}><b>{nounText(x.name)}</b>{#if x.first > e.first || x.last}{' '}<span class="dim small num">{x.last === x.first ? dayName(x.first) : [x.first > e.first ? `from ${dayName(x.first)}` : '', x.last ? `until ${dayName(x.last)}` : ''].filter(Boolean).join(' ')}</span>{/if}</button><button type="button" class="chip out" aria-label="Take out {nounOf(x.name).label}" onclick={() => dropNoun(e, x.name)}><Icon name="x" size={14} /></button></span>
      {/each}
    </div>
  {/if}
  <form class="row wrap" onsubmit={(ev) => (ev.preventDefault(), add(known ? undefined : likely === 'place' ? 'place' : 'person'))}><input class="grow" bind:value={fresh} aria-label={asks} placeholder={asks} maxlength="60" list={id} />
    {#if !toTag(fresh) || known}<button class="button small" disabled={!known}>Add</button>
    {:else}
      {const two = $derived<('place' | 'person')[]>(likely === 'place' ? ['place', 'person'] : ['person', 'place'])}
      <button class="button small">{FACES[two[0]]} {WHAT[two[0]]}</button><button type="button" class="button small quiet" onclick={() => add(two[1])}>{FACES[two[1]]} {WHAT[two[1]]}</button>
    {/if}
  </form>
  <datalist {id}>{#each nouns().slice(0, 60) as x (x.noun.name)}<option value={x.noun.label}></option>{/each}</datalist>
  {#if before.length}<div class="row wrap">{#each before as n (n)}<button type="button" class="chip" onclick={() => addNoun(e, nounOf(n).label)}><Icon name="plus" size={14} /> {nounText(n)}</button>{/each}</div>{/if}
</div>

<style>
  .whom {
    gap: 8px;
  }
  .one {
    display: flex;
    min-width: 0;
  }
  .one .chip:first-child {
    border-radius: 18px 0 0 18px;
    padding-right: 6px;
  }
  .out {
    border-radius: 0 18px 18px 0;
    padding: 0 10px 0 6px;
  }
</style>
