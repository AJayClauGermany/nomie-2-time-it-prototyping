<script lang="ts">
  import { toast } from '../state/toast.svelte'
  function act() {
    // Hiding it forgets what it was about.
    const { more } = toast
    toast.hide()
    more?.run()
  }
  let el = $state<HTMLElement>()
  // As a popover it lies above dialogs too. Opening it again puts it on top of one that opened since.
  $effect(() => {
    if (toast.text) {
      el?.hidePopover()
      el?.showPopover()
    } else el?.hidePopover()
  })
</script>

<div class="at" role="status" aria-live="polite" popover="manual" bind:this={el}>
  {#if toast.text}
    <!-- Pressing one of its buttons must not take the focus from the note: the toast would move, and the finger miss it. -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="toast row" onmousedown={(e) => e.preventDefault()}>
      <span class="grow">{toast.text}</span>
      {#if toast.more}<button type="button" onclick={act}>{toast.more.name}</button>{/if}
      {#if toast.undo}<button type="button" onclick={() => (toast.undo?.(), toast.hide())}>Undo</button>{/if}
    </div>
  {/if}
</div>

<style>
  .at {
    position: fixed;
    inset: auto 12px calc(var(--bar) + var(--safe-b) + 72px);
    width: auto;
    /* Browsers give popovers `fit-content`, which WebKit takes to mean all the height there is. */
    height: auto;
    align-items: start;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    overflow: visible;
    display: grid;
    justify-items: center;
    pointer-events: none;
  }
  /* Out of the way of whatever is being filled in. */
  :global(body:has(dialog[open])) .at,
  :global(body:has(.composer:is(:focus-within, :has(.under, .opts)))) .at {
    inset: calc(8px + var(--safe-t)) 12px auto;
  }
  :global(body:has(.night)) .toast {
    background: #20140f;
    color: #b98a74;
  }
  .toast {
    pointer-events: auto;
    max-width: 440px;
    min-height: 44px;
    padding: 4px 6px 4px 16px;
    border-radius: 22px;
    background: var(--ink);
    color: var(--page);
    box-shadow: 0 6px 24px rgb(0 0 0 / 0.25);
    transition: translate 0.2s, opacity 0.2s;
  }
  @starting-style {
    .toast {
      translate: 0 20px;
      opacity: 0;
    }
  }
  span {
    padding: 6px 10px 6px 0;
  }
  button + button {
    margin-left: 2px;
  }
  button {
    white-space: nowrap;
    min-height: 38px;
    padding: 0 14px;
    font-weight: 700;
    border-radius: 19px;
    background: color-mix(in oklab, var(--page) 18%, transparent);
  }
</style>
