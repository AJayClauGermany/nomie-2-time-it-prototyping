<script lang="ts">
  import Map from '../charts/Map.svelte'
  import Among from '../charts/Among.svelte'
  import { isWhere } from '../core/contexts'
  import { ago, dateOf } from '../core/time'
  import { below, isUnder } from '../core/tree'
  import type { Noun } from '../core/types'
  import { here } from '../platform/place'
  import { clock } from '../state/clock.svelte'
  import { rangeText, titleOf } from '../state/contexts'
  import { editNoun, faceOf, nounOf } from '../state/nouns'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import Icon from './Icon.svelte'
  import Md from './Md.svelte'
  import OnTabs from './OnTabs.svelte'
  import Picture from './Picture.svelte'
  import NoteLine from './NoteLine.svelte'
  import { ui } from './ui.svelte'

  /** The card behind an @: someone, somewhere, something. Nothing on it is needed. */
  let { name }: { name: string } = $props()
  const n = $derived(nounOf(name))
  const has = $derived(!!store.get('noun', name))
  const list = $derived((store.ix.people.get(name) ?? []).map((s) => s.note!))
  const latest = $derived([...new Set(list)].toReversed().slice(0, 12))
  /** What went on there, or with them. */
  const during = $derived(store.ix.episodes.flatMap((e) => (e.with ?? []).filter((x) => x.name === name || isUnder(x.name, name)).map((x) => ({ e, first: x.first, last: x.last ?? e.last }))).toReversed().slice(0, 12))
  const inside = $derived(below(name, [...store.ix.people.keys(), ...store.all('noun').map((x) => x.name)]))
  const WHAT: [Noun['what'], string][] = [['person', 'Someone'], ['place', 'Somewhere'], ['thing', 'Something']]
  let writing = $state(false)
  let looking = $state(false)
  let map = $state(false)
  async function pin() {
    looking = true
    const place = await here()
    looking = false
    if (place) editNoun(name, { place })
    else say('Could not find out where this is. See More → Permissions')
  }
  const dayName = (ms: number) => dateOf(ms)
</script>

<div class="stack">
  <div class="row">
    <Picture emoji={n.emoji ?? ''} usual={faceOf(n)} picture={n.picture} set={(f) => editNoun(name, f)} />
    <input class="grow" aria-label="Name" value={n.label} maxlength="60" onchange={(e) => e.currentTarget.value.trim() && editNoun(name, { label: e.currentTarget.value.trim() })} />
  </div>
  <div class="row wrap" role="radiogroup" aria-label="What it is">
    {#each WHAT as [id, word] (id)}<button type="button" class="chip" role="radio" aria-checked={n.what === id} onclick={() => editNoun(name, { what: id })}>{word}</button>{/each}
  </div>
  <section class="stack tight">
    {#if n.about && !writing}
      <div class="about"><Md text={n.about} /></div>
      <button type="button" class="button small quiet start" onclick={() => (writing = true)}><Icon name="pen" size={16} /> Change</button>
    {:else}
      <label class="small dim">Worth knowing<textarea rows="2" value={n.about ?? ''} placeholder={n.what === 'place' ? 'Opening hours, the good table, the Wi-Fi' : n.what === 'person' ? 'Birthday, allergies, what you talked about' : 'Whatever helps'} onchange={(e) => (editNoun(name, { about: e.currentTarget.value.trim() || undefined }), (writing = false))}></textarea></label>
    {/if}
  </section>
  {#if n.what === 'place'}
    {#if n.place}<p class="row spread small"><span>📍 {n.place.lat}, {n.place.lng}</span><button type="button" class="button small quiet" onclick={() => editNoun(name, { place: undefined })}>Forget where</button></p>
    {:else}<div class="row spread small"><span class="dim grow">Works without saying where it is</span><button type="button" class="button small" disabled={looking} onclick={pin}><Icon name="pin" size={16} /> {looking ? 'Looking…' : 'It is here'}</button><button type="button" class="button small quiet" aria-expanded={map} onclick={() => (map = !map)}>On a map</button></div>{/if}
    {#if map}<Map label="Where {n.label} is" height={240} pins={store.nouns.filter((x) => x.place).map((x) => ({ id: x.name, place: x.place!, name: x.label, only: true }))} onchoose={(p) => (editNoun(name, { place: { lat: Math.round(p.lat * 1000) / 1000, lng: Math.round(p.lng * 1000) / 1000 } }), (map = false))} />{/if}
  {/if}
  {#if inside.length}<div class="row wrap">{#each inside as x (x)}<button type="button" class="chip" onclick={() => ui.show({ kind: 'noun', name: x })}>{faceOf(nounOf(x))} {nounOf(x).label}</button>{/each}</div>{/if}
  {#if during.length}
    <section class="stack tight">
      <h3>{n.what === 'place' ? 'What went on there' : 'What went on then'}</h3>
      {#each during as x (x.e.name + x.first)}<button type="button" class="row spread went" onclick={() => ui.show({ kind: 'context', name: x.e.name })}><b>{titleOf(x.e.name)}</b><span class="small dim num">{rangeText(x.first, x.last)}</span></button>{/each}
    </section>
  {/if}
  <!-- Being away is one thing, whether it was called a trip or a holiday. -->
  {#if n.what === 'place' && during.length}<Among kind="place" ix={store.ix} name={during.some((x) => isWhere(x.e.name)) ? undefined : during[0].e.name} here={name} title />
  {:else if n.what === 'person' && list.length}<Among kind="person" ix={store.ix} here={name} title />{/if}
  {#if list.length}<a class="button small quiet start" href="#/look/{encodeURIComponent(`@${name}`)}"><Icon name="insights" size={16} /> Look back</a>{/if}
  <section class="stack tight">
    <h3>{list.length ? `Mentioned ${list.length === 1 ? 'once' : `${list.length} times`}, last ${ago(list.at(-1)!.at, clock.now())}` : 'Not mentioned yet'}</h3>
    {#each latest as x (x.id)}<div><span class="small dim">{dayName(x.at)}</span><NoteLine note={x} time={false} /></div>{/each}
  </section>
  <OnTabs tag="@{name}" />
  <div class="row spread">
    <span class="small dim">Written as <code>@{name}</code></span>
    {#if has}<button type="button" class="button small danger" onclick={() => { say('Card emptied. What you wrote stays.', store.step(() => store.remove('noun', name))); ui.close() }}><Icon name="trash" size={16} /> Empty the card</button>{/if}
  </div>
</div>

<style>
  .went {
    min-height: 40px;
    border-bottom: 1px solid var(--line);
  }
  .tight {
    gap: 6px;
  }
  .about {
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--sunk);
  }
  .start {
    justify-self: start;
  }
</style>
