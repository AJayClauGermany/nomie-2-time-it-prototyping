<script lang="ts">
  import { addDashboard, dashboards, removeDashboard, removeWidget, shiftWidget, suggested } from '../state/dashboards'
  import { go, route } from '../state/route.svelte'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import Icon from '../ui/Icon.svelte'
  import Off from '../ui/Off.svelte'
  import { ui } from '../ui/ui.svelte'
  import WidgetCard from '../ui/WidgetCard.svelte'
  import { widgetOf } from '../core/widgets'
  /** Pages that someone puts together. Insights chooses what to say; here the person does. */
  const list = $derived(dashboards())
  const d = $derived(list.find((x) => x.id === route.parts[1]) ?? list[0])
  let editing = $state(false)
  let adding = $state(false)
  let name = $state('')
  function add(e?: SubmitEvent) {
    e?.preventDefault()
    let id = ''
    const another = list.length > 0
    const undo = store.step(() => (id = addDashboard(name.trim() || 'Overview', another ? [] : suggested())))
    adding = false
    editing = another
    say(`${name.trim() || 'Overview'} added`, undo)
    name = ''
    go(`dashboards/${id}`)
  }
  function shift(by: 1 | -1) {
    const i = list.indexOf(d!)
    const other = list[i + by]
    if (!other) return
    store.step(() => {
      const ids = list.map((x) => x.id)
      ;[ids[i], ids[i + by]] = [ids[i + by], ids[i]]
      ids.forEach((id, order) => store.put('dashboard', id, { order }))
    })
  }
</script>

<header class="row"><h1 class="grow cut">{d?.name ?? 'Dashboards'}</h1>{#if d}<button type="button" class="chip" aria-pressed={editing} onclick={() => (editing = !editing)}>{editing ? 'Done' : 'Arrange'}</button>{/if}</header>
{#if !store.settings.dashboards}<Off what="dashboards" name="Dashboards" />
{:else if !d}
  <section class="card stack"><p>A page that shows what you choose: numbers, charts, goals, a map, what is to be done. The first one begins with what you track most.</p><button type="button" class="button main" onclick={() => add()}>Make one</button></section>
{:else}
  {#if list.length > 1 || editing}
    <div class="scroll" role="group" aria-label="Dashboards">
      {#each list as x (x.id)}<a class={['chip', { on: x === d }]} href="#/dashboards/{x.id}" aria-current={x === d ? 'page' : undefined}>{x.name}</a>{/each}
      {#if editing}<button type="button" class="chip" aria-label="Another dashboard" onclick={() => (adding = !adding)}><Icon name="plus" size={16} /></button>{/if}
    </div>
  {/if}
  {#if editing}
    {#if adding}<form class="row" onsubmit={add}><input class="grow" bind:value={name} placeholder="Body" aria-label="New dashboard" maxlength="40" required /><button class="button small" disabled={!name.trim()}>Add</button></form>{/if}
    <div class="row"><input class="grow" aria-label="Name of this dashboard" value={d.name} maxlength="40" onchange={(e) => e.currentTarget.value.trim() && store.put('dashboard', d.id, { name: e.currentTarget.value.trim() })} />
      {#if list.length > 1}<button type="button" class="chip" aria-label="Move dashboard left" onclick={() => shift(-1)}><Icon name="left" size={16} /></button><button type="button" class="chip" aria-label="Move dashboard right" onclick={() => shift(1)}><Icon name="right" size={16} /></button>{/if}
      <button type="button" class="chip" aria-label="Remove dashboard" onclick={() => { removeDashboard(d); go('dashboards') }}><Icon name="trash" size={16} /></button></div>
  {/if}
  <div class="board">
    {#each d.widgets as w, i (w.id)}
      <div class={{ wide: w.wide }}>
        {#if editing}
          {const about = $derived(w.text && w.type !== 'text' ? w.text : widgetOf(w.type).name)}
          <div class="row tools"><button type="button" class="chip" aria-label="Earlier: {about}" disabled={!i} onclick={() => shiftWidget(d, w.id, -1)}><Icon name="up" size={16} /></button><button type="button" class="chip" aria-label="Later: {about}" disabled={i === d.widgets.length - 1} onclick={() => shiftWidget(d, w.id, 1)}><Icon name="down" size={16} /></button><button type="button" class="chip" aria-label="Change: {about}" onclick={() => ui.show({ kind: 'widget', board: d.id, id: w.id })}><Icon name="pen" size={16} /></button><button type="button" class="chip" aria-label="Remove: {about}" onclick={() => removeWidget(d, w.id)}><Icon name="trash" size={16} /></button></div>
        {/if}
        <WidgetCard {w} />
      </div>
    {:else}<p class="dim wide">Nothing on it yet.</p>{/each}
  </div>
  {#if editing || !d.widgets.length}<button type="button" class="button" onclick={() => ui.show({ kind: 'widget', board: d.id })}><Icon name="plus" size={18} /> Add something to it</button>{/if}
{/if}

<style>
  .board {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    grid-auto-flow: dense;
    gap: 10px;
  }
  .board > div {
    display: grid;
    grid-template-rows: 1fr;
    gap: 6px;
    min-width: 0;
  }
  .board > div:has(> .tools) {
    grid-template-rows: auto 1fr;
  }
  .wide {
    grid-column: 1 / -1;
  }
  .tools {
    gap: 4px;
  }
  .tools .chip {
    flex: 1;
    justify-content: center;
    min-height: 44px;
    padding: 0 6px;
  }
</style>
