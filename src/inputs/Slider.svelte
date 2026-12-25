<script lang="ts">
  import { bounds, type InputProps } from './shared'
  let { tracker, value, usual, set }: InputProps = $props()
  const b = $derived(bounds(tracker))
  const at = (n: number) => `${((n - b.min) / (b.max - b.min)) * 100}%`
  const shown = $derived(typeof value === 'number' ? value : (usual ?? (b.min + b.max) / 2))
</script>

<div class={["slider", { untouched: value === null }]} style:--c="var(--{tracker.colour})">
  <input
    type="range" min={b.min} max={b.max} step={b.step} value={shown} aria-label={tracker.label}
    oninput={(e) => set(Number(e.currentTarget.value))}
    onpointerup={(e) => value === null && set(Number(e.currentTarget.value))}
  />
  {#if usual !== undefined}<i style:left={at(usual)} title="Usual"></i>{/if}
</div>
<div class="row spread small dim"><span>{tracker.minLabel ?? b.min}</span><span>{tracker.maxLabel ?? b.max}</span></div>

<style>
  .slider {
    position: relative;
    padding: 0 14px;
  }
  input {
    display: block;
    width: calc(100% + 28px);
    margin: 0 -14px;
    height: 44px;
    accent-color: var(--c);
  }
  .untouched input {
    opacity: 0.45;
  }
  i {
    position: absolute;
    bottom: 2px;
    width: 0;
    border: 4px solid transparent;
    border-bottom-color: var(--dim);
    translate: -50% 0;
    pointer-events: none;
  }
</style>
