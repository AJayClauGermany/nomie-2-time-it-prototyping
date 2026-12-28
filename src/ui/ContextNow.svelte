<script lang="ts">
  import type { Context } from '../core/types'
  import { editContext, goingOf } from '../state/contexts'
  import { store } from '../state/store.svelte'
  import { tabs } from '../state/tabs.svelte'
  import { addTab } from '../state/trackers'
  import { ui } from './ui.svelte'

  /** What Now looks like while something goes on: which tab is in front, what makes room, and whether it reminds. */
  let { c }: { c: Context } = $props()
  const hides = $derived(c.hides ?? [])
  const some = $derived([...new Set(store.boards.flatMap((b) => b.tiles.map((t) => t.tag)))].filter((t) => store.byTag.has(t)))
  const groups = $derived([...Map.groupBy(store.boards.flatMap((b) => b.tiles).filter((t) => t.group && store.byTag.has(t.tag)), (t) => t.group!)].map(([name, list]) => ({ name, tags: [...new Set(list.map((t) => t.tag))] })).filter((g) => g.tags.length > 1))
  const others = $derived(store.boards.length > 1 ? store.boards.filter((b) => b.id !== c.opens) : [])
  const n = $derived(hides.length + (c.hidesTabs?.length ?? 0))
  const list = (x: string[]) => (x.length ? x : undefined)
  const flip = (all: string[], x: string[]) => (x.every((t) => all.includes(t)) ? all.filter((t) => !x.includes(t)) : [...new Set([...all, ...x])])

  function open(id: string) {
    const on = !!goingOf(c.name)
    store.step(() => {
      const to = id === '+' ? addTab(c.label, false) : id || undefined
      editContext(c.name, { opens: to, ...(to && c.hidesTabs?.includes(to) ? { hidesTabs: list(c.hidesTabs.filter((x) => x !== to)) } : {}) })
      if (to && on) tabs.pick(to)
    })
  }
</script>

<section class="stack tight">
  <h3>Now, while it goes on</h3>
  <label class="row spread"><span>Opens the tab</span>
    <select value={store.boards.some((b) => b.id === c.opens) ? c.opens : ''} onchange={(e) => open(e.currentTarget.value)}>
      <option value="">as always</option>
      {#each store.boards as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
      <option value="+">a new one, “{c.label}”</option>
    </select>
  </label>
  {#if c.opens}<button type="button" class="button small quiet start" onclick={() => (tabs.pick(c.opens!), ui.show({ kind: 'tabs' }))}>Choose what is on it</button>{/if}
  <details open={n > 0 || undefined}>
    <summary>Put away{n ? `: ${n}` : ' what does not matter then'}</summary>
    <div class="stack tight">
      <p class="small dim">Other things move up. What is put away can still be written, and is one tap away below them.</p>
      {#if others.length}<div class="row wrap" role="group" aria-label="Tabs to put away">{#each others as b (b.id)}<button type="button" class="chip" aria-pressed={c.hidesTabs?.includes(b.id) ?? false} onclick={() => editContext(c.name, { hidesTabs: list(flip(c.hidesTabs ?? [], [b.id])) })}>Tab: {b.name}</button>{/each}</div>{/if}
      {#if groups.length}<div class="row wrap" role="group" aria-label="Groups to put away">{#each groups as g (g.name)}<button type="button" class="chip" aria-pressed={g.tags.every((t) => hides.includes(t))} onclick={() => editContext(c.name, { hides: list(flip(hides, g.tags)) })}>All of {g.name}</button>{/each}</div>{/if}
      <div class="row wrap" role="group" aria-label="Trackers to put away">{#each some as t (t)}<button type="button" class="chip" aria-pressed={hides.includes(t)} onclick={() => editContext(c.name, { hides: list(flip(hides, [t])) })}>{store.tracker(t).emoji} {store.tracker(t).label}</button>{/each}</div>
    </div>
  </details>
  <label class="row spread"><span class="grow"><b>No reminders</b><br /><span class="small dim">None of the things to try until it is over. Countdowns and alarms still ring</span></span><input type="checkbox" switch checked={!!c.quiet} onchange={(e) => editContext(c.name, { quiet: e.currentTarget.checked || undefined })} /></label>
</section>

<style>
  .tight {
    gap: 8px;
  }
  select {
    width: auto;
    max-width: 60%;
  }
  .start {
    justify-self: start;
  }
  summary {
    min-height: 40px;
    align-content: center;
    cursor: pointer;
  }
</style>
