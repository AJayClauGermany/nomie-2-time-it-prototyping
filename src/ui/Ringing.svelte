<script lang="ts">
  import { low } from '../lang/lang'
  import type { Alert } from '../core/alerts'
  import { MIN } from '../core/time'
  import { aimIn } from '../state/actions'
  import { alerts } from '../state/alerts.svelte'
  import { begin, finish } from '../state/asks.svelte'
  import { go } from '../state/route.svelte'
  import { store } from '../state/store.svelte'
  import Icon from './Icon.svelte'
  import { ui } from './ui.svelte'
  /** Something is up. Stays until it is seen, because nobody is looking when it comes. */
  let { alert }: { alert: Alert } = $props()
  const span = $derived(alert.span ? store.get('span', alert.span) : undefined)
  const runs = $derived(alert.runs && span?.end === undefined ? span : undefined)
  const next = $derived(alert.next && !store.running.some((s) => s.tag === alert.next) ? store.byTag.get(alert.next) : undefined)
  let el = $state<HTMLElement>()
  $effect(() => el?.showPopover())
  // Stopped somewhere else, on the lock screen for example.
  $effect(() => {
    if (alert.runs && alert.span && !runs) alerts.seen()
  })
  const then = (work: () => void) => {
    work()
    alerts.seen()
  }
</script>

<div class="at" role="alertdialog" aria-labelledby="ring-title" aria-describedby="ring-body" popover="manual" bind:this={el}>
  <div class="in stack">
    <div class="row">
      <div class="grow"><b id="ring-title">{alert.title}</b><p class="small" id="ring-body">{alert.body}</p></div>
      <button type="button" class="x" aria-label="Seen" onclick={() => alerts.seen()}><Icon name="x" size={18} /></button>
    </div>
    {#if runs || next || alert.kind === 'nudge'}
      <div class="row wrap">
        {#if runs}<button type="button" class="main" onclick={() => then(() => finish(runs))}>{alert.wake ? 'I’m up' : 'Stop'}</button>{/if}
        {#if next}<button type="button" onclick={() => then(() => (runs && finish(runs), begin(next.tag)))}>Start {low(next.label)}</button>{/if}
        {#if runs && alert.kind === 'aim'}<button type="button" onclick={() => then(() => (aimIn(runs, 5 * MIN), alerts.arm(alert.wake)))}>5 more minutes</button>{/if}
        {#if runs && alert.kind === 'long'}<button type="button" onclick={() => then(() => ui.show({ kind: 'span', id: runs.id }))}>It ended earlier</button>{/if}
        {#if alert.kind === 'nudge'}<button type="button" class="main" onclick={() => then(() => go('now'))}>Show me</button>{/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .at {
    position: fixed;
    inset: calc(8px + var(--safe-t)) 10px auto;
    width: auto;
    height: auto;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    overflow: visible;
    display: grid;
    justify-items: center;
  }
  :global(body:has(.night)) .in {
    --ink: #20140f;
    --page: #d79a78;
  }
  .in {
    width: min(100%, 460px);
    gap: 10px;
    padding: 14px 8px 14px 18px;
    border-radius: 22px;
    background: var(--ink);
    color: var(--page);
    box-shadow: 0 10px 40px rgb(0 0 0 / 0.35);
    transition: translate 0.25s, opacity 0.25s;
  }
  @starting-style {
    .in {
      translate: 0 -30px;
      opacity: 0;
    }
  }
  p {
    opacity: 0.8;
  }
  .wrap button {
    min-height: 44px;
    padding: 0 16px;
    border-radius: 22px;
    font-weight: 600;
    background: color-mix(in oklab, var(--page) 18%, transparent);
  }
  .wrap .main {
    background: var(--page);
    color: var(--ink);
  }
  .x {
    align-self: start;
    width: 44px;
    height: 44px;
    display: grid;
    place-items: center;
  }
</style>
