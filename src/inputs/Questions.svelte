<script lang="ts">
  import { low } from '../lang/lang'
  import { untrack } from 'svelte'
  import { show } from '../core/insights'
  import { wordFor } from '../core/stops'
  import type { Tracker } from '../core/types'
  import { lab } from '../lab/experiments.svelte'
  import type { Answers } from '../state/asks.svelte'
  import { store } from '../state/store.svelte'
  import Icon from '../ui/Icon.svelte'
  import { controlFor } from './registry'
  import Amount, { canBeLoose } from './Amount.svelte'
  import { isLoose, type Answer } from './shared'
  import { loosely } from '../core/about'

  /** Several values asked for at once: on one card, one after the other, or as gaps in a sentence. */
  let { tags, answers = $bindable(), latest = false, form = lab.pick('form'), onlast }: {
    tags: string[]
    answers: Answers
    /** Compare with the last value instead of the usual one, for sets that follow each other. */
    latest?: boolean
    form?: string
    onlast?: () => void
  } = $props()

  const trackers = $derived(tags.map((t) => store.tracker(t)))
  // Fixed while the form is open, so the marker does not move when saving something else.
  const usual = untrack(() => Object.fromEntries(tags.map((t) => [t, latest ? store.ix.last(t)?.value : startOf(t)])))
  function startOf(tag: string): number | undefined {
    const { preset } = store.tracker(tag)
    return typeof preset === 'number' ? preset : store.ix.usual(tag)
  }
  let step = $state(0)
  let gap = $state<string | null>(null)
  const OneTap = ['chips', 'faces', 'scale', 'yesno', 'select']

  const words = (t: Tracker, v: Answer) => (v === null || v === undefined ? '…' : t.type === 'yesno' ? (v ? 'yes' : 'no') : isLoose(v) ? loosely((n) => show(store.ix, t.tag, n), v.n, v.by) : typeof v === 'number' ? show(store.ix, t.tag, v) + (t.stops && wordFor(t, v) ? ` · ${wordFor(t, v)}` : '') : Array.isArray(v) ? v.join(', ') : v)
  const quick = (t: Tracker) => OneTap.includes(controlFor(t).id) && !t.many
  const set = (t: Tracker, v: Answer) => {
    answers[t.tag] = v
    if (v !== null && !isLoose(v) && form === 'steps' && quick(t)) setTimeout(() => next(), 260)
    if (v !== null && !isLoose(v) && form === 'sentence' && quick(t)) {
      const at = tags.indexOf(t.tag)
      setTimeout(() => (gap = tags.slice(at + 1).find((x) => answers[x] == null) ?? null), 260)
    }
  }
  /** Beside each name instead of under each control, where a row of buttons would only be in the way. */
  const small = $derived(form === 'card' && tags.length > 1)
  const next = () => {
    if (step < trackers.length - 1) step++
    else onlast?.()
  }
</script>

{#snippet control(t: Tracker)}
  <Amount tracker={t} value={answers[t.tag] ?? null} usual={usual[t.tag]} set={(v) => set(t, v)} {small} />
{/snippet}

{#snippet head(t: Tracker)}
  <div class={['row', 'spread', 'head', { room: small && canBeLoose(t) }]}>
    <span><span aria-hidden="true">{t.emoji}</span> <b>{t.label}</b></span>
    {#if answers[t.tag] != null}
      <button type="button" class="num dim small" onclick={() => (answers[t.tag] = null)} aria-label="Clear {t.label}">{t.type === 'text' ? '' : words(t, answers[t.tag])} <Icon name="x" size={14} /></button>
    {:else if usual[t.tag] !== undefined && t.type !== 'yesno' && t.type !== 'text' && t.type !== 'choice'}
      <span class="num dim small">{latest ? 'last' : 'usually'} {show(store.ix, t.tag, usual[t.tag]!)}</span>
    {/if}
  </div>
{/snippet}

{#if form === 'steps'}
  {const t = $derived(trackers[step])}
  <div class="steps">
    {#key step}<div class="one">{@render head(t)}{@render control(t)}</div>{/key}
    <div class="row spread">
      <button type="button" class="button small quiet" disabled={!step} onclick={() => step--}><Icon name="left" size={18} /> Back</button>
      <div class="row dots" aria-label="Question {step + 1} of {trackers.length}">{#each trackers as x, i (x.tag)}<i class={{ on: i === step, done: answers[x.tag] != null }}></i>{/each}</div>
      <button type="button" class="button small quiet" onclick={next}>{step === trackers.length - 1 ? 'Done' : answers[t.tag] == null ? 'Skip' : 'Next'} <Icon name="right" size={18} /></button>
    </div>
  </div>
{:else if form === 'sentence'}
  <p class="sentence">
    {#each trackers as t, i (t.tag)}{i ? ', ' : ''}{i === trackers.length - 1 && i ? 'and ' : ''}{i ? low(t.label) : t.label}{' '}<button type="button" class={{ open: gap === t.tag, filled: answers[t.tag] != null }} style:--c="var(--{t.colour})" onclick={() => (gap = gap === t.tag ? null : t.tag)} aria-expanded={gap === t.tag} aria-label="{t.label}: {words(t, answers[t.tag])}">{words(t, answers[t.tag])}</button>{/each}.
  </p>
  {#if gap}{#key gap}<div class="pop">{@render control(store.tracker(gap))}</div>{/key}{:else}<p class="dim small">Tap a gap to fill it. Leave out what does not matter.</p>{/if}
{:else}
  <div class="card-form">
    {#each trackers as t (t.tag)}<div class="q">{@render head(t)}{@render control(t)}</div>{/each}
  </div>
{/if}

<style>
  .head {
    min-height: 26px;
    margin-bottom: 4px;
  }
  .room {
    min-height: 32px;
    padding-right: 44px;
  }
  .head button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 0 4px 8px;
  }
  .card-form {
    display: grid;
    gap: 16px;
  }
  .q {
    min-width: 0;
  }
  .steps {
    display: grid;
    gap: 14px;
  }
  .one {
    min-height: 150px;
    display: grid;
    align-content: center;
    animation: in 0.2s ease-out;
  }
  @keyframes in {
    from {
      translate: 24px 0;
      opacity: 0;
    }
  }
  .dots i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--line);
  }
  .dots .done {
    background: var(--dim);
  }
  .dots .on {
    outline: 2px solid var(--ink);
    outline-offset: 1px;
  }
  .sentence {
    font-size: 1.3rem;
    line-height: 2;
  }
  .sentence button {
    font-weight: 700;
    min-width: 44px;
    padding: 2px 10px;
    border-radius: 9px;
    text-align: center;
    line-height: 1.5;
    background: var(--sunk);
  }
  .sentence .filled {
    background: color-mix(in oklab, var(--c) 28%, transparent);
  }
  .sentence .open {
    outline: 2px solid var(--ink);
  }
  .pop {
    padding: 14px;
    border-radius: 12px;
    border: 1px solid var(--line);
  }
</style>
