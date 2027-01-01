<script lang="ts">
  import MapView from '../charts/Map.svelte'
  import Focus from '../charts/Focus.svelte'
  import Good from '../charts/Good.svelte'
  import Ranged from '../charts/Ranged.svelte'
  import { rangeOf } from '../core/periods'
  import { notesOf, over, samplesOf, sourceOf, spansOf } from '../core/source'
  import { ago, human } from '../core/time'
  import { allTodos, check } from '../core/todos'
  import type { Widget } from '../core/types'
  import { rangeName, spentOn, usually, widgetOf } from '../core/widgets'
  import PluginCard from '../more/PluginCard.svelte'
  import { clock } from '../state/clock.svelte'
  import { goals } from '../state/goals'
  import { sourceName } from '../state/sources'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import GoalLine from './GoalLine.svelte'
  import Md from './Md.svelte'
  import NoteLine from './NoteLine.svelte'
  import Sign from './Sign.svelte'
  /** One thing on a dashboard. */
  let { w }: { w: Widget } = $props()
  const is = $derived(widgetOf(w.type))
  const ix = $derived(store.ix)
  const of = $derived(w.of ?? '')
  const range = $derived(w.range ?? 'last-7')
  const days = $derived(rangeOf(range, store.today, store.settings.weekStart))
  const s = $derived(of ? sourceOf(ix, of) : undefined)
  const adds = $derived(s?.way === 'sum' || s?.way === 'rise')
  const values = $derived(s ? [...s.days].filter(([d]) => d >= days[0] && d <= days[1]).map(([, v]) => v) : [])
  const value = $derived(s && over(s, ...days))
  const usual = $derived(w.usual && of ? usually(ix, of, range, store.settings.weekStart) : undefined)
  const mark = $derived(value === undefined || !w.line ? undefined : value > w.line.at ? w.line.above : value < w.line.at ? w.line.below : undefined)
  const about = $derived(of ? sourceName(of) : undefined)
  const title = $derived(w.type === 'text' ? '' : w.text || about?.label || is.name)
  const last = $derived(of ? Math.max(samplesOf(ix, of).at(-1)?.at ?? 0, ...spansOf(ix, of).slice(-20).map((x) => x.end ?? clock.minute)) : 0)
  const inDays = (at: number, off: number) => ix.dayOf(at, off) >= days[0] && ix.dayOf(at, off) <= days[1]
  const pins = $derived(w.type === 'map' ? (of ? notesOf(ix, of) : ix.notes).filter((n) => n.place && inDays(n.at, n.off)).map((n) => ({ id: n.id, place: n.place! })) : [])
  const todos = $derived(w.type === 'todos' ? allTodos(ix.notes).filter((t) => !t.done) : [])
  const note = $derived(w.type === 'note' ? (of ? notesOf(ix, of).at(-1) : ix.notes.findLast((n) => n.text)) : undefined)
  const spent = $derived(w.type === 'day' ? spentOn(ix, ...days) : [])
  const plugin = $derived(w.type === 'plugin' ? store.all('plugin').find((p) => p.id === w.plugin && p.on) : undefined)
  const ranged = $derived(is.range && !(w.type === 'day' && range === 'today'))
</script>

{#snippet head()}
  <h2 class="row">{#if about}<Sign of={about} size="1.1em" />{/if}<span class="cut grow">{title}</span></h2>
  {#if ranged}<p class="small dim when">{rangeName(range)}</p>{/if}
{/snippet}

{#if w.type === 'plugin' && plugin}<PluginCard {plugin} />
{:else}
  <section class="card box" aria-label={title || undefined}>
    {#if of && !['note', 'map'].includes(w.type)}<a class="top" href="#/look/{encodeURIComponent(of)}">{@render head()}</a>{:else if title}<div class="top">{@render head()}</div>{/if}
    {#if w.type === 'text'}<Md text={w.text ?? ''} />
    {:else if w.type === 'value'}
      <p class="big num">{#if mark}<i style:background="var(--{mark})"></i>{/if}{value === undefined ? '–' : s!.show(value)}</p>
      {#if mark || (adds && values.length > 1)}<p class="small dim num">{#if adds && values.length > 1}{s!.show(values.reduce((a, b) => a + b, 0) / values.length)} a day{/if}{#if mark}{adds && values.length > 1 ? ', ' : ''}{value! > w.line!.at ? 'above' : 'below'} {s!.show(w.line!.at)}{/if}</p>{/if}
      {#if usual !== undefined}<p class="small dim num">Usually {s!.show(usual)}</p>{/if}
    {:else if w.type === 'bar' || w.type === 'line'}{#if of}<Ranged {of} name={title} {range} kind={w.type} line={w.line} />{/if}
    {:else if w.type === 'minmax'}
      {#if values.length}<dl>{#each [['Lowest', Math.min(...values)], ['Average', values.reduce((a, b) => a + b, 0) / values.length], ['Highest', Math.max(...values)]] as const as [name, v] (name)}<div><dt class="small dim">{name}</dt><dd class="num">{s!.show(v)}</dd></div>{/each}</dl>{:else}<p class="dim">Nothing then.</p>{/if}
    {:else if w.type === 'last'}<p class="big num">{last ? ago(last, clock.minute) : 'Never'}</p>
    {:else if w.type === 'note'}{#if note}<p class="small dim"><a href="#/days/{ix.dayOf(note.at, note.off)}">{ago(note.at, clock.minute)}</a></p><NoteLine {note} time={false} />{:else}<p class="dim">None yet.</p>{/if}
    {:else if w.type === 'goals'}{#each goals() as g (g.id)}<GoalLine goal={g} short />{:else}<p class="dim">{#if store.settings.goals}<a href="#/goals">Set one</a>{:else}Goals are turned off.{/if}</p>{/each}
    {:else if w.type === 'day'}
      {#if spent.length}
        <div class="bar" aria-hidden="true">{#each spent as x (x.tag)}<i style:flex={x.ms} style:background="var(--{store.tracker(x.tag).colour})"></i>{/each}</div>
        <ul>{#each spent.slice(0, 6) as x (x.tag)}<li class="row"><i class="dot" style:background="var(--{store.tracker(x.tag).colour})"></i><span class="grow cut">{store.tracker(x.tag).emoji} {store.tracker(x.tag).label}</span><span class="num">{human(x.ms)}</span></li>{/each}</ul>
      {:else}<p class="dim">Nothing timed{range === 'today' ? ' yet' : ' then'}.</p>{/if}
    {:else if w.type === 'map'}{#if pins.length}<MapView {pins} height={220} label={title} />{:else}<p class="dim">Nothing with a place then.</p>{/if}
    {:else if w.type === 'todos'}
      {#each todos.slice(0, 6) as t (`${t.note.id} ${t.line} ${t.nth}`)}<label class="row todo"><input type="checkbox" checked={false} onclick={(e) => { e.preventDefault(); const undo = store.step(() => store.put('note', t.note.id, { text: check(t.note.text, t.line, t.nth) })); say(`Done: ${t.text}`, undo) }} /><span class="grow">{t.text}</span></label>{:else}<p class="dim">Nothing to do.</p>{/each}
      {#if todos.length > 6}<a class="small" href="#/more/todos">All {todos.length}</a>{/if}
    {:else if w.type === 'focus'}<Focus {range} />
    {:else if w.type === 'positivity'}<Good {range} bare />
    {:else}<p class="dim">This plugin is not here, or off.</p>{/if}
  </section>
{/if}

<style>
  .box {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 6px;
    height: 100%;
  }
  .top {
    color: inherit;
    text-decoration: none;
  }
  h2 {
    font-size: 1rem;
  }
  .when {
    margin-top: -2px;
  }
  .big {
    font-size: 1.5rem;
    font-weight: 700;
    line-height: 1.2;
  }
  .big i {
    display: inline-block;
    width: 12px;
    height: 12px;
    margin-right: 8px;
    border-radius: 50%;
  }
  dl {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 18px;
  }
  dd {
    font-weight: 600;
  }
  .bar {
    display: flex;
    gap: 2px;
    height: 12px;
  }
  .bar i {
    min-width: 2px;
    border-radius: 3px;
  }
  li {
    min-height: 30px;
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .todo {
    min-height: 44px;
  }
</style>
