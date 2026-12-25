<script lang="ts">
  import { cue } from './feedback.svelte'
  import type { InputProps } from './shared'
  let { tracker, value, usual, set }: InputProps = $props()
  let typed = $state('')
  const press = (k: string) => {
    cue('press')
    if (k === '⌫') typed = typed.slice(0, -1)
    else if (k !== '.' || !typed.includes('.')) typed = (typed + k).replace(/^0(?=\d)/, '').slice(0, 9)
    set(typed === '' || typed === '.' ? null : Number(typed))
  }
</script>

<output class="num" aria-label={tracker.label}>{typed || (value ?? '')}{#if !typed && value === null}<span class="dim">{usual ?? 0}</span>{/if} <small class="dim">{tracker.unit ?? ''}</small></output>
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
  button {
    min-height: 46px;
    border-radius: 9px;
    background: var(--sunk);
    text-align: center;
    font-size: 1.2rem;
  }
</style>
