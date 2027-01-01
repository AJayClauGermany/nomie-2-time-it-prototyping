<script lang="ts">
  import { amountOf, isClock, isUpper, progress, row, say, type State } from '../core/goals'
  import { dayName } from '../charts/charts'
  import type { Goal } from '../core/types'
  import { last } from '../state/goals'
  import { sourceName } from '../state/sources'
  import { store } from '../state/store.svelte'
  import Sign from './Sign.svelte'
  import { ui } from './ui.svelte'
  /** One goal: how it stands now, and how it went before. Signs say the same as the colours. */
  let { goal, short = false }: { goal: Goal; /** Only how it stands. */ short?: boolean } = $props()
  const ix = $derived(store.ix)
  const h12 = $derived(store.settings.hour12)
  const is = $derived(sourceName(goal.of))
  const before = $derived(last(goal, short ? 1 : 14))
  const p = $derived(before.at(-1)!)
  const upper = $derived(isUpper(goal.is))
  const share = $derived(progress(goal, p))
  const rows = $derived(!short && store.settings.streaks ? row(last(goal, 400)) : undefined)
  const SIGN: Record<State, string> = { yes: '✓', no: '–', open: '', none: '' }
  const WORDS: Record<State, string> = { yes: 'Reached', no: 'Not this time', open: 'Still open', none: 'Nothing known' }
  const words = $derived(p.state === 'open' && upper && p.value !== undefined ? 'So far so good' : p.state === 'no' && isClock(goal) ? (upper ? 'Too late' : goal.is === 'eq' ? 'Another time' : 'Too early') : p.state === 'no' && upper ? 'Went over' : WORDS[p.state])
  const have = $derived(p.value === undefined ? undefined : amountOf(ix, goal, p.value, h12))
</script>

<button type="button" class={['goal', { short }]} style:--c="var(--{p.state === 'no' && upper ? 'orange' : p.state === 'yes' ? 'green' : 'accent'})" onclick={() => ui.show({ kind: 'goal', id: goal.id })}>
  <span class="row"><Sign of={is} size="1.2em" /><b class="grow cut">{goal.name || is.label}</b><span class="small num">{#if p.state === 'yes'}<span aria-hidden="true">✓ </span>{/if}{words}</span></span>
  <span class="small dim num">{goal.name ? `${is.label}: ` : ''}{say(ix, goal, h12)}{#if have !== undefined}<span class="have">, {have} {isClock(goal) ? '' : 'so far'}</span>{/if}</span>
  {#if !isClock(goal)}<span class="track" aria-hidden="true"><i style:width="{share * 100}%"></i></span>{/if}
  {#if !short}
    <span class="past">
      {#each before as x (x.from)}<i class={[x.state, { now: x === p, apart: x.apart }]} title="{dayName(x.from)}: {WORDS[x.state]}{x.apart ? ', kept apart' : ''}">{SIGN[x.state]}</i>{/each}
      <span class="sr">{before.filter((x) => x.state === 'yes').length} of the last {before.length} reached</span>
    </span>
    {#if rows && rows.best > 1}<span class="small dim num">{rows.now > 1 ? `🔥 ${rows.now} in a row` : ''}{rows.now > 1 && rows.best > rows.now ? ', ' : ''}{rows.best > rows.now ? `${rows.now > 1 ? 'at' : 'At'} most ${rows.best}${rows.now > 1 ? '' : ' in a row'}` : ''}</span>{/if}
  {/if}
</button>

<style>
  .goal {
    display: grid;
    gap: 6px;
    width: 100%;
    padding: 14px;
    border-radius: var(--r);
    background: var(--card);
    text-align: left;
  }
  .short {
    padding: 6px 0;
    border-radius: 0;
  }
  .track {
    height: 8px;
    border-radius: 4px;
    background: var(--sunk);
    overflow: hidden;
  }
  .track i {
    display: block;
    height: 100%;
    border-radius: 4px;
    background: var(--c);
  }
  .past {
    display: flex;
    gap: 3px;
  }
  .past i {
    flex: 1;
    max-width: 24px;
    height: 24px;
    display: grid;
    place-items: center;
    border-radius: 6px;
    font-style: normal;
    font-size: 0.8rem;
    font-weight: 700;
    background: var(--sunk);
    color: var(--dim);
  }
  .past .yes {
    background: color-mix(in oklab, var(--green) 45%, var(--card));
    color: var(--ink);
  }
  .past .none,
  .past .open {
    background: none;
    border: 1px dashed var(--line);
  }
  .past .apart {
    opacity: 0.45;
  }
  .past .now {
    outline: 2px solid var(--ink);
    outline-offset: -2px;
  }
</style>
