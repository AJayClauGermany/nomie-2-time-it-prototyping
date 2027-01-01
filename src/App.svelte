<script lang="ts">
  import { untrack, type Component } from 'svelte'
  import LabPanel from './lab/LabPanel.svelte'
  import { trying } from './platform/space'
  import { badge } from './platform/device.svelte'
  import { offline } from './platform/offline.svelte'
  import { models } from './platform/models.svelte'
  import { follow, shared } from './state/links'
  import { peers } from './state/peers.svelte'
  import { sorter } from './state/said.svelte'
  import { agents } from './state/agents.svelte'
  import Wants from './more/Wants.svelte'
  import { clock as clockText, minuteOf } from './core/time'
  import { fromLink } from './core/share'
  import { settle } from './state/actions'
  import { alerts, followHeld } from './state/alerts.svelte'
  import { clock } from './state/clock.svelte'
  import { route } from './state/route.svelte'
  import { store } from './state/store.svelte'
  import { say } from './state/toast.svelte'
  import Icon, { type IconName } from './ui/Icon.svelte'
  import { titleOf } from './state/contexts'
  import Contexts from './more/Contexts.svelte'
  import AskSheet from './ui/AskSheet.svelte'
  import ContextSheet from './ui/ContextSheet.svelte'
  import Library from './ui/Library.svelte'
  import Palette from './ui/Palette.svelte'
  import { startHearing } from './state/plugins.svelte'
  import PluginCard from './more/PluginCard.svelte'
  import { copies } from './state/copies.svelte'
  import { lock } from './state/lock.svelte'
  import Offered from './ui/Offered.svelte'
  import LogSheet from './ui/LogSheet.svelte'
  import NoteSheet from './ui/NoteSheet.svelte'
  import NounSheet from './ui/NounSheet.svelte'
  import GoalSheet from './ui/GoalSheet.svelte'
  import WidgetSheet from './ui/WidgetSheet.svelte'
  import NudgeSheet from './ui/NudgeSheet.svelte'
  import Ringing from './ui/Ringing.svelte'
  import SaidSheet from './ui/SaidSheet.svelte'
  import Sheet from './ui/Sheet.svelte'
  import SpanSheet from './ui/SpanSheet.svelte'
  import TabsSheet from './ui/TabsSheet.svelte'
  import Toast from './ui/Toast.svelte'
  import TrackerSheet from './ui/TrackerSheet.svelte'
  import { ui } from './ui/ui.svelte'
  import Days from './screens/Days.svelte'
  import Dashboards from './screens/Dashboards.svelte'
  import Goals from './screens/Goals.svelte'
  import Streaks from './screens/Streaks.svelte'
  import Insights from './screens/Insights.svelte'
  import Lab from './screens/Lab.svelte'
  import Look from './screens/Look.svelte'
  import More from './screens/More.svelte'
  import Back from './screens/Back.svelte'
  import Places from './screens/Places.svelte'
  import Search from './screens/Search.svelte'
  import Night from './screens/Night.svelte'
  import Now from './screens/Now.svelte'
  import Pair from './screens/Pair.svelte'
  import Theme from './screens/Theme.svelte'
  import Zen from './screens/Zen.svelte'

  agents.offer()
  // Going back on a phone. Chrome closes dialogs by itself then, Safari does not.
  addEventListener('hashchange', () => ui.moved())
  const screens: Record<string, Component> = { now: Now, days: Days, insights: Insights, theme: Theme, more: More, lab: Lab, pair: Pair, look: Look, back: Back, places: Places, search: Search, goals: Goals, dashboards: Dashboards, streaks: Streaks }
  /** Which of the five a screen belongs to, if it is none of them. */
  const under: Record<string, string> = { look: 'insights', goals: 'insights', dashboards: 'insights', streaks: 'insights', back: 'days', places: 'days', search: 'days', lab: 'more', pair: 'more' }
  const tabs: [string, string, IconName][] = [['now', 'Now', 'now'], ['days', 'Days', 'days'], ['insights', 'Insights', 'insights'], ['theme', 'Theme', 'theme'], ['more', 'More', 'more']]
  const Screen = $derived(screens[route.screen] ?? Now)
  const title = $derived.by(() => {
    const s = ui.sheet
    if (!s) return ''
    if (s.kind === 'ask') return s.title
    if (s.kind === 'span') {
      const span = store.get('span', s.id)
      const t = span && store.tracker(span.tag)
      return t ? `${t.emoji} ${t.label}` : 'Stopwatch'
    }
    if (s.kind === 'tracker') return s.tag ? store.tracker(s.tag).label : s.down ? 'New countdown' : 'New'
    if (s.kind === 'log') return `${store.tracker(s.tag).emoji} ${store.tracker(s.tag).label}`
    if (s.kind === 'noun') return `@${s.name}`
    if (s.kind === 'context') return s.name ? titleOf(s.name) : 'What is going on'
    if (s.kind === 'plugin') return store.get('plugin', s.id)?.name ?? 'Plugin'
    if (s.kind === 'offer') return s.template.name
    if (s.kind === 'goal') return s.id ? 'Goal' : 'New goal'
    if (s.kind === 'widget') return s.id ? 'On the dashboard' : 'Add to the dashboard'
    return { note: 'Note', library: 'Add', find: 'Find or do anything', nudge: 'Something to try', tabs: 'Arrange', said: 'What you said' }[s.kind]
  })
  shared()
  function keys(e: KeyboardEvent) {
    if (lock.locked || e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return
    e.preventDefault()
    if (ui.sheet?.kind === 'find') ui.close()
    else ui.show({ kind: 'find' })
  }
  $effect(() => {
    if (route.screen !== 'do' && route.screen !== 'add') return
    const { parts, query } = route
    // Replaced, so that going back does not do it again.
    history.replaceState(null, '', '#/now')
    dispatchEvent(new HashChangeEvent('hashchange'))
    if (parts[0] === 'add') void fromLink(parts[1] ?? '').then((t) => (t ? ui.show({ kind: 'offer', template: t }) : say('This link is damaged, or not for Time It')))
    else untrack(() => follow(parts, query))
  })
  $effect(() => badge(store.running.length))
  // Once a second, but only what runs and has a length is looked at.
  $effect(() => {
    void clock.second
    untrack(() => {
      const done = settle()
      // While someone watches, the alert says it. This is for coming back later.
      const last = done.at(-1)
      if (last && clock.now() - last.at > 60_000) say(`${store.tracker(last.span.tag).label} was over at ${clockText(minuteOf(last.at), store.settings.hour12)}`)
    })
  })
  $effect(() => alerts.watch())
  $effect(() => {
    void clock.second
    void alerts.list
    untrack(() => alerts.post())
  })
  $effect(() => {
    void store.version
    untrack(followHeld)
  })
  document.addEventListener('visibilitychange', () => {
    alerts.post(document.visibilityState === 'hidden')
    followHeld()
  })
  // A button on a notification, while the app was open somewhere.
  navigator.serviceWorker?.addEventListener('message', (e: MessageEvent<{ go?: string }>) => {
    if (typeof e.data?.go === 'string') location.hash = e.data.go
  })
  peers.start()
  copies.start()
  startHearing()
  void models.look().then(() => sorter.resume())
  $effect(() => {
    void store.version
    peers.changed()
  })
  $effect(() => {
    const c = store.settings.colours
    if (c === 'auto') delete document.documentElement.dataset.colours
    else document.documentElement.dataset.colours = c
  })
</script>

<svelte:window onkeydown={keys} />
{#if route.screen === 'night' && route.parts[1]}
  <Night id={route.parts[1]} />
{:else if route.screen === 'zen' && route.parts[1]}
  {#key route.parts[1]}<Zen tag={route.parts[1]} />{/key}
{:else}
  <div class="app">
    <nav aria-label="Main">
      {#each tabs as [id, name, icon] (id)}<a href="#/{id}" aria-current={(under[route.screen] ?? route.screen) === id ? 'page' : undefined}><Icon name={icon} size={22} /><span>{name}</span></a>{/each}
    </nav>
    <main>
      {#if trying}<p class="trying small"><span>A trial with your data from Nomie</span>{#if route.parts[1] !== 'nomie'}<a href="#/more/nomie">Keep it?</a>{/if}</p>{/if}
      <Screen />
    </main>
  </div>
  <LabPanel />
{/if}

{#if ui.sheet}
  {#key ui.sheet}
    <!-- Taken inside the key block. Outside, it would stay the first one, and a sheet could not open another. -->
    {const s = ui.sheet}
    <Sheet {title} onclose={() => ui.sheet === s && ui.close()}>
      {#if s.kind === 'ask'}<AskSheet ask={s} />
      {:else if s.kind === 'span'}<SpanSheet id={s.id} />
      {:else if s.kind === 'note'}<NoteSheet id={s.id} />
      {:else if s.kind === 'library'}<Library />
      {:else if s.kind === 'find'}<Palette />
      {:else if s.kind === 'plugin'}
        {const p = $derived(store.get('plugin', s.id))}
        {#if p}<PluginCard plugin={p} />{/if}
      {:else if s.kind === 'offer'}<Offered template={s.template} done={() => ui.close()} />
      {:else if s.kind === 'nudge'}<NudgeSheet id={s.id} from={s.from} />
      {:else if s.kind === 'goal'}<GoalSheet id={s.id} of={s.of} />
      {:else if s.kind === 'widget'}<WidgetSheet board={s.board} id={s.id} />
      {:else if s.kind === 'log'}<LogSheet log={s} />
      {:else if s.kind === 'noun'}<NounSheet name={s.name} />
      {:else if s.kind === 'context'}{#if s.name}<ContextSheet name={s.name} />{:else}<Contexts />{/if}
      {:else if s.kind === 'said'}<SaidSheet id={s.id} />
      {:else if s.kind === 'tabs'}<TabsSheet />
      {:else}<TrackerSheet tag={s.tag} type={s.type} down={s.down} />{/if}
    </Sheet>
  {/key}
{/if}
<!-- Only the time means only the time. -->
{#if route.screen !== 'zen'}<Toast />{/if}
{#if alerts.open}
  {#key alerts.open}
    {const a = alerts.open}
    <Ringing alert={a} />
  {/key}
{/if}
<Wants />
{#if offline.fresh && !['night', 'zen'].includes(route.screen)}<button type="button" class="fresh" onclick={() => offline.update()}>A new version is ready. Load it</button>{/if}
{#if store.failed}<div class="failed" role="alert">{store.failed}</div>{/if}

<style>
  .app {
    min-height: 100dvh;
    display: grid;
  }
  main {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: min(100%, 720px);
    min-width: 0;
    margin: 0 auto;
    padding: calc(12px + var(--safe-t)) 14px calc(var(--bar) + var(--safe-b) + 8px);
  }
  /* Room for the Lab button. */
  main > :global(:first-child) {
    padding-right: 48px;
    min-height: 40px;
  }
  .trying {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    margin: -4px 0 0;
    padding-left: 12px;
    border-radius: 10px;
    background: color-mix(in oklab, var(--yellow) 24%, var(--page));
  }
  .trying a {
    padding: 8px 0;
    font-weight: 600;
  }
  nav {
    position: fixed;
    inset: auto 0 0;
    z-index: 5;
    height: calc(var(--bar) + var(--safe-b));
    padding-bottom: var(--safe-b);
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    background: var(--card);
    border-top: 1px solid var(--line);
  }
  a {
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 1px;
    color: var(--dim);
    text-decoration: none;
    font-size: 0.74rem;
  }
  a[aria-current] {
    color: var(--ink);
    font-weight: 700;
  }
  .fresh {
    position: fixed;
    top: calc(8px + var(--safe-t));
    left: 14px;
    z-index: 6;
    min-height: 44px;
    padding: 0 16px;
    border-radius: 22px;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  .failed {
    position: fixed;
    inset: auto 12px calc(var(--bar) + var(--safe-b) + 12px);
    z-index: 30;
    padding: 12px 14px;
    border-radius: 12px;
    background: var(--warn);
    color: var(--page);
  }
  :global(html:has(dialog[open])) {
    overflow: hidden;
  }
  @media (min-width: 900px) {
    .app {
      grid-template-columns: 200px 1fr;
    }
    main {
      padding: 26px 30px 14px;
      width: min(100%, 880px);
    }
    nav {
      position: sticky;
      inset: 0 auto auto;
      height: 100dvh;
      grid-auto-flow: row;
      grid-auto-rows: 48px;
      align-content: start;
      padding: 22px 10px;
      border: 0;
      border-right: 1px solid var(--line);
    }
    a {
      grid-auto-flow: column;
      justify-content: start;
      align-items: center;
      gap: 12px;
      padding: 0 14px;
      border-radius: 12px;
      font-size: 1rem;
    }
    a[aria-current] {
      background: var(--sunk);
    }
  }
</style>
