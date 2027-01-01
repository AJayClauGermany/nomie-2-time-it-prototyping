<script lang="ts">
  import { locale, low } from '../lang/lang'
  import { loosely } from '../core/about'
  import { giveOfSpan } from '../core/span'
  import { effect as effectOf, isDue } from '../core/nudges'
  import { tooLong } from '../core/insights'
  import { clock as clockText, dayOf, daysBetween, human, HOUR, minuteOf, turnMinutes } from '../core/time'
  import type { Tile as TileRow } from '../core/types'
  import { load, save } from '../platform/local'
  import { lab } from '../lab/experiments.svelte'
  import Composer from '../now/Composer.svelte'
  import Sorted from '../now/Sorted.svelte'
  import Tile from '../now/Tile.svelte'
  import TimerTile from '../now/TimerTile.svelte'
  import { forget, start, stop, write } from '../state/actions'
  import { askAfter } from '../core/contexts'
  import { contextOf, daysText, editContext, going, habit, note, signOf } from '../state/contexts'
  import { asks, answer } from '../state/asks.svelte'
  import { clock } from '../state/clock.svelte'
  import { route, go } from '../state/route.svelte'
  import { store } from '../state/store.svelte'
  import { editGroup, isName, signFor, tilesOf } from '../state/trackers'
  import NameTile from '../now/NameTile.svelte'
  import { isTime } from '../core/tabs'
  import { tabs } from '../state/tabs.svelte'
  import { token } from '../core/text'
  import { goals } from '../state/goals'
  import { exportPlain } from '../platform/files'
  import { copies } from '../state/copies.svelte'
  import { awards } from '../core/streaks'
  import GoalLine from '../ui/GoalLine.svelte'
  import Icon from '../ui/Icon.svelte'
  import ContextStrip from '../ui/ContextStrip.svelte'
  import Stream from '../ui/Stream.svelte'
  import { ui } from '../ui/ui.svelte'

  const today = $derived(store.today)
  /** On this device only, since a phone has less room. */
  let goalsShut = $state(load('goals-shut', false))
  const shut = (v: boolean) => (save('goals-shut', v), (goalsShut = v))
  // A link can open a tab, such as a shortcut on a phone's home screen.
  $effect(() => {
    const id = route.query.get('board')
    if (id && store.boards.some((b) => b.id === id)) {
      tabs.pick(id)
      history.replaceState(null, '', '#/now')
    }
  })
  const board = $derived(tabs.current)
  const several = $derived(tabs.list.length > 1)
  const timely = (hours: typeof board.hours) => !!hours && isTime({ hours }, minuteOf(clock.minute), new Date(clock.minute).getDay())
  const layout = $derived(lab.pick('board'))
  const tiles = $derived.by(() => {
    const list = tilesOf(board)
    const have = new Set(list.map((t) => t.tag))
    // Something that runs is always in sight, even if it was started elsewhere.
    const extra: TileRow[] = [...new Set(store.running.map((s) => s.tag))].filter((t) => !have.has(t)).map((tag) => ({ tag, size: 2 }))
    return [...extra, ...list].filter((t) => ((store.byTag.has(t.tag) || isName(t.tag)) && !tabs.hidden.has(t.tag)) || store.running.some((s) => s.tag === t.tag))
  })
  /** Makes room while something goes on, such as work on holiday. */
  const away = $derived(board.tiles.filter((t) => store.byTag.has(t.tag) && tabs.hidden.has(t.tag) && !tiles.includes(t)))
  let showAway = $state(false)
  const groups = $derived([...new Set(tiles.map((t) => t.group).filter((g) => g !== undefined))])
  const isTimer = (tag: string) => !isName(tag) && store.tracker(tag).type === 'timer'

  /** For the layout with one big timer: what runs, or what usually starts around now. */
  const focus = $derived.by(() => {
    const timers = tiles.filter((t) => isTimer(t.tag))
    const live = timers.find((t) => store.running.some((s) => s.tag === t.tag))
    if (live) return live.tag
    const now = minuteOf(clock.minute)
    const away = (tag: string) => {
      const s = [...store.ix.clockTimes(tag, 'start').values()].slice(-14)
      return s.length ? s.filter((m) => Math.abs(turnMinutes(m, now)) < 60).length / 14 : 0
    }
    return timers.toSorted((a, b) => away(b.tag) - away(a.tag))[0]?.tag
  })

  const due = $derived(store.all('nudge').filter((n) => isDue(n, store.ix)))
  const did = (id: string, what: 'did' | 'skip') => store.put('nudge', id, { log: { ...store.get('nudge', id)!.log, [today]: what } })
  const forgotten = $derived(store.running.filter((s) => clock.minute - s.start > tooLong(store.ix, s.tag)))
  /** Going on until further notice, for longer than it usually does. */
  const still = $derived(going().filter((e) => e.last === undefined && today >= askAfter(e, habit(e.name).length, contextOf(e.name).still)))
  const later = $derived(asks.waiting.filter((w) => w.mark === 'end' && !(lab.pick('stop') === 'inline' && tiles.some((t) => t.tag === w.tracker.tag))))
  const theme = $derived(store.all('theme').find((t) => t.from <= today && today <= t.until))
  const earned = $derived(store.settings.streaks ? awards(store.ix).filter((a) => a.day === today) : [])
  // A phone that only sends was prepared elsewhere.
  const fresh = $derived(store.way !== 'send' && store.ix.spans.length === 0 && store.ix.notes.length === 0)
  const long = (day: string) => new Date(`${day}T12:00`).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
  /** At one in the morning, the calendar and the person disagree about what day it is. */
  const late = $derived(dayOf(clock.minute, undefined, 0) !== today)
  const usualEnd = (tag: string, from: number) => from + (store.ix.usual(tag) ?? 8 * HOUR)
</script>

<header class="row spread top">
  <div class="grow">
    <h1 class="today">{long(today)}</h1>
    {#if late}<p class="small dim">Past midnight. A new day begins {store.settings.bySleep ? 'after you sleep' : `at ${store.settings.dayStart}:00`}</p>{/if}
    {#if theme}<a class="small" href="#/theme">{theme.name}</a>{/if}
  </div>
  <button type="button" class="button small new" onclick={() => ui.show({ kind: 'library' })}><Icon name="plus" size={18} /> Add</button>
</header>

{#snippet one(t: TileRow, small = false)}
  {#if isName(t.tag)}<NameTile tag={t.tag} size={t.size} row={layout === 'list'} {small} />{:else if isTimer(t.tag)}<TimerTile tracker={store.tracker(t.tag)} row={layout === 'list'} />{:else}<Tile tracker={store.tracker(t.tag)} size={t.size} row={layout === 'list'} {small} />{/if}
{/snippet}

{#if !fresh}<ContextStrip />{/if}

{#if several}
  <div class="scroll tabs" role="group" aria-label="Tabs">
    {#each tabs.list as b (b.id)}<button type="button" class="chip" aria-pressed={b.id === board.id} onclick={() => tabs.pick(b.id)}>{b.name}{#if b.id !== board.id && timely(b.hours)}<i class="now"></i><span class="sr">, it is time for it</span>{/if}</button>{/each}
  </div>
{/if}

{#if fresh}
  <section class="card stack">
    <h2>Start with tonight</h2>
    <p>Everybody sleeps, so that is all there is for now. Press <b>Start</b> when you go to bed and put the phone away. Press <b>Stop</b> when you get up. It keeps counting while the app is closed.</p>
    <p class="dim small">Everything stays on this device. After three nights there is something to see.</p>
    <div class="row wrap"><a class="button small" href="#/lab">Fill with made-up data</a></div>
  </section>
{/if}

{#if copies.due}
  <section class="card stack nudge">
    <p><b>{copies.last ? `The last copy is ${copies.days} days old.` : 'There is no copy of this yet.'}</b> Everything is only in this browser, which can lose it.</p>
    <div class="row wrap">
      <button type="button" class="button small main" onclick={() => exportPlain()}>Save a copy</button>
      <button type="button" class="button small" onclick={() => copies.later()}>Next week</button>
      <a class="button small quiet" href="#/more/data">Change</a>
    </div>
  </section>
{/if}

{#each due as n (n.id)}
  {const e = $derived(effectOf(n, store.ix))}
  <section class="card stack nudge">
    <p><b>{n.text}</b>{#if e.taken}<br /><span class="dim small">You took this up {e.taken} of {e.offered} times</span>{/if}</p>
    <div class="row wrap">
      <button type="button" class="button small main" onclick={() => (did(n.id, 'did'), n.tag && (isTimer(n.tag) ? start(n.tag) : write(token(n.tag))))}>{n.tag ? (isTimer(n.tag) ? `Start ${low(store.tracker(n.tag).label)}` : `Log ${low(store.tracker(n.tag).label)}`) : 'Did it'}</button>
      <button type="button" class="button small" onclick={() => did(n.id, 'skip')}>Not today</button>
      <a class="button small quiet" href="#/theme">Change</a>
    </div>
  </section>
{/each}

{#each forgotten as s (s.id)}
  {const t = $derived(store.tracker(s.tag))}
  {const guess = $derived(usualEnd(s.tag, s.start))}
  <section class="card stack nudge">
    <p><b>{t.label} has been running for {human(clock.minute - s.start)}.</b> Did you forget to stop it?</p>
    <div class="row wrap">
      <button type="button" class="button small main" onclick={() => stop(s.id, { at: Math.min(guess, clock.now()) })}>It ended {clockText(minuteOf(guess), store.settings.hour12)}</button>
      <button type="button" class="button small" onclick={() => ui.show({ kind: 'span', id: s.id })}>Another time</button>
      <button type="button" class="button small" onclick={() => forget('span', s.id)}>Never happened</button>
    </div>
  </section>
{/each}

{#each still as e (e.name)}
  <section class="card stack nudge">
    <p><b>{signOf(contextOf(e.name))} {contextOf(e.name).label}: does it still go on?</b> It has been {daysText(daysBetween(e.first, today) + 1)}.</p>
    <div class="row wrap">
      <button type="button" class="button small main" onclick={() => editContext(e.name, { still: today })}>Still going on</button>
      <button type="button" class="button small" onclick={() => note(e.name, 'end')}>It is over</button>
      <button type="button" class="button small" onclick={() => ui.show({ kind: 'context', name: e.name })}>It ended earlier</button>
    </div>
  </section>
{/each}

{#if later.length}
  <section class="card">
    <h2 class="sr">Open questions</h2>
    {#each later as w (w.span.id)}
      <div class="row wait">
        <button type="button" class="grow" onclick={() => ui.show({ kind: 'ask', tags: w.tags, title: `How was ${low(w.tracker.label)}?`, span: w.span.id, mark: 'end' })}>
          <span aria-hidden="true">{w.tracker.emoji}</span> <b>How was {low(w.tracker.label)}?</b> <span class="dim small num">{loosely(human, w.span.end! - w.span.start, giveOfSpan(w.span, w.span.end! - w.span.start))}</span>
        </button>
        <button type="button" class="chip" aria-label="Skip" onclick={() => answer({ span: w.span.id, mark: 'end' }, {})}><Icon name="x" size={16} /></button>
      </div>
    {/each}
  </section>
{/if}

<Sorted />

{#if goals().length}
  <details class="card goals" open={!goalsShut} ontoggle={(e) => shut(!e.currentTarget.open)}>
    <summary><h2>Goals</h2></summary>
    {#each goals() as g (g.id)}<GoalLine goal={g} short />{/each}
    <a class="small" href="#/goals">How it went before</a>
  </details>
{/if}
{#if earned.length && !fresh}<a class="card award" href="#/streaks">{#each earned as a (a.id)}<span>{a.emoji} <b>{a.name}</b></span>{/each}</a>{/if}

{#if layout === 'focus' && focus}
  <TimerTile tracker={store.tracker(focus)} big />
  <div class="strip">
    {#each tiles.filter((t) => t.tag !== focus) as t (t.tag)}
      <div class={{ timer: !isName(t.tag) && isTimer(t.tag) }}>{#if isName(t.tag)}<NameTile tag={t.tag} />{:else if isTimer(t.tag)}<TimerTile tracker={store.tracker(t.tag)} />{:else}<Tile tracker={store.tracker(t.tag)} />{/if}</div>
    {/each}
    <button type="button" class="add" onclick={() => ui.show({ kind: 'library' })}><Icon name="plus" /><span><b>Add something to track</b><br /><span class="small dim">A stopwatch, a countdown, mood, coffee, …</span></span></button>
  </div>
{:else}
  <div class={['board', layout]}>
    {#each tiles.filter((t) => t.group === undefined) as t (t.tag)}{@render one(t)}{/each}
    {#each groups as g (g)}
      {const look = $derived(board.groups?.[g])}
      {const list = $derived(tiles.filter((t) => t.group === g))}
      <section class="group" aria-label={g}>
        <button type="button" class="head row" aria-expanded={!look?.closed} onclick={() => editGroup(g, { closed: !look?.closed || undefined }, board.id)}><h2 class="cut">{g}</h2><Icon name={look?.closed ? 'right' : 'down'} size={18} />{#if look?.closed}<span class="small dim cut">{list.map((t) => signFor(t.tag).emoji).join(' ')}</span>{/if}</button>
        <!-- What runs stays in sight. -->
        {const seen = $derived(look?.closed ? list.filter((t) => store.running.some((s) => s.tag === t.tag)) : list)}
        {#if seen.length}<div class={['board', layout, { small: look?.small && layout !== 'list' }]}>{#each seen as t (t.tag)}{@render one(t, look?.small)}{/each}</div>{/if}
      </section>
    {/each}
    <button type="button" class="add" onclick={() => ui.show({ kind: 'library' })}><Icon name="plus" /><span><b>Add something to track</b><br /><span class="small dim">A stopwatch, a countdown, mood, coffee, …</span></span></button>
  </div>
{/if}
{#if away.length || tabs.away.length}
  <section class="stack away" aria-label="Put away">
    <button type="button" class="row head" aria-expanded={showAway} onclick={() => (showAway = !showAway)}><Icon name={showAway ? 'down' : 'right'} size={18} /><span>Put away for now</span><span class="dim small cut">{[...away.map((t) => store.tracker(t.tag).emoji), ...tabs.away.map((b) => b.name)].join(' ')}</span></button>
    {#if showAway}
      {#if tabs.away.length}<div class="row wrap">{#each tabs.away as b (b.id)}<button type="button" class="chip" onclick={() => tabs.pick(b.id)}>{b.name}</button>{/each}</div>{/if}
      {#if away.length}<div class={['board', layout]}>{#each away as t (t.tag)}{@render one(t)}{/each}</div>{/if}
    {/if}
  </section>
{/if}
{#if !fresh}<button type="button" class="button small quiet arrange" onclick={() => ui.show({ kind: 'tabs' })}><Icon name="more" size={16} /> Arrange: tabs, groups, sizes</button>{/if}

{#if !fresh}
  <section>
    <div class="row spread"><h2>Today so far</h2><button type="button" class="button small quiet" onclick={() => go(`days/${today}`)}>All days</button></div>
    <Stream day={today} />
  </section>
{/if}

<div class="dock"><Composer /></div>

<style>
  /* "Donnerstag," is as wide as it gets, and may not be torn apart. */
  .today {
    min-width: min-content;
    overflow-wrap: normal;
  }
  .goals summary {
    min-height: 32px;
    cursor: pointer;
  }
  .goals h2 {
    display: inline;
  }
  .award {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    color: inherit;
    text-decoration: none;
  }
  .top {
    min-height: 44px;
  }
  .board {
    display: grid;
    gap: 10px;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    grid-auto-flow: dense;
  }
  .board.list {
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .group {
    grid-column: 1 / -1;
    display: grid;
    gap: 6px;
    min-width: 0;
  }
  .head {
    min-height: 40px;
    color: inherit;
  }
  .board.small {
    grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
    gap: 8px;
  }
  .now {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent);
  }
  .arrange {
    justify-self: start;
    align-self: start;
  }
  .away {
    gap: 8px;
  }
  .new {
    background: var(--accent);
    color: var(--on-accent);
    /* Room for the button of the Lab, which is not part of the app. */
    margin-right: 52px;
  }
  .add {
    grid-column: 1 / -1;
    min-height: 72px;
    padding: 12px 16px;
    border-radius: var(--r);
    border: 2px dashed var(--line);
    display: flex;
    gap: 12px;
    align-items: center;
  }
  .strip {
    display: flex;
    gap: 10px;
    overflow-x: auto;
    scrollbar-width: none;
    margin: 0 -14px;
    padding: 0 14px;
    scroll-snap-type: x proximity;
    align-items: flex-start;
  }
  .strip > * {
    flex: 0 0 150px;
    scroll-snap-align: start;
    scroll-margin: 14px;
  }
  .strip > .timer,
  .strip > .add {
    flex-basis: 300px;
  }
  .nudge {
    border: 1.5px solid var(--accent);
    gap: 10px;
  }
  .wait {
    min-height: 44px;
  }
  .wait .grow {
    min-height: 44px;
  }
  .dock {
    position: sticky;
    bottom: calc(var(--bar) + var(--safe-b) + 8px);
    z-index: 4;
    margin-top: auto;
    padding-top: 6px;
    background: linear-gradient(transparent, var(--page) 34%);
  }
  @media (min-width: 900px) {
    .dock {
      bottom: 14px;
    }
  }
</style>
