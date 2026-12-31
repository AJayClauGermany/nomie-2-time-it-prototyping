<script lang="ts">
  import { cue } from './feedback.svelte'
  import { holdRepeat } from './gestures'
  import { readValue } from '../core/text'
  import { counted, dimensionOf, isMeasure, neat, unitOf, waysOf } from '../core/units'
  import { unitFor, worth } from '../core/worth'
  import { meaning } from '../state/log'
  import { bounds, round, type InputProps } from './shared'
  let { tracker, value, usual, set }: InputProps = $props()
  const b = $derived(bounds(tracker))
  let said = $state<(ReturnType<typeof meaning> & { typed: string }) | undefined>()
  const example = $derived({ mass: unitOf(tracker.unit ?? '') === 'oz' ? '50g' : '2oz', volume: unitOf(tracker.unit ?? '') === 'floz' ? '250ml' : '12oz', distance: '2mi', energy: '400kJ', heat: '100°F', time: '1h' }[dimensionOf(tracker.unit ?? '') ?? 'mass'])
  /** What stands on its packet can be typed in any of these ways. */
  const ways = $derived(tracker.unit ? [] : waysOf(tracker.same).filter((s) => s.unit !== unitFor(tracker)).map((s) => counted(neat(s.n), s.unit)))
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
      const typed = e.currentTarget.value.trim()
      const v = readValue(typed)
      const n = v.kind !== 'none' && v.kind !== 'between' && v.kind !== 'clock' && !(v.kind === 'word' && tracker.type === 'tick') ? worth(v, typed, tracker) : null
      said = meaning(typed, tracker) && { ...meaning(typed, tracker)!, typed }
      set(n === null ? null : round(neat(n)))
      // The same number again would leave what was typed standing.
      e.currentTarget.value = n === null ? '' : String(round(neat(n)))
    }}
  />
  <button type="button" class="button" aria-label="More" {@attach holdRepeat(() => by(1))}>+</button>
</div>
{#if said?.text}<p class={['small', said.ok ? 'dim' : 'warn']} role="status">{said.ok ? `${said.typed} ${said.text}` : said.text}</p>
{:else if tracker.unit && isMeasure(tracker.unit)}<p class="small dim">In {tracker.unit}. Another unit is fine too, like {example}</p>
{:else if ways.length}<p class="small dim">{unitFor(tracker) ? `In ${counted(2, unitFor(tracker)!).slice(2)}. ` : ''}Another way is fine too, like {ways.join(' or ')}</p>{/if}

<style>
  p {
    text-align: center;
    margin-top: 4px;
  }
  .warn {
    color: var(--warn);
  }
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
