<script lang="ts">
  import { cue } from './feedback.svelte'
  import { amount, convert, dimensionOf, neat, unitOf, waysOf } from '../core/units'
  import { rulesOf } from '../core/worth'
  import type { InputProps } from './shared'
  let { tracker, value, usual, set }: InputProps = $props()
  let typed = $state('')
  const press = (k: string) => {
    cue('press')
    if (k === '⌫') typed = typed.slice(0, -1)
    else if (k !== '.' || !typed.includes('.')) typed = (typed + k).replace(/^0(?=\d)/, '').slice(0, 9)
    tell()
  }
  // Typed in whatever unit the packet says, kept in the one of the tracker.
  let unit = $state('')
  const OTHERS = { mass: ['g', 'oz', 'lb', 'kg'], volume: ['ml', 'floz', 'cup', 'l'], distance: ['km', 'mi', 'm'], energy: ['kcal', 'kJ'], heat: ['°C', '°F'], time: ['min', 'h'] }
  const own = $derived(tracker.unit ?? '')
  const units = $derived.by(() => {
    const d = dimensionOf(own)
    const near = d ? OTHERS[d] : []
    const pours = rulesOf(tracker).density ? (d === 'mass' ? ['ml'] : d === 'volume' ? ['g'] : []) : []
    const all = [own, ...near, ...pours, ...(tracker.sizes ?? []).map((s) => s.name), ...waysOf(tracker.same).map((s) => s.unit)].filter((u) => u && convert(1, u, own, rulesOf(tracker)) !== null)
    return all.filter((u, i) => all.findIndex((x) => unitOf(x) === unitOf(u)) === i)
  })
  function tell() {
    const n = typed === '' || typed === '.' ? null : Number(typed)
    set(n === null || !unit ? n : neat(convert(n, unit, own, rulesOf(tracker))!))
  }
</script>

<output class="num" aria-label={tracker.label}>{typed || (value ?? '')}{#if !typed && value === null}<span class="dim">{usual ?? 0}</span>{/if} <small class="dim">{unit || own}{#if unit && typeof value === 'number'}{' '}= {amount(value, own)}{/if}</small></output>
{#if units.length > 1}
  <div class="row wrap units" role="radiogroup" aria-label="Unit">{#each units as u (u)}<button type="button" class="chip" role="radio" aria-checked={(unit || own) === u} onclick={() => ((unit = u === own ? '' : u), tell())}>{amount(0, u).slice(2)}</button>{/each}</div>
{/if}
<div class="keys">
  {#each ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'] as k}
    <button type="button" class="num" aria-label={k === '⌫' ? 'Delete' : k} onclick={() => press(k)}>{k}</button>
  {/each}
</div>

<style>
  output {
    display: block;
    text-align: center;
    font-size: 2rem;
    font-weight: 700;
  }
  small {
    font-size: 1rem;
    font-weight: 400;
  }
  .keys {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 5px;
  }
  .units {
    justify-content: center;
    margin-bottom: 8px;
  }
  .keys button {
    min-height: 46px;
    border-radius: 9px;
    background: var(--sunk);
    text-align: center;
    font-size: 1.2rem;
  }
</style>
