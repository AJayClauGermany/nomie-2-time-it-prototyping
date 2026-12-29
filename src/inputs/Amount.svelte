<script lang="ts" module>
  /** Whether it makes sense to say that a value of this is not exact. */
  export const canBeLoose = (t: Tracker) => ['value', 'range', 'timer'].includes(t.type)
</script>

<script lang="ts">
  import type { Tracker } from '../core/types'
  import Between from './Between.svelte'
  import { cue } from './feedback.svelte'
  import { controlFor } from './registry'
  import { isLoose, round, snap, type Answer, type InputProps } from './shared'
  /** The control of a tracker, and for what is not known exactly, a way to say so. Any control works with it, and none has to know. */
  let { tracker, value, usual, set, small = false }: Omit<InputProps, 'value' | 'set'> & {
    value: Answer
    set: (value: Answer) => void
    /**
     * One of several: the button is only a sign, and stands beside the name above. It is always there, since one that
     * came with the value would push what is below it away from under a finger.
     */
    small?: boolean
  } = $props()
  const can = $derived(canBeLoose(tracker))
  const loose = $derived(isLoose(value) ? value : null)
  const single = $derived(isLoose(value) ? value.n : value)
  /** Asked for before there is a value. Nothing is saved until an end is moved. */
  let open = $state(false)
  const on = $derived(can && (open || !!loose))
  function toggle() {
    cue('press')
    open = !on
    if (loose) set(tracker.type === 'range' ? snap(loose.n, tracker) : round(loose.n))
    else if (typeof value === 'number' && value) set({ n: value, by: true })
  }
</script>

<div class={{ small }}>
  {#if on}
    <Between {tracker} value={loose} {usual} {set} />
  {:else}
    {const View = $derived(controlFor(tracker).view)}
    <View {tracker} value={single} {usual} {set} />
  {/if}
  {#if can}
    <button type="button" class="chip small" aria-pressed={on} aria-label={small ? `${tracker.label}, not exact` : undefined} title={small ? 'Not exact' : undefined} onclick={toggle}>≈{small ? '' : ' Not exact'}</button>
  {/if}
</div>

<style>
  div {
    position: relative;
    min-width: 0;
  }
  .chip {
    display: block;
    margin: 6px 0 0 auto;
  }
  /* On the line above, for which `Questions.svelte` leaves room. */
  .small > .chip {
    position: absolute;
    right: 0;
    bottom: 100%;
    margin: 0 0 1px;
    min-height: 30px;
    padding: 0 11px;
  }
</style>
