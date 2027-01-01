<script lang="ts">
  import { say as goalText } from '../core/goals'
  import { fromLink } from '../core/share'
  import { signFor } from '../state/trackers'
  import { store } from '../state/store.svelte'
  import { compose, keep, readFile, sendFile, sendLink, templates } from '../state/templates'
  import { say } from '../state/toast.svelte'
  import type { Template } from '../core/types'
  import { ui } from '../ui/ui.svelte'
  const list = $derived(templates())
  let making = $state(false)
  let name = $state('')
  let about = $state('')
  let trackers = $state<string[]>([])
  let boards = $state<string[]>([])
  let dashboards = $state<string[]>([])
  let goals = $state<string[]>([])
  let error = $state('')
  const flip = (l: string[], x: string) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x])
  const chosen = $derived(compose({ name, about, trackers, boards, dashboards, goals }))
  const parts = (t: Omit<Template, 'id'>) => ([['tracker', t.trackers], ['tab', t.boards], ['dashboard', t.dashboards], ['goal', t.goals]] as const).filter(([, l]) => l.length).map(([w, l]) => `${l.length} ${w}${l.length === 1 ? '' : 's'}`).join(', ')
  const own = $derived(store.boards.filter((b) => !b.all))
  async function open(f?: File) {
    error = ''
    const t = f && (await readFile(f))
    if (t) ui.show({ kind: 'offer', template: t })
    else if (f) error = 'There is no template in this file.'
  }
  async function paste(text: string) {
    const data = /#\/add\/([\w-]+)/.exec(text)?.[1]
    const t = data && (await fromLink(data))
    if (t) ui.show({ kind: 'offer', template: t })
    else error = text.trim() ? 'This is no link to a template.' : ''
  }
  function save() {
    keep(chosen)
    say(`${chosen.name} is kept here`)
    ;[making, name, about, trackers, boards, dashboards, goals] = [false, '', '', [], [], [], []]
  }
</script>

<p class="dim">How things are tracked, to hand on or to keep: trackers, tabs, dashboards and goals. Nothing that was logged is ever in one.</p>
{#each list as t (t.id)}
  <section class="card stack" aria-label={t.name}>
    <div><h2>{t.name}</h2><p class="small dim">{t.about ? `${t.about}. ` : ''}{parts(t)}{t.id.startsWith('nomie-') ? ', from Nomie' : ''}</p></div>
    <p class="small">{t.trackers.map((x) => `${x.emoji} ${x.label}`).join('  ')}</p>
    <div class="row wrap">
      <button type="button" class="button small main" onclick={() => ui.show({ kind: 'offer', template: t })}>Use it</button>
      <button type="button" class="button small" onclick={() => sendLink(t)}>As a link</button>
      <button type="button" class="button small" onclick={() => sendFile(t)}>As a file</button>
      <button type="button" class="button small danger" onclick={() => say(`${t.name} removed`, store.step(() => store.delete('template', t.id)))}>Remove</button>
    </div>
  </section>
{/each}
{#if making}
  <form class="card stack" onsubmit={(e) => (e.preventDefault(), save())}>
    <h2>New template</h2>
    <!-- svelte-ignore a11y_autofocus (the button was pressed to type this) -->
    <label>Name<input bind:value={name} required autofocus maxlength="60" placeholder="My evenings" /></label>
    <label>What it is for<input bind:value={about} maxlength="200" /></label>
    {#if own.length > 1}<div role="group" aria-label="Tabs"><p class="small dim">Tabs, with everything on them</p><div class="row wrap">{#each own as b (b.id)}<button type="button" class="chip" aria-pressed={boards.includes(b.id)} onclick={() => (boards = flip(boards, b.id))}>{b.name}</button>{/each}</div></div>{/if}
    <div role="group" aria-label="Trackers"><p class="small dim">Trackers</p><div class="row wrap">{#each store.trackers as t (t.tag)}<button type="button" class="chip" aria-pressed={trackers.includes(t.tag)} onclick={() => (trackers = flip(trackers, t.tag))}>{t.emoji} {t.label}</button>{/each}</div></div>
    {#if store.settings.dashboards && store.all('dashboard').length}<div role="group" aria-label="Dashboards"><p class="small dim">Dashboards</p><div class="row wrap">{#each store.all('dashboard') as d (d.id)}<button type="button" class="chip" aria-pressed={dashboards.includes(d.id)} onclick={() => (dashboards = flip(dashboards, d.id))}>{d.name}</button>{/each}</div></div>{/if}
    {#if store.settings.goals && store.all('goal').length}<div role="group" aria-label="Goals"><p class="small dim">Goals</p><div class="row wrap">{#each store.all('goal') as g (g.id)}<button type="button" class="chip" aria-pressed={goals.includes(g.id)} onclick={() => (goals = flip(goals, g.id))}>{g.name ?? `${signFor(g.of).label}: ${goalText(store.ix, g, store.settings.hour12)}`}</button>{/each}</div></div>{/if}
    {#if chosen.trackers.length || chosen.boards.length}<p class="small dim">In it: {parts(chosen)}. {chosen.trackers.length > trackers.length ? 'What others ask for or are made of comes along. ' : ''}Goes without people.</p>{/if}
    <div class="row"><button class="button main" disabled={!name.trim() || !parts(chosen)}>Keep it</button><button type="button" class="button" onclick={() => (making = false)}>Cancel</button></div>
  </form>
{:else}
  <section class="card stack">
    <div class="row wrap"><button type="button" class="button main" onclick={() => (making = true)}>Make one</button><label class="button">Open a file<input class="sr" type="file" accept=".json,.txt,application/json,text/plain" onchange={(e) => (void open(e.currentTarget.files?.[0]), (e.currentTarget.value = ''))} /></label></div>
    <label class="small dim">Or paste a link<input type="url" placeholder="https://…#/add/…" autocomplete="off" oninput={(e) => void paste(e.currentTarget.value)} /></label>
    {#if error}<p class="small warn" role="alert">{error}</p>{/if}
    <p class="small dim">Templates of Nomie can be opened as well. A link carries all of it in itself, so nothing is stored on any server.</p>
  </section>
{/if}
