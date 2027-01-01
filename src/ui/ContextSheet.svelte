<script lang="ts">
  import Among from '../charts/Among.svelte'
  import { isOf, whenText } from '../core/contexts'
  import { compare, findDuring, middle, series } from '../core/insights'
  import { daysBetween } from '../core/time'
  import { below } from '../core/tree'
  import { contextOf, daysText, editContext, goingOf, habit, lengths, note, rangeText, setDays, titleOf, where } from '../state/contexts'
  import { nounText } from '../state/nouns'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import ContextNow from './ContextNow.svelte'
  import Icon from './Icon.svelte'
  import OnTabs from './OnTabs.svelte'
  import Picture from './Picture.svelte'
  import Whom from './Whom.svelte'
  import { ui } from './ui.svelte'

  /** Something that goes on for days: whether it does, when it did, and what was different then. */
  let { name }: { name: string } = $props()
  const c = $derived(contextOf(name))
  const on = $derived(goingOf(name))
  const today = $derived(store.today)
  const past = $derived(store.ix.episodes.filter((e) => isOf(e, name) && e !== on).toReversed())
  const usual = $derived(habit(name))
  const kinds = $derived(below(name, store.ix.contexts.keys()))

  let open = $state('')
  let first = $state('')
  let last = $state('')
  let adding = $state(false)
  let more = $state(false)
  function add(e: SubmitEvent) {
    e.preventDefault()
    if (!first || (last && last < first)) return
    // Without a last day it goes on, which it cannot do before it began.
    note(name, last ? `${first} to ${last}` : first > today ? `${first} to ${first}` : whenText(first, undefined, today))
    adding = false
    first = last = ''
  }

  const table = $derived.by(() => {
    const ix = store.past
    if (ix.during(name).size < 3) return []
    const found = new Map(findDuring(ix, store.settings.hour12).filter((x) => x.name === name).map((x) => [x.series.id, x.q]))
    return series(ix, store.settings.hour12, true).map((s) => compare(ix, name, s)).filter((x) => x.with.length >= 3 && x.without.length >= 5)
      .map((x) => ({ s: x.series, a: x.series.show(middle(ix, x.series, x.with)), b: x.series.show(middle(ix, x.series, x.without)), n: x.with.length, q: found.get(x.series.id) ?? 1 }))
      .sort((x, y) => x.q - y.q)
  })
</script>

{#snippet dates(from: string, to: string | undefined, set: (first: string, last?: string) => void)}
  <div class="row two">
    <label class="small dim grow">First day<input type="date" value={from} onchange={(e) => { const v = e.currentTarget.value; if (v) set(v, to !== undefined && to < v ? v : to) }} /></label>
    <label class="small dim grow">Last day<input type="date" value={to ?? ''} min={from} onchange={(e) => { const v = e.currentTarget.value; if (!v || v >= from) set(from, v || undefined) }} /></label>
  </div>
{/snippet}

<div class="stack">
  {#if on}
    <section class="stack now">
      <p class="where"><b class="num">{where(on)}</b><br /><span class="small dim">{rangeText(on.first, on.last)}{on.last === undefined ? ', until you say it is over' : ''}</span></p>
      {@render dates(on.first, on.last, (first, last) => setDays(on, { first, last }))}
      <Whom e={on} />
      <button type="button" class="button main" onclick={() => note(on.name, 'end')}>It is over</button>
    </section>
  {:else}
    <section class="stack">
      <button type="button" class="button main" onclick={() => note(name, 'start')}>Starts now</button>
      <div class="row wrap">
        {#each lengths(name).filter((l) => l.raw !== 'start') as l (l.raw)}<button type="button" class="chip" onclick={() => note(name, l.raw || '1 day')}>{l.name}</button>{/each}
        <button type="button" class="chip" aria-expanded={adding} onclick={() => (adding = !adding)}>Other days</button>
      </div>
      {#if adding}
        <form class="stack" onsubmit={add}>
          <div class="row two">
            <label class="small dim grow">First day<input type="date" bind:value={first} required /></label>
            <label class="small dim grow">Last day<input type="date" bind:value={last} min={first} /></label>
          </div>
          <button class="button">Save</button>
        </form>
      {/if}
    </section>
  {/if}
  {#if usual.times > 1}<p class="small dim">{usual.times} times so far{usual.length ? `, usually for ${daysText(usual.length)}` : ''}{usual.every ? `, about every ${daysText(usual.every)}` : ''}.</p>{/if}

  {#if store.ix.during(name).size}<a class="button small quiet start" href="#/look/{encodeURIComponent(`+${name}`)}"><Icon name="insights" size={16} /> Look back</a>{/if}
  {#if table.length}
    <section class="stack tight">
      <h3>What was different</h3>
      <table>
        <thead><tr><th></th><th>With it</th><th>Otherwise</th></tr></thead>
        <tbody>
          {#each more ? table : table.slice(0, 6) as r (r.s.id)}<tr class={{ sure: r.q < 0.1 }}><th>{r.s.name}{#if r.q < 0.1}<span class="sr">, more than chance</span>{/if}</th><td class="num">{r.a}</td><td class="num">{r.b}</td></tr>{/each}
        </tbody>
      </table>
      {#if table.length > 6 && !more}<button type="button" class="button small quiet start" onclick={() => (more = true)}>{table.length - 6} more</button>{/if}
      <p class="small dim">A typical day of the last months. {table.some((r) => r.q < 0.1) ? 'Bold: more than chance would explain.' : 'Nothing here is more than chance would explain.'}</p>
    </section>
  {/if}

  <Among kind="place" ix={store.ix} {name} title />
  <Among kind="person" ix={store.ix} {name} title />

  <ContextNow {c} />

  <label class="row spread"><span class="grow"><b>Days like no others</b><br /><span class="small dim">Leave them out when looking for what is typical</span></span><input type="checkbox" switch checked={!!c.apart} onchange={(e) => editContext(name, { apart: e.currentTarget.checked || undefined })} /></label>

  {#if past.length}
    <section class="stack tight">
      <h3>When</h3>
      {#each past.slice(0, 12) as e (e.name + e.from)}
        {const key = $derived(e.name + e.from)}
        {const n = $derived(daysBetween(e.first, e.last ?? today) + 1)}
        <div>
          <button type="button" class="row spread when" aria-expanded={open === key} onclick={() => (open = open === key ? '' : key)}><span>{rangeText(e.first, e.last)}{e.name === name ? '' : `, ${contextOf(e.name).label}`}{#each e.with as x (x.name + x.first)}{' '}<span class="small">{nounText(x.name)}</span>{/each}</span><span class="small dim num">{e.first > today ? 'to come' : daysText(n)}</span></button>
          {#if open === key}
            <div class="stack tight">
              {@render dates(e.first, e.last, (first, last) => (setDays(e, { first, last }), (open = '')))}
              <Whom {e} />
              <button type="button" class="button small danger start" onclick={() => setDays(e)}><Icon name="trash" size={16} /> It never was</button>
            </div>
          {/if}
        </div>
      {/each}
    </section>
  {/if}

  {#if kinds.length}<div class="row wrap">{#each kinds as k (k)}<button type="button" class="chip" onclick={() => ui.show({ kind: 'context', name: k })}>{titleOf(k)}</button>{/each}</div>{/if}
  <OnTabs tag="+{name}" />
  <details>
    <summary>Name and notes</summary>
    <div class="stack tight">
      <div class="row">
        <Picture emoji={c.emoji ?? ''} usual="🗓️" picture={c.picture} set={(f) => editContext(name, f)} />
        <input class="grow" aria-label="Name" value={c.label} maxlength="60" onchange={(e) => e.currentTarget.value.trim() && editContext(name, { label: e.currentTarget.value.trim() })} />
      </div>
      <label class="small dim">How many days it usually lasts<input type="number" min="1" max="365" value={c.days ?? ''} placeholder={usual.length ? String(usual.length) : '1'} onchange={(e) => editContext(name, { days: Number(e.currentTarget.value) >= 1 ? Math.round(Number(e.currentTarget.value)) : undefined })} /><span>One tap on its tile notes that many</span></label>
      <label class="small dim">Worth knowing<textarea rows="2" value={c.about ?? ''} placeholder="What helped last time" onchange={(e) => editContext(name, { about: e.currentTarget.value.trim() || undefined })}></textarea></label>
      <div class="row spread">
        <span class="small dim">Written as <code>+{name}</code>, <code>+{name}(5 days)</code>, <code>+{name}(@someone)</code></span>
        {#if store.get('context', name)}<button type="button" class="button small danger" onclick={() => say('Card emptied. The days stay.', store.step(() => store.delete('context', name)))}><Icon name="trash" size={16} /> Empty</button>{/if}
      </div>
    </div>
  </details>
  {#if c.about}<p class="small">{c.about}</p>{/if}
</div>

<style>
  .now {
    padding: 12px;
    border-radius: 12px;
    background: var(--sunk);
  }
  .where::first-letter {
    text-transform: uppercase;
  }
  .tight {
    gap: 6px;
  }
  .two > label {
    min-width: 0;
  }
  .start {
    justify-self: start;
  }
  .when {
    width: 100%;
    min-height: 44px;
    border-bottom: 1px solid var(--line);
  }
  summary {
    min-height: 40px;
    align-content: center;
    cursor: pointer;
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th,
  td {
    text-align: left;
    font-weight: 400;
    padding: 6px 8px 6px 0;
    border-bottom: 1px solid var(--line);
  }
  tbody th::first-letter {
    text-transform: uppercase;
  }
  thead th {
    color: var(--dim);
    font-size: 0.88rem;
  }
  .sure > * {
    font-weight: 700;
  }
</style>
