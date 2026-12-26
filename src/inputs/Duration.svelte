<script lang="ts">
  import { HOUR, MIN, parseLength } from '../core/time'
  import { cue } from './feedback.svelte'
  import { holdRepeat } from './gestures'
  import type { InputProps } from './shared'
  /** How long something took, for when it was not measured. In milliseconds, like every length. */
  let { tracker, value, usual, set }: InputProps = $props()
  const STEP = 5 * MIN
  const show = (ms: number) => `${Math.floor(ms / HOUR)}:${String(Math.round((ms % HOUR) / MIN) % 60).padStart(2, '0')}`
  const near = $derived(usual === undefined ? undefined : Math.round(usual / STEP) * STEP)
  const by = (d: number) => {
    const from = typeof value === 'number' ? value : (near ?? 0)
    const next = value === null && near ? near : Math.max(STEP, (d > 0 ? Math.floor(from / STEP + 1e-9) : Math.ceil(from / STEP - 1e-9)) * STEP + d * STEP)
    cue(d > 0 ? 'up' : 'down')
    set(next)
  }
  function typed(text: string) {
    const s = text.trim()
    // "8" is hours for a night and minutes for a walk. What it was taken for is shown right away.
    if (/^\d+([.,]\d+)?$/.test(s)) return Number(s.replace(',', '.')) * (Number(s) <= 14 && (near ?? 0) > 2 * HOUR ? HOUR : MIN)
    return parseLength(s)
  }
</script>

<div class="row">
  <button type="button" class="button" aria-label="Less" {@attach holdRepeat(() => by(-1))}>−</button>
  <input
    class="num" type="text" aria-label="{tracker.label}, hours and minutes" placeholder={near ? show(near) : '0:00'} value={typeof value === 'number' ? show(value) : ''}
    onchange={(e) => {
      const ms = typed(e.currentTarget.value)
      set(ms || null)
      e.currentTarget.value = ms ? show(ms) : ''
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
