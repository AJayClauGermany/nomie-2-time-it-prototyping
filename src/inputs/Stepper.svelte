<script lang="ts">
  import { cue } from './feedback.svelte'
  import { holdRepeat } from './gestures'
  import { bounds, round, type InputProps } from './shared'
  let { tracker, value, usual, set }: InputProps = $props()
  const b = $derived(bounds(tracker))
  const by = (d: number) => {
    const from = typeof value === 'number' ? value : (usual ?? b.min)
    // The first press takes the usual value, since that is most often the answer.
    const next = value === null && usual !== undefined ? usual : round(Math.max(b.min, from + d * b.step))
    cue(next === from && value !== null ? 'limit' : d > 0 ? 'up' : 'down')
    set(next)
  }
</script>

<div class="stepper row">
  <button type="button" class="button" aria-label="Less" {@attach holdRepeat(() => by(-1))}>−</button>
  <input
    class="num" type="text" inputmode="decimal" aria-label={tracker.label} placeholder={usual === undefined ? '–' : String(round(usual))} value={value ?? ''}
    onchange={(e) => {
      const n = Number(e.currentTarget.value.replace(',', '.'))
      set(e.currentTarget.value.trim() === '' || Number.isNaN(n) ? null : n)
    }}
  />
  <button type="button" class="button" aria-label="More" {@attach holdRepeat(() => by(1))}>+</button>
</div>

<style>
  .button {
    font-size: 1.4rem;
    width: 56px;
    padding: 0;
  }
  input {
    text-align: center;
    font-size: 1.25rem;
    font-weight: 650;
    flex: 1;
    min-width: 0;
  }
</style>
