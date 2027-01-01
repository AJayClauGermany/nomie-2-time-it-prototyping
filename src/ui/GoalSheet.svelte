<script lang="ts">
  import { untrack } from 'svelte'
  import { isClock, PERS, periods, say as sayGoal, word } from '../core/goals'
  import { newId } from '../core/id'
  import { clock as clockText, HOUR, MIN } from '../core/time'
  import type { Compare, Goal } from '../core/types'
  import { clock } from '../state/clock.svelte'
  import { targets, textOf } from '../state/sources'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import { isName } from '../state/trackers'
  import { ui } from './ui.svelte'

  /** Sets a goal, and says at once how often it would have been reached. */
  let { id, of: first }: { id?: string; of?: string } = $props()
  const old = untrack(() => (id ? store.get('goal', id) : undefined))
  const all = targets()
  let of = $state(untrack(() => old?.of ?? first ?? all.find((s) => s.of === 'sleep')?.of ?? all[0]?.of ?? 'sleep'))
  const time = $derived(!isName(of) && of[0] !== '=' && store.ix.isTime(of))
  const def = $derived(isName(of) || of[0] === '=' ? undefined : store.tracker(of))
  const number = $derived(!time && !!def && ['value', 'range', 'tick'].includes(def.type))
  const kinds = $derived<[Goal['what'], string][]>(time ? [['total', 'How long'], ['start', 'When it starts'], ['end', 'When it ends'], ['times', 'How often']] : number ? [['total', def!.type === 'range' ? 'Its value' : 'How much'], ['times', 'How often']] : [['times', of[0] === '+' ? 'How many days' : 'How often']])
  let chosen = $state<Goal['what']>(old?.what ?? 'total')
  const what = $derived(kinds.some(([k]) => k === chosen) ? chosen : kinds[0][0])
  let is = $state<Compare>(old?.is ?? 'gte')
  let per = $state<Goal['per']>(old?.per ?? 'day')
  let name = $state(old?.name ?? '')
  const unit = $derived(store.ix.unit(of))
  const scale = $derived(time && what === 'total')
  const was = old && !isClock(old) ? old.target : undefined
  const wasTime = old?.what === 'total' && was !== undefined && store.ix.isTime(old.of)
  let hours = $state<number | null>(wasTime ? Math.floor(was! / HOUR) : 7)
  let minutes = $state<number | null>(wasTime ? Math.round((was! % HOUR) / MIN) : 0)
  let count = $state<number | null>(was !== undefined && !wasTime ? was : 1)
  let at = $state(clockText(old && isClock(old) ? old.target : 23 * 60))
  const target = $derived(what === 'start' || what === 'end' ? Number(at.slice(0, 2)) * 60 + Number(at.slice(3, 5)) : scale ? (hours ?? 0) * HOUR + (minutes ?? 0) * MIN : (count ?? NaN))
  const goal = $derived<Goal>({ id: id ?? 'new', of, what, is, target, per, order: old?.order ?? 0, ...(name.trim() ? { name: name.trim() } : {}) })
  const fine = $derived(Number.isFinite(target) && target >= 0)
  const ORDER: Compare[] = ['gte', 'lte', 'eq', 'gt', 'lt']
  const over = $derived(fine ? periods(store.ix, goal, { day: 30, week: 12, month: 12 }[per], store.settings.weekStart).filter((p) => p.state === 'yes' || p.state === 'no') : [])
  const met = $derived(over.filter((p) => p.state === 'yes').length)
  const groups = $derived([...Map.groupBy(all, (x) => x.group)])

  function pick(k: Goal['what']) {
    // People say "in bed before eleven" and "at least seven hours".
    if (isClock({ what: k }) !== isClock({ what })) is = isClock({ what: k }) ? 'lt' : 'gte'
    chosen = k
  }
  function save(e: SubmitEvent) {
    e.preventDefault()
    const { id: _, order: _o, ...fields } = goal
    const undo = store.step(() => store.put('goal', id ?? newId(clock.now()), { ...fields, name: fields.name, ...(id ? {} : { order: Math.max(0, ...store.all('goal').map((g) => g.order)) + 1 }) }))
    say(id ? 'Goal changed' : 'Goal set', undo)
    ui.close()
  }
</script>

<form class="stack" onsubmit={save}>
  <label class="small dim">About<select bind:value={of}>{#if !all.some((x) => x.of === of)}<option value={of}>{textOf(of)}</option>{/if}{#each groups as [g, items] (g)}<optgroup label={g}>{#each items as x (x.of)}<option value={x.of}>{x.text}</option>{/each}</optgroup>{/each}</select></label>
  {#if kinds.length > 1}<div class="row wrap" role="radiogroup" aria-label="What about it">{#each kinds as [k, n] (k)}<button type="button" class="chip" role="radio" aria-checked={what === k} onclick={() => pick(k)}>{n}</button>{/each}</div>{/if}
  <div class="row wrap" role="radiogroup" aria-label="Compared">{#each ORDER as k (k)}<button type="button" class="chip" role="radio" aria-checked={is === k} onclick={() => (is = k)}>{word({ is, what }, k)}</button>{/each}</div>
  <div class="two">
    {#if what === 'start' || what === 'end'}<label class="small dim">Time<input type="time" bind:value={at} required /></label>
    {:else if scale}
      <label class="small dim">Hours<input type="number" min="0" step="1" inputmode="numeric" bind:value={hours} /></label>
      <label class="small dim">Minutes<input type="number" min="0" max="59" step="1" inputmode="numeric" bind:value={minutes} /></label>
    {:else}<label class="small dim">{what === 'times' ? (of[0] === '+' ? 'Days' : 'Times') : unit ? `In ${unit}` : 'Number'}<input type="number" min="0" step="any" inputmode="decimal" bind:value={count} required /></label>{/if}
  </div>
  <div class="row wrap" role="radiogroup" aria-label="How often it starts again">{#each [['day', 'Each day'], ['week', 'Each week'], ['month', 'Each month']] as const as [k, n] (k)}<button type="button" class="chip" role="radio" aria-checked={per === k} onclick={() => (per = k)}>{n}</button>{/each}</div>
  <label class="small dim">In your words, if you like<input bind:value={name} maxlength="60" placeholder="Enough sleep" /></label>
  {#if fine}<p role="status"><b>{textOf(of)}, {sayGoal(store.ix, goal, store.settings.hour12)}.</b> {#if over.length}<span class="dim num">It would have been so in {met} of the last {over.length} {PERS[per]}.</span>{/if}</p>{/if}
  <div class="row spread">
    {#if id}<button type="button" class="button small danger" onclick={() => { const undo = store.step(() => store.delete('goal', id!)); say('Goal removed', undo); ui.close() }}>Remove</button>{:else}<span></span>{/if}
    <button class="button main" disabled={!fine}>{id ? 'Save' : 'Set goal'}</button>
  </div>
</form>

<style>
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
</style>
