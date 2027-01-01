<script lang="ts">
  import { untrack } from 'svelte'
  import { wayOf } from '../core/adding'
  import { show, showDay } from '../core/insights'
    import { ago } from '../core/time'
  import type { Tracker } from '../core/types'
  import { amount } from '../core/units'
  import { cue } from '../inputs/feedback.svelte'
  import { longPress } from '../inputs/gestures'
  import { pickText } from '../inputs/picks'
  import { controlFor } from '../inputs/registry'
  import type { Exact } from '../inputs/shared'
  import { write } from '../state/actions'
  import { answer } from '../state/asks.svelte'
  import { asksMore, atOnce, open, withAdds } from '../state/log'
  import { store } from '../state/store.svelte'
  import Sign from '../ui/Sign.svelte'
  import { ui } from '../ui/ui.svelte'

  /** Everything that is not a stopwatch. Double width puts the control itself on the board. */
  let { tracker, size = 1, row = false, small = false }: { tracker: Tracker; size?: 1 | 2; row?: boolean; /** One of many in a group: only a face and a name. */ small?: boolean } = $props()

  const today = $derived(store.today)
  const samples = $derived(store.ix.of(tracker.tag).filter((s) => s.day === today))
  const way = $derived(wayOf(tracker))
  const now = $derived.by(() => {
    if (tracker.type === 'form') return tracker.items?.length ? `${tracker.items.length} questions` : 'No questions yet'
    if (tracker.type === 'text') return samples.length ? `${samples.length} today` : ''
    // What has a level still has it tomorrow.
    if (!samples.length && !tracker.formula && way === 'last') {
      const s = store.ix.last(tracker.tag)
      return s ? `${show(store.ix, tracker.tag, s.value)}, ${ago(s.at, store.ix.now)}` : ''
    }
    if (!samples.length) return ''
    if (tracker.type === 'choice') return samples.at(-1)!.word?.split(' ').length === 1 ? pickText(samples.at(-1)!.word!) : (samples.at(-1)!.word ?? '')
    if (tracker.type === 'yesno') return samples.at(-1)!.value ? 'Yes' : 'No'
    if (tracker.type === 'tick') return `${amount(samples.reduce((a, s) => a + s.value, 0))} today`
    if (way === 'rise' && !store.ix.daily(tracker.tag).has(today)) return `from ${show(store.ix, tracker.tag, samples.at(-1)!.value)}`
    return showDay(store.ix, tracker.tag, today) ?? show(store.ix, tracker.tag, samples.at(-1)!.value)
  })
  const computed = $derived(tracker.formula ? showDay(store.ix, tracker.tag, today) : undefined)
  const embedded = $derived(size === 2 && !row && !small && !asksMore(tracker) && !['form', 'text', 'tick'].includes(tracker.type) && !tracker.formula && !tracker.tap)

  let value = $state<Exact>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  const usual = untrack(() => (typeof tracker.preset === 'number' ? tracker.preset : store.ix.usual(tracker.tag)))
  /** On the board there is no save button: a value that has settled is kept, and can be undone. */
  function settle(v: Exact) {
    value = v
    clearTimeout(timer)
    if (v === null) return
    timer = setTimeout(() => {
      answer({}, { [tracker.tag]: v })
      value = null
    }, 1400)
  }
  function more() {
    if (tracker.formula || ['form', 'text'].includes(tracker.type)) return ask()
    ui.show({ kind: 'log', tag: tracker.tag })
  }
  const hold = () => (cue('press'), more())
  function tap() {
    if (tracker.type === 'tick' || (tracker.tap && !tracker.formula && tracker.type !== 'form')) {
      // Logged at once, whatever could be said about it. Holding, or the message that follows, leads to the rest.
      write(withAdds(atOnce(tracker)), asksMore(tracker) ? { details: (note) => ui.show({ kind: 'log', tag: tracker.tag, note }) } : {})
      cue('up')
    } else ask()
  }
  function ask() {
    if (tracker.formula) ui.show({ kind: 'tracker', tag: tracker.tag })
    else if (asksMore(tracker)) ui.show({ kind: 'log', tag: tracker.tag })
    else ui.show({ kind: 'ask', tags: tracker.type === 'form' ? (tracker.items ?? []) : [tracker.tag], title: tracker.label, ...(tracker.type === 'form' ? { card: tracker.tag } : {}) })
  }
</script>

{#if embedded}
  {const View = $derived(controlFor(tracker).view)}
  <article class={['tile', 'wide', { settling: value !== null }]} style:--c="var(--{tracker.colour})">
    <button type="button" class="row spread title" {@attach longPress(hold)} onclick={() => ui.show({ kind: 'tracker', tag: tracker.tag })}>
      <span class="cut"><Sign of={tracker} /> <b>{tracker.label}</b></span><span class="num dim small">{now}</span>
    </button>
    <View {tracker} {value} {usual} set={settle} />
    <i class="wait"></i>
  </article>
{:else}
  <!-- Something that lasts, and was logged a moment ago, can be gone on with. -->
  {const going = $derived(open(tracker.tag))}
  <div class={['tile', { wide: size === 2 && !small, row, small: small && !row }]} style:--c="var(--{tracker.colour})">
    <button type="button" class="main" {@attach longPress(hold)} onclick={tap}>
      <span class="emoji"><Sign of={tracker} size="1.2em" /></span>
      <b class="cut">{tracker.label}</b>
      <small class="dim num cut">{computed ?? (now || ' ')}{#if going && !small}{' '}· still going{/if}</small>
    </button>
    {#if !small || row}<button type="button" class="edit" aria-label="{tracker.label}, details" onclick={() => ui.show({ kind: 'tracker', tag: tracker.tag })}><i></i><i></i><i></i></button>{/if}
  </div>
{/if}

<style>
  .tile {
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    position: relative;
    overflow: hidden;
    border-radius: var(--r);
    background: var(--card);
    box-shadow: inset 4px 0 var(--c);
    min-width: 0;
  }
  .wide {
    grid-column: span 2;
  }
  article {
    padding: 6px 14px 12px 16px;
  }
  .title {
    width: 100%;
    min-height: 40px;
  }
  .main {
    width: 100%;
    min-height: 96px;
    height: 100%;
    padding: 12px 12px 10px 16px;
    display: grid;
    align-content: space-between;
    text-align: left;
  }
  .main:active {
    background: color-mix(in oklab, var(--c) 24%, var(--card));
  }
  .emoji {
    font-size: 1.6rem;
    line-height: 1.2;
  }
  small {
    font-size: 0.86rem;
  }
  .edit {
    position: absolute;
    top: 0;
    right: 0;
    width: 44px;
    height: 40px;
    display: flex;
    gap: 3px;
    align-items: center;
    justify-content: center;
  }
  .edit i {
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: var(--dim);
  }
  .small .main {
    min-height: 84px;
    padding: 8px 6px 6px;
    justify-items: center;
    text-align: center;
  }
  .small {
    box-shadow: inset 0 3px var(--c);
    border-radius: 12px;
  }
  .small b,
  .small small {
    max-width: 100%;
    font-size: 0.8rem;
    line-height: 1.3;
  }
  .small small {
    font-size: 0.74rem;
  }
  .row .main {
    min-height: 52px;
    grid-template-columns: 38px 1fr auto;
    align-items: center;
    padding-right: 48px;
  }
  .row .edit {
    height: 52px;
  }
  .tile.row {
    display: block;
    grid-column: 1 / -1;
    border-radius: 10px;
  }
  .wait {
    position: absolute;
    left: 0;
    bottom: 0;
    height: 3px;
    width: 100%;
    background: var(--c);
    scale: 0 1;
    transform-origin: left;
  }
  .settling .wait {
    scale: 1 1;
    transition: scale 1.4s linear;
  }
</style>
