<script lang="ts">
  import { locale } from '../lang/lang'
  import { onMount } from 'svelte'
  import PluginCard from '../more/PluginCard.svelte'
  import Hours from '../charts/Hours.svelte'
  import Length from '../charts/Length.svelte'
  import Nights from '../charts/Nights.svelte'
  import Pair from '../charts/Pair.svelte'
  import Texture from '../charts/Texture.svelte'
  import { ahead, findPairs } from '../core/insights'
  import View from '../insights/View.svelte'
  import Focus from '../charts/Focus.svelte'
  import Good from '../charts/Good.svelte'
  import { focused, scored } from '../state/sources'
  import { lab } from '../lab/experiments.svelte'
  import { store } from '../state/store.svelte'

  const also = $derived(([['dashboards', 'Dashboards'], ['goals', 'Goals'], ['streaks', 'Streaks and awards']] as const).filter(([id]) => store.settings[id]))
  // The heading is on screen before the work starts, so that a tap is answered at once, also on slow phones.
  let painted = $state(false)
  onMount(() => void requestAnimationFrame(() => setTimeout(() => (painted = true))))
  const how = $derived(lab.pick('insight'))
  const all = $derived(store.insights.filter((i) => store.get('setting', `judged-${i.id}`)?.value !== 'no'))
  const next = $derived(ahead(store.past))
  const today = $derived(store.today)
  /** The same one all day, another one tomorrow. */
  const daily = $derived(all.length ? all[(Date.parse(today) / 86_400_000) % all.length] : undefined)
  let more = $state(false)
  // What surprises comes before what people know about themselves anyway.
  const order = (id: string) => (id.startsWith('rhythm:sleep') ? 0 : id.startsWith('rhythm:') ? 2 : 1)
  const sorted = $derived(all.toSorted((a, b) => order(a.id) - order(b.id)))

  const known = $derived(store.trackers.filter((t) => !['form', 'text', 'choice'].includes(t.type) && store.past.of(t.tag).length))
  let tag = $state('sleep')
  const shown = $derived(known.some((t) => t.tag === tag) ? tag : known[0]?.tag)
  let other = $state('')
  let lag = $state(0)
  const list = $derived(store.series)
  const pair = $derived(other && shown ? findPairs(store.past).find((p) => [p.a.id, p.b.id].sort().join() === [shown, other].sort().join() && p.lag === lag) : undefined)
  const timers = $derived(known.filter((t) => t.type === 'timer' && store.past.finished(t.tag).length > 1))
  let around = $state('sleep')
  const texture = $derived(timers.some((t) => t.tag === around) ? around : timers[0]?.tag)
</script>

<h1>Insights</h1>
{#if also.length}<div class="scroll">{#each also as [id, name] (id)}<a class="chip" href="#/{id}">{name}</a>{/each}</div>{/if}
{#if painted}
{#if store.until}<p class="dim">Nothing new since {new Date(store.until).toLocaleDateString(locale('en-GB'), { day: 'numeric', month: 'long', year: 'numeric' })}, so this is about the months before that.</p>{/if}

{#if how === 'one' && daily && !more}
  <View insight={daily} large />
  <button type="button" class="button" onclick={() => (more = true)}>Show all {all.length}</button>
{:else}
  {#each more ? sorted : sorted.slice(0, 5) as i (i.id)}<View insight={i} chart={how !== 'words'} />{/each}
  {#if !more && sorted.length > 5}<button type="button" class="button" onclick={() => (more = true)}>{sorted.length - 5} more</button>{/if}
{/if}

{#if next.length}
  <section class="card stack">
    <h2>{all.length ? 'Still to come' : 'What you will see here'}</h2>
    {#each next as n (n.text)}
      <div><p>{n.text}</p><div class="row"><progress value={n.have} max={n.need} aria-label={n.text}></progress><span class="small dim num">{n.have} of {n.need} {n.need === 1 ? '' : 'days'}</span></div></div>
    {/each}
    <p class="small dim">Nothing is claimed before there is enough to claim it from.</p>
  </section>
{/if}

{#if texture}
  <section class="card stack">
    <h2>Ebb and flow</h2>
    {#if timers.length > 1}<div class="scroll" role="radiogroup" aria-label="Timer">{#each timers as t (t.tag)}<button type="button" class="chip" role="radio" aria-checked={texture === t.tag} onclick={() => (around = t.tag)}>{t.emoji} {t.label}</button>{/each}</div>{/if}
    <Texture tag={texture} />
  </section>
{/if}

{#if scored()}<Good />{/if}
{#if focused()}<section class="card stack"><h2>Mind, body and spirit, last 7 days</h2><Focus /></section>{/if}
{#each store.all('plugin').filter((p) => p.on) as p (p.id)}<PluginCard plugin={p} />{/each}
{#if shown}
  <section class="card stack">
    <div class="row spread"><h2>Look for yourself</h2><a class="small" href="#/look/{encodeURIComponent(shown)}">Further back</a></div>
    <div class="scroll" role="radiogroup" aria-label="What to show">{#each known as t (t.tag)}<button type="button" class="chip" role="radio" aria-checked={shown === t.tag} onclick={() => (tag = t.tag)}>{t.emoji} {t.label}</button>{/each}</div>
    <Length tag={shown} />
    {#if store.past.isTime(shown)}<h3>When</h3>{#if shown === 'sleep'}<Nights tag={shown} />{:else}<Hours tag={shown} />{/if}{/if}
    {#if list.length > 1 && list.some((s) => s.id === shown)}
      <label class="small dim">Compare with
        <select bind:value={other}><option value="">–</option>{#each list.filter((s) => s.id !== shown) as s (s.id)}<option value={s.id}>{s.name}</option>{/each}</select>
      </label>
      {#if other}
        <div class="row" role="radiogroup" aria-label="Day">{#each [[0, 'Same day'], [1, 'Day after']] as const as [n, name] (n)}<button type="button" class="chip" role="radio" aria-checked={lag === n} onclick={() => (lag = n)}>{name}</button>{/each}</div>
        <Pair a={shown} b={other} {lag} />
        <p class="small">{#if !pair}These two are recorded together or have too few days in common, so comparing them says little.{:else if pair.q < 0.1 && Math.abs(pair.r) > 0.25}They {pair.r > 0 ? 'rise and fall together' : 'move in opposite directions'}, over {pair.n} days. That does not say why.{:else}No clear pattern in {pair.n} days. What the dots seem to show could easily be chance.{/if}</p>
      {/if}
    {/if}
  </section>
{/if}
{:else}<p class="dim">Looking for patterns…</p>
{/if}

<style>
  progress {
    flex: 1;
    height: 8px;
    accent-color: var(--accent);
  }
</style>
