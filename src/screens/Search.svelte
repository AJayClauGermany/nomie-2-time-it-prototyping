<script lang="ts">
  import { untrack } from 'svelte'
  import { dayName } from '../charts/charts'
  import { isEmpty, readQuery, remember, search } from '../core/search'
  import { loosely } from '../core/about'
  import { giveOfSpan } from '../core/span'
  import { clock as clockText, human, minuteOf } from '../core/time'
  import { route } from '../state/route.svelte'
  import { sources } from '../state/sources'
  import { store } from '../state/store.svelte'
  import Icon from '../ui/Icon.svelte'
  import NoteLine from '../ui/NoteLine.svelte'
  import { ui } from '../ui/ui.svelte'

  let text = $state(untrack(() => route.query.get('q') ?? ''))
  let from = $state('')
  let to = $state('')
  let filters = $state(false)
  let most = $state(40)
  // A search that came with a link, while the screen was open already.
  $effect(() => {
    const q = route.query.get('q')
    if (q !== null) text = q
  })
  const q = $derived(readQuery(text, from, to))
  const short = $derived(q.words.length === 1 && q.words[0].length < 2 && !q.names.length)
  const found = $derived(short ? [] : search(store.ix, q))
  const days = $derived([...Map.groupBy(found.slice(0, most), (x) => store.ix.dayOf(x.note ? x.at : (x.span!.end ?? store.ix.now), (x.note ?? x.span)!.off))])
  const recent = $derived(store.settings.searches)
  /** Also runs when the field goes away with the screen, when what was worked out for it is gone already. */
  function keep() {
    const { searches } = store.settings
    if (text.trim() && searches[0] !== text.trim()) store.set('searches', remember(searches, text))
  }
  /** What the last word could stand for. */
  const all = $derived(sources().filter((s) => s.of[0] !== '=').map((s) => ({ name: /^[@+]/.test(s.of) ? s.of : `#${s.of}`, text: s.text })))
  const last = $derived(/(\S+)$/.exec(text)?.[1].toLowerCase() ?? '')
  const hints = $derived(last.length < 2 && !/^[#@+]/.test(last) ? [] : all.filter((a) => a.name !== last && !q.names.includes(a.name) && (/^[#@+]/.test(last) ? a.name.startsWith(last) : a.text.toLowerCase().includes(last))).slice(0, 8))
  const take = (name: string) => (text = `${text.slice(0, text.length - last.length)}${name} `)
</script>

<header class="row"><a class="chip" href="#/days" aria-label="Back"><Icon name="left" size={18} /></a><h1>Search</h1></header>
<form class="stack" onsubmit={(e) => (e.preventDefault(), keep())}>
  <!-- svelte-ignore a11y_autofocus (this is what the screen is for) -->
  <div class="row"><input class="grow" type="search" bind:value={text} autofocus aria-label="Search everything" placeholder="A word, @someone, #something or +context" autocapitalize="off" enterkeyhint="search" onblur={keep} oninput={() => (most = 40)} />
    <button type="button" class="chip" aria-expanded={filters} onclick={() => (filters = !filters)}><Icon name="days" size={18} /> When</button></div>
  {#if filters || from || to}<div class="row two"><label class="small dim grow">From<input type="date" bind:value={from} max={to || store.today} /></label><label class="small dim grow">To<input type="date" bind:value={to} min={from} /></label></div>{/if}
  {#if hints.length}<div class="scroll" role="group" aria-label="Only with">{#each hints as h (h.name)}<button type="button" class="chip" onclick={() => take(h.name)}>{h.text}</button>{/each}</div>{/if}
</form>

{#if isEmpty(q)}
  {#if recent.length}
    <section class="stack tight">
      <h2>Lately</h2>
      {#each recent as r (r)}<div class="row"><button type="button" class="grow line" onclick={() => (text = r)}>{r}</button><button type="button" class="chip" aria-label="Forget {r}" onclick={() => store.set('searches', recent.filter((x) => x !== r))}><Icon name="x" size={14} /></button></div>{/each}
    </section>
  {/if}
  <p class="small dim"><code>#run @sam</code> finds what has both. <code>"as one"</code> keeps words together, and <code>-word</code> leaves notes out.</p>
{:else if found.length}
  <p class="small dim num" role="status">{found.length} found{#if q.names.length === 1}. <a href="#/look/{encodeURIComponent(q.names[0].replace(/^#/, ''))}">Look at all of it</a>{/if}</p>
  {#each days as [day, items] (day)}
    <section>
      <h3><a href="#/days/{day}">{dayName(day)} {day.slice(0, 4)}</a></h3>
      {#each items as x ((x.note ?? x.span)!.id)}
        {#if x.note}<NoteLine note={x.note} />
        {:else if x.span}{const t = $derived(store.tracker(x.span.tag))}{const ms = $derived((x.span.end ?? store.ix.now) - x.span.start)}<button type="button" class="line" onclick={() => ui.show({ kind: 'span', id: x.span!.id })}><span class="num dim small">{clockText(minuteOf(x.span.start, x.span.off), store.settings.hour12)}</span> {t.emoji} <b>{t.label}</b> <span class="num">{loosely(human, ms, giveOfSpan(x.span, ms))}</span></button>{/if}
      {/each}
    </section>
  {/each}
  {#if found.length > most}<button type="button" class="button" onclick={() => (most += 60)}>Show more</button>{/if}
{:else if !short}<p class="dim" role="status">Nothing with that.</p>{/if}

<style>
  .tight {
    gap: 2px;
  }
  .line {
    min-height: 44px;
  }
  .two > label {
    min-width: 0;
  }
  h3 a {
    color: inherit;
    text-decoration: none;
  }
</style>
