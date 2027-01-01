<script lang="ts">
  import { untrack } from 'svelte'
  import type { Shared } from '../core/share'
  import { store } from '../state/store.svelte'
  import { add } from '../state/templates'
  import { say } from '../state/toast.svelte'
  import Sign from './Sign.svelte'
  import Switch from './Switch.svelte'
  /** What is in a template, before any of it is added. */
  let { template: t, done }: { template: Shared; done: () => void } = $props()
  let want = $state(untrack(() => t.trackers.filter((x) => !store.byTag.has(x.tag)).map((x) => x.tag)))
  // Switched off, these are nowhere to be seen. A template does not change that by itself.
  let goals = $state(untrack(() => store.settings.goals && t.goals.length > 0))
  let dashboards = $state(untrack(() => store.settings.dashboards && t.dashboards.length > 0))
  let boards = $state(untrack(() => t.boards.length > 0))
  const have = $derived(t.trackers.filter((x) => store.byTag.has(x.tag)))
  const KINDS = { timer: 'stopwatch', tick: 'count', value: 'amount', range: 'scale', choice: 'choice', yesno: 'yes or no', text: 'words', form: 'card' }
  const toggle = (tag: string) => (want = want.includes(tag) ? want.filter((x) => x !== tag) : [...want, tag])
  function go() {
    const before = want.length || goals || dashboards || boards
    if (before) add(t, { trackers: new Set(want), goals, dashboards, boards })
    else say('You have all of it already')
    done()
  }
</script>

<div class="stack">
  {#if t.about}<p>{t.about}</p>{/if}
  {#if t.author}<p class="small dim">By {t.author}</p>{/if}
  {#if t.trackers.length > have.length}
    <div class="row wrap" role="group" aria-label="What to add">
      {#each t.trackers.filter((x) => !store.byTag.has(x.tag)) as x (x.tag)}<button type="button" class="chip" aria-pressed={want.includes(x.tag)} onclick={() => toggle(x.tag)}><Sign of={x} size="1.2em" /> {x.label} <span class="small">{x.aim ? 'countdown' : KINDS[x.type]}{x.unit ? `, ${x.unit}` : ''}</span></button>{/each}
    </div>
  {/if}
  {#if have.length}<p class="small dim">{have.map((x) => x.label).join(', ')} {have.length === 1 ? 'is' : 'are'} there already and {have.length === 1 ? 'stays' : 'stay'} as you set {have.length === 1 ? 'it' : 'them'} up.</p>{/if}
  {#if t.boards.length}<Switch checked={boards} onchange={(v) => (boards = v)} name="{t.boards.length === 1 ? 'The tab' : 'Tabs'} {t.boards.map((b) => b.name).join(', ')}" about={t.boards.some((b) => store.boards.some((x) => x.name.toLowerCase() === b.name.toLowerCase())) ? 'Adds to yours with the same name' : ''} />{/if}
  {#if t.dashboards.length}<Switch checked={dashboards} onchange={(v) => (dashboards = v)} name="{t.dashboards.length === 1 ? 'Dashboard' : 'Dashboards'} {t.dashboards.map((b) => b.name).join(', ')}" about={store.settings.dashboards ? '' : 'Turns dashboards on'} />{/if}
  {#if t.goals.length}<Switch checked={goals} onchange={(v) => (goals = v)} name="{t.goals.length} {t.goals.length === 1 ? 'goal' : 'goals'}" about={store.settings.goals ? '' : 'Turns goals on'} />{/if}
  <div class="row"><button type="button" class="button main" onclick={go}>Add</button><button type="button" class="button" onclick={done}>Not now</button></div>
</div>
