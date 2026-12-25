<script lang="ts">
  import { life } from '../core/span'
  import { hms } from '../core/time'
  import type { Span, Tracker } from '../core/types'
  import { canFloat, float, pocket } from '../platform/pocket.svelte'
  import { mark, stop, togglePause } from '../state/actions'
  import { clock } from '../state/clock.svelte'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  /** Experiments for keeping a running stopwatch in reach outside the app. */
  let { span, tracker }: { span: Span; tracker: Tracker } = $props()
  const now = () => life(store.get('span', span.id) ?? span, store.ix.bySpan.get(span.id) ?? [], clock.now())
  async function lock() {
    if (pocket.on) return pocket.end()
    try {
      await pocket.start({
        title: `${tracker.emoji} ${tracker.label}`, about: tracker.ask?.lap ? 'Next track: lap' : 'Time It', life: now, usual: store.ix.usual(tracker.tag),
        ...(tracker.ask?.lap ? { lap: () => void mark(span.id, 'lap') } : {}), pause: () => togglePause(span.id), stop: () => (stop(span.id), pocket.end()),
      })
      say('Look at your lock screen')
    } catch {
      say('This browser refused to play the silent recording')
    }
  }
  async function window_() {
    try {
      const close = await float({ title: `${tracker.emoji} ${tracker.label}`, colour: '#9887ef', text: () => hms(now().active), buttons: [{ name: 'Stop', run: () => (stop(span.id), close()) }, ...(tracker.ask?.lap ? [{ name: 'Lap', run: () => void mark(span.id, 'lap') }] : [])] })
    } catch {
      say('This browser refused to open a small window')
    }
  }
</script>

{#if pocket.can || canFloat()}
  <div class="row wrap">
    {#if pocket.can}<button type="button" class="chip" aria-pressed={pocket.on} onclick={lock}>Lock screen controls</button>{/if}
    {#if canFloat()}<button type="button" class="chip" onclick={window_}>Small window</button>{/if}
    <span class="small dim">Experiments</span>
  </div>
{/if}
