<script lang="ts">
  import MapView from '../charts/Map.svelte'
  import Month from '../charts/Month.svelte'
  import Over from '../charts/Over.svelte'
  import Good from '../charts/Good.svelte'
  import Hours from '../charts/Hours.svelte'
  import { notesOf, samplesOf, sourceOf, spansOf } from '../core/source'
  import { isFocus } from '../core/source'
  import { ago, dateOf } from '../core/time'
  import { clock } from '../state/clock.svelte'
  import { go, route } from '../state/route.svelte'
  import { sourceName, sources } from '../state/sources'
  import { store } from '../state/store.svelte'
  import Icon from '../ui/Icon.svelte'
  import NoteLine from '../ui/NoteLine.svelte'
  import Sign from '../ui/Sign.svelte'
  import { ui } from '../ui/ui.svelte'

  /** Everything there is about one thing: how much, when, where, and the notes it is in. */
  const all = $derived(sources())
  const of = $derived(route.parts[1] ?? all[0]?.of ?? 'sleep')
  const is = $derived(sourceName(of))
  const s = $derived(sourceOf(store.ix, of))
  const notes = $derived(notesOf(store.ix, of).toReversed())
  const spans = $derived(spansOf(store.ix, of))
  const list = $derived(samplesOf(store.ix, of))
  const first = $derived(list[0]?.at ?? spans[0]?.start)
  const last = $derived(Math.max(list.at(-1)?.at ?? 0, spans.at(-1)?.end ?? 0))
  const pins = $derived(notes.flatMap((n) => (n.place ? [{ id: n.id, place: n.place, name: undefined }] : [])))
  let near = $state<string[]>([])
  let most = $state(10)
  const settings = () => ui.show(of[0] === '@' ? { kind: 'noun', name: of.slice(1) } : of[0] === '+' ? { kind: 'context', name: of.slice(1) } : { kind: 'tracker', tag: of })
  const groups = $derived([...Map.groupBy(all, (x) => x.group)])
</script>

<header class="row">
  <h1 class="grow cut"><Sign of={is} size="1.2em" /> {is.label}</h1>
  {#if of[0] !== '='}<button type="button" class="chip" aria-label="{is.label}, details" onclick={settings}><Icon name="gear" size={18} /></button>{/if}
</header>
<select aria-label="Look back on" value={of} onchange={(e) => go(`look/${encodeURIComponent(e.currentTarget.value)}`)}>
  {#if !all.some((x) => x.of === of)}<option value={of}>{is.emoji} {is.label}</option>{/if}
  {#each groups as [g, items] (g)}<optgroup label={g}>{#each items as x (x.of)}<option value={x.of}>{x.text}</option>{/each}</optgroup>{/each}
</select>

{#if !s.days.size}<p class="dim">Nothing to see yet.</p>
{:else}
  {#key of}
    {#if list.length || spans.length}<p class="small dim num">{list.length || spans.length}× since {dateOf(first)}, last {ago(last, clock.now())}</p>{/if}
    <section class="card stack"><Over {of} name={is.label} onday={(d) => go(`days/${d}`)} /></section>
    {#if of === '=good'}<Good />{/if}
    <section class="card stack"><Month {of} name={is.label} /></section>
    {#if s.time}<section class="card stack"><h2>When in the week</h2><Hours tag={of} /></section>{/if}
    {#if pins.length}
      <section class="card stack">
        <h2>Where</h2>
        <MapView {pins} label="Where {is.label} was" onpick={(ids) => (near = ids)} />
        {#each notes.filter((n) => near.includes(n.id)).slice(0, 20) as n (n.id)}<div><a class="small dim" href="#/days/{store.ix.dayOf(n.at, n.off)}">{dateOf(n.at)}</a><NoteLine note={n} /></div>{/each}
      </section>
    {/if}
    {#if notes.length && !isFocus(of)}
      <section class="stack">
        <h2>In your notes</h2>
        {#each notes.slice(0, most) as n (n.id)}<div><a class="small dim" href="#/days/{store.ix.dayOf(n.at, n.off)}">{dateOf(n.at)}</a><NoteLine note={n} /></div>{/each}
        {#if notes.length > most}<button type="button" class="button" onclick={() => (most += 30)}>Show more of {notes.length}</button>{/if}
      </section>
    {/if}
  {/key}
{/if}
