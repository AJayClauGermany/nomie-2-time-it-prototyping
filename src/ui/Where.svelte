<script lang="ts">
  import Map from '../charts/Map.svelte'
  import { readPlace } from '../core/geo'
  import type { Place } from '../core/types'
  import { here, metres } from '../platform/place'
  import { length } from '../state/measures'
  import { faceOf } from '../state/nouns'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import Icon from './Icon.svelte'

  /** Where something was: here, somewhere with a name, or anywhere on a map. */
  let { value, set }: { value: Place | undefined; set: (place: Place | undefined) => void } = $props()
  const known = $derived(store.nouns.filter((n) => n.place))
  /** What is close by comes first, since most things are noted soon after. */
  let at = $state<Place | null>(null)
  const sorted = $derived(at ? known.toSorted((a, b) => metres(at!, a.place!) - metres(at!, b.place!)) : known)
  let map = $state(false)
  let looking = $state(false)
  const cut = (n: number) => Math.round(n * 1000) / 1000
  const is = (p: Place) => !!value && Math.abs(value.lat - p.lat) < 1e-4 && Math.abs(value.lng - p.lng) < 1e-4
  async function take() {
    looking = true
    at = await here()
    looking = false
    if (at) set(at)
    else say('Could not find out where this is. See More → Permissions')
  }
</script>

<div class="stack tight">
  {#if value}<p class="row spread small"><span>📍 {value.name ?? `${value.lat}, ${value.lng}`}</span><button type="button" class="button small quiet" onclick={() => set(undefined)}>Remove place</button></p>{/if}
  <div class="row wrap" role="group" aria-label="Where">
    <button type="button" class="chip" disabled={looking} onclick={take}><Icon name="pin" size={16} /> {looking ? 'Looking…' : 'Here'}</button>
    {#each sorted.slice(0, 8) as n (n.name)}<button type="button" class="chip" aria-pressed={is(n.place!)} onclick={() => set({ ...n.place!, name: n.label })}>{faceOf(n)} {n.label}{#if at}<span class="small dim num">{length(metres(at, n.place!), store.settings.units)}</span>{/if}</button>{/each}
    <button type="button" class="chip" aria-expanded={map} onclick={() => (map = !map)}>On a map</button>
  </div>
  {#if map}
    <Map label="Choose a place" height={240} pins={known.map((n) => ({ id: n.name, place: n.place!, name: n.label, only: true }))} onchoose={(p) => (set({ lat: cut(p.lat), lng: cut(p.lng) }), (map = false))} />
    <label class="small dim">Or as numbers<input placeholder="48.137, 11.575" inputmode="text" onchange={(e) => { const p = readPlace(e.currentTarget.value); if (p) (set({ lat: cut(p.lat), lng: cut(p.lng) }), (map = false)) }} /></label>
  {/if}
</div>

<style>
  .tight {
    gap: 8px;
  }
</style>
