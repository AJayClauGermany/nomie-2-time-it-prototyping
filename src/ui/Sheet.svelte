<script lang="ts">
  import type { Snippet } from 'svelte'
  import { drag } from '../inputs/gestures'
  import Icon from './Icon.svelte'
  /** A native modal dialog that sits at the bottom, where thumbs are, and in the middle of large screens. */
  let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props()
  let el = $state<HTMLDialogElement>()
  let pull = $state(0)
  $effect(() => {
    el?.showModal()
  })
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (Escape closes it natively) -->
<dialog
  bind:this={el} aria-label={title} {onclose} style:translate="0 {pull}px" class={{ pulled: pull > 0 }}
  onclick={(e) => {
    // `closedby` does this in Chromium and Firefox, but not in Safari yet.
    if (e.target === el) el?.close()
  }}
>
  <div class="in">
    <header {@attach drag({ start: (p) => !(p.event.target as Element).closest('button'), move: (p) => (pull = Math.max(0, p.py)), end: (p) => (p.py > 90 ? el?.close() : (pull = 0)) })}>
      <i></i>
      <h2 class="grow">{title}</h2>
      <button type="button" class="chip" aria-label="Close" onclick={() => el?.close()}><Icon name="x" size={18} /></button>
    </header>
    {@render children()}
  </div>
</dialog>

<style>
  dialog {
    position: fixed;
    inset: auto 0 0;
    width: min(100%, 560px);
    max-width: none;
    max-height: min(88dvh, 820px);
    margin: 0 auto;
    padding: 0;
    border: 0;
    border-radius: 20px 20px 0 0;
    background: var(--card);
    overscroll-behavior: contain;
    transition: translate 0.22s ease-out, display 0.22s allow-discrete, overlay 0.22s allow-discrete;
  }
  .pulled {
    transition: none;
  }
  @starting-style {
    dialog[open] {
      translate: 0 60px;
      opacity: 0.4;
    }
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.42);
  }
  .in {
    padding: 0 16px calc(18px + var(--safe-b));
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }
  header {
    position: sticky;
    top: 0;
    z-index: 3;
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 -16px;
    padding: 18px 16px 8px;
    background: var(--card);
  }
  header i {
    position: absolute;
    top: 8px;
    left: 50%;
    width: 40px;
    height: 4px;
    margin-left: -20px;
    border-radius: 2px;
    background: var(--line);
  }
  .chip {
    padding: 0 9px;
  }
  @media (min-width: 700px) {
    dialog {
      inset: 0;
      margin: auto;
      height: fit-content;
      border-radius: 20px;
    }
    header i {
      display: none;
    }
  }
</style>
