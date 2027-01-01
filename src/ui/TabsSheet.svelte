<script lang="ts">
  import { locale } from '../lang/lang'
  import { weekdays } from '../core/periods'
  import { clock as clockText, medianMinute } from '../core/time'
  import type { Board, Tile } from '../core/types'
  import { store } from '../state/store.svelte'
  import { addTab, board, editGroup, isName, place, signFor, putInGroup, removeTab, renameGroup, shiftTab, shiftTile } from '../state/trackers'
  import { tabs } from '../state/tabs.svelte'
  import { contextOf, contexts, signOf } from '../state/contexts'
  import { faceOf, nouns } from '../state/nouns'
  import EveryTab from './EveryTab.svelte'
  import Icon from './Icon.svelte'

  /** Everything about where things stand on Now: tabs, groups, sizes, order. Seen at once, so that it needs no learning. */
  let fresh = $state('')
  const b = $derived(board())
  const several = $derived(store.boards.length > 1)
  const h = $derived(b.hours)
  const edit = (f: Partial<Board>) => store.put('board', b.id, f)
  const DAYS = $derived(weekdays(store.settings.weekStart))
  const short = (d: number) => new Date(2024, 0, 7 + d).toLocaleDateString(locale(), { weekday: 'short' })
  const minutes = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5))

  const ends = $derived([...store.ix.clockTimes('sleep', 'end').values()].slice(-14))
  const up = $derived(ends.length > 2 ? Math.round(medianMinute(ends) / 5) * 5 : undefined)

  const names = $derived([...new Set(b.tiles.map((t) => t.group).filter((g) => g !== undefined))])
  const parts = $derived<(string | undefined)[]>([undefined, ...names])
  const inPart = (g: string | undefined) => b.tiles.filter((t) => t.group === g && (store.byTag.has(t.tag) || isName(t.tag)))
  const absent = $derived(store.trackers.filter((t) => !b.tiles.some((x) => x.tag === t.tag)))
  const others = $derived([...nouns().map(({ noun: n }) => ({ tag: `@${n.name}`, text: `${faceOf(n)} ${n.label}` })), ...contexts().map(({ name }) => ({ tag: `+${name}`, text: `${signOf(contextOf(name))} ${contextOf(name).label}` }))].filter((n) => !b.tiles.some((t) => t.tag === n.tag)))
  let naming = $state('')
  let name = $state('')

  function add(e: SubmitEvent) {
    e.preventDefault()
    if (fresh.trim()) addTab(fresh.trim())
    fresh = ''
  }
  function move(t: Tile, to: string) {
    if (to === '+') {
      naming = t.tag
      name = ''
    } else putInGroup(t.tag, to || undefined, b.id)
  }
  function group(e: SubmitEvent) {
    e.preventDefault()
    if (name.trim()) putInGroup(naming, name.trim(), b.id)
    naming = ''
  }
</script>

<div class="stack">
  <section class="stack tight">
    <h3>Tabs</h3>
    {#if several}
      <div class="row wrap" role="radiogroup" aria-label="Tab">{#each store.boards as x (x.id)}<button type="button" class="chip" role="radio" aria-checked={x.id === b.id} onclick={() => tabs.pick(x.id)}>{x.name}</button>{/each}</div>
    {:else}<p class="small dim">One page is enough for most. With more, the morning can have its own, and the gym too.</p>{/if}
    <form class="row" onsubmit={add}><input class="grow" bind:value={fresh} placeholder={several ? 'Another tab' : 'Morning'} aria-label="New tab" maxlength="24" /><button class="button small" disabled={!fresh.trim()}>Add tab</button></form>
    <EveryTab />
  </section>

  {#if several}
    <section class="card stack tight box">
      <div class="row"><input class="grow" aria-label="Name of this tab" value={b.name} maxlength="24" onchange={(e) => e.currentTarget.value.trim() && edit({ name: e.currentTarget.value.trim() })} />
        <button type="button" class="chip" aria-label="Move tab left" onclick={() => shiftTab(b.id, -1)}><Icon name="left" size={16} /></button>
        <button type="button" class="chip" aria-label="Move tab right" onclick={() => shiftTab(b.id, 1)}><Icon name="right" size={16} /></button>
        <button type="button" class="chip" aria-label="Remove tab" onclick={() => removeTab(b)}><Icon name="trash" size={16} /></button></div>
      <label class="row"><input type="checkbox" checked={!!h} onchange={(e) => edit({ hours: e.currentTarget.checked ? { from: up ?? 420, until: ((up ?? 420) + 180) % 1440 } : undefined })} /> It is for a certain time</label>
      {#if h}
        <div class="two">
          <label class="small dim">From<input type="time" required value={clockText(h.from)} onchange={(e) => e.currentTarget.value && edit({ hours: { ...h, from: minutes(e.currentTarget.value) } })} /></label>
          <label class="small dim">Until<input type="time" required value={clockText(h.until)} onchange={(e) => e.currentTarget.value && edit({ hours: { ...h, until: minutes(e.currentTarget.value) } })} /></label>
        </div>
        {#if up !== undefined && up !== h.from}<button type="button" class="button small quiet start" onclick={() => edit({ hours: { ...h, from: up } })}>From {clockText(up, store.settings.hour12)}, when you usually get up</button>{/if}
        <div class="row wrap" role="group" aria-label="Days">{#each DAYS as d (d)}<button type="button" class="chip day" aria-pressed={!h.days?.length || h.days.includes(d)} onclick={() => {
          const now = h.days?.length ? h.days : DAYS
          const days = now.includes(d) ? now.filter((x) => x !== d) : [...now, d]
          edit({ hours: { ...h, days: days.length && days.length < 7 ? days : undefined } })
        }}>{short(d)}</button>{/each}</div>
        <label class="row"><input type="checkbox" checked={h.open ?? false} onchange={(e) => edit({ hours: { ...h, open: e.currentTarget.checked || undefined } })} /><span>Open by itself then<br /><span class="small dim">Off: the tab only gets a dot when its time comes</span></span></label>
      {/if}
    </section>
  {/if}

  {#if b.all}<p class="dim small">This tab fills itself: {b.all === 'trackers' ? 'everything you track' : b.all === 'people' ? 'everyone and everything with an @' : 'everything that can go on'} is on it.</p>
  {:else}
  {#each parts as g (g ?? '')}
    {const list = $derived(inPart(g))}
    {#if list.length || g === undefined}
      <section class="stack tight">
        {#if g === undefined}<h3>{several ? `On ${b.name}` : 'On Now'}{names.length ? ', in no group' : ''}</h3>
        {:else}
          <div class="row"><input class="grow" aria-label="Name of the group" value={g} maxlength="30" onchange={(e) => e.currentTarget.value.trim() && renameGroup(g, e.currentTarget.value.trim(), b.id)} />
            <label class="row small"><input type="checkbox" checked={b.groups?.[g]?.small ?? false} onchange={(e) => editGroup(g, { small: e.currentTarget.checked || undefined }, b.id)} /> Small tiles</label></div>
        {/if}
        {#each list as t, i (t.tag)}
          {const x = $derived(signFor(t.tag))}
          <div class="tile">
            <span class="grow cut">{x.emoji} {x.label}</span>
            <button type="button" class="chip" aria-label="Move {x.label} up" disabled={i === 0} onclick={() => shiftTile(t.tag, -1, b.id)}><Icon name="up" size={16} /></button>
            <button type="button" class="chip" aria-label="Move {x.label} down" disabled={i === list.length - 1} onclick={() => shiftTile(t.tag, 1, b.id)}><Icon name="down" size={16} /></button>
            <button type="button" class="chip" aria-label="Take {x.label} off this page" onclick={() => place(t.tag, 0, b.id)}><Icon name="x" size={16} /></button>
            <div class="how">
              <select aria-label="Group of {x.label}" value={t.group ?? ''} onchange={(e) => { const to = e.currentTarget.value; move(t, to); if (to === '+') e.currentTarget.value = t.group ?? '' }}><option value="">No group</option>{#each names as n (n)}<option value={n}>{n}</option>{/each}<option value="+">New group…</option></select>
              {#if isName(t.tag) || store.tracker(t.tag).type !== 'timer'}<select aria-label="Size of {x.label}" value={String(t.size)} onchange={(e) => place(t.tag, Number(e.currentTarget.value) as 1 | 2, b.id)}><option value="1">Small</option><option value="2">Wide</option></select>{/if}
            </div>
            {#if naming === t.tag}
              <!-- svelte-ignore a11y_autofocus (a new group was just chosen) -->
              <form class="row how" onsubmit={group}><input class="grow" bind:value={name} autofocus aria-label="Name of the new group" placeholder="Food" maxlength="30" /><button class="button small" disabled={!name.trim()}>Group</button></form>
            {/if}
          </div>
        {:else}<p class="small dim">Nothing here yet. Tap something below.</p>{/each}
      </section>
    {/if}
  {/each}
  {#if absent.length}
    <section class="stack tight"><h3>Not on this page</h3>
      <div class="row wrap">{#each absent as t (t.tag)}<button type="button" class="chip" onclick={() => place(t.tag, t.type === 'timer' ? 2 : 1, b.id)}><Icon name="plus" size={14} /> {t.emoji} {t.label}</button>{/each}</div>
    </section>
  {/if}
  {#if others.length}
    <details><summary>Someone, somewhere, or something that goes on</summary>
      <div class="row wrap">{#each others.slice(0, 60) as n (n.tag)}<button type="button" class="chip" onclick={() => place(n.tag, 1, b.id)}><Icon name="plus" size={14} /> {n.text}</button>{/each}</div>
    </details>
  {/if}
  {/if}
</div>

<style>
  .tight {
    gap: 8px;
  }
  .box {
    border: 1px solid var(--line);
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  summary {
    min-height: 44px;
    align-content: center;
    cursor: pointer;
  }
  .start {
    justify-self: start;
  }
  .tile {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 6px 0;
    border-bottom: 1px solid var(--line);
  }
  .tile .chip {
    padding: 0 10px;
  }
  .how {
    flex-basis: 100%;
    display: flex;
    gap: 6px;
  }
  .day {
    padding: 0 9px;
  }
</style>
