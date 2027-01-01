<script lang="ts">
  import MapView from '../charts/Map.svelte'
  import { addDays, dateOf } from '../core/time'
  import { faceOf } from '../state/nouns'
  import { sources } from '../state/sources'
  import { notesOf } from '../core/source'
  import { store } from '../state/store.svelte'
  import Icon from '../ui/Icon.svelte'
  import NoteLine from '../ui/NoteLine.svelte'
  /** Where things were noted. */
  let of = $state('')
  let days = $state(0)
  let near = $state<string[]>([])
  const placed = $derived((of ? notesOf(store.ix, of) : store.ix.notes).filter((n) => n.place && (!days || store.ix.dayOf(n.at, n.off) > addDays(store.today, -days))))
  const pins = $derived([...placed.map((n) => ({ id: n.id, place: n.place! })), ...store.nouns.filter((n) => n.place).map((n) => ({ id: `@${n.name}`, place: n.place!, name: `${faceOf(n)} ${n.label}`, only: true }))])
  const shown = $derived(placed.filter((n) => near.includes(n.id)).toReversed())
  const any = $derived(store.ix.notes.some((n) => n.place))
</script>

<header class="row"><a class="chip" href="#/days" aria-label="Back"><Icon name="left" size={18} /></a><h1>Where</h1></header>
{#if any}
  <div class="row">
    <select class="grow" aria-label="What" bind:value={of}><option value="">Everything</option>{#each sources().filter((s) => s.of[0] !== '=') as s (s.of)}<option value={s.of}>{s.text}</option>{/each}</select>
    <select aria-label="When" bind:value={days}><option value={0}>Always</option><option value={7}>7 days</option><option value={30}>30 days</option><option value={365}>A year</option></select>
  </div>
  <MapView {pins} height={380} label="Where things were noted" onpick={(ids) => (near = ids)} />
  <p class="small dim num" role="status">{near.length ? `${shown.length} here` : `${placed.length} ${placed.length === 1 ? 'note' : 'notes'} with a place. Tap a dot to see what was there`}</p>
  {#each shown.slice(0, 40) as n (n.id)}<div><a class="small dim" href="#/days/{store.ix.dayOf(n.at, n.off)}">{dateOf(n.at)}{n.place?.name ? `, ${n.place.name}` : ''}</a><NoteLine note={n} /></div>{/each}
{:else}<p class="dim">No note has a place yet. Switch on <a href="#/more/settings">Remember where</a>, or add one to a note by hand.</p>{/if}

<style>
  select + select {
    width: auto;
  }
</style>
