<script lang="ts">
  import { cue } from './feedback.svelte'
  import type { InputProps } from './shared'
  let { tracker, value, set }: InputProps = $props()
  const n = $derived(typeof value === 'number' ? value : 0)
</script>

<div class="row">
  <button type="button" class="hit" style:--c="var(--{tracker.colour})" onclick={() => (set(n + 1), cue('up'))} aria-label="One more, {n} so far">
    <svg viewBox="0 0 {Math.max(1, Math.ceil(n / 5)) * 34} 30" style:width="{Math.max(1, Math.ceil(n / 5)) * 34}px" aria-hidden="true">
      {#each { length: n } as _, i}
        {const x = $derived(Math.floor(i / 5) * 34)}
        {#if i % 5 < 4}<path d="M{x + 6 + (i % 5) * 6} 4v22" />{:else}<path d="M{x + 1} 22L{x + 29} 8" />{/if}
      {/each}
    </svg>
    {#if !n}<span class="dim">Tap to count</span>{/if}
  </button>
  <button type="button" class="button" disabled={!n} aria-label="One less" onclick={() => (set(n > 1 ? n - 1 : null), cue('down'))}>−</button>
</div>

<style>
  .hit {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 56px;
    padding: 8px 12px;
    overflow: hidden;
    border-radius: 10px;
    background: var(--sunk);
    display: flex;
    align-items: center;
  }
  .hit:active {
    scale: 0.98;
  }
  svg {
    height: 30px;
    flex: none;
  }
  path {
    stroke: var(--c);
    stroke-width: 3;
    stroke-linecap: round;
  }
  span {
    position: absolute;
    left: 14px;
  }
</style>
