<script lang="ts">
  import { giveOfSpan } from '../core/span'
  import type { Span, Tracker } from '../core/types'
  import Between from '../inputs/Between.svelte'
  import type { Loose } from '../inputs/shared'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  /** Says that a stretch of time was not measured. When it was stays as it is; this is only about how long. */
  let { span, tracker, active }: { span: Span; tracker: Tracker; active: number } = $props()
  const by = $derived(giveOfSpan(span, active))
  /** While an end is being moved, so that not every step on the way is saved. */
  let draft = $state<Loose | null>(null)
  function put(about: true | number | undefined) {
    draft = null
    say(about ? 'Kept as not exact' : 'Kept as exact', store.step(() => store.put('span', span.id, { about })))
  }
</script>

<div class="stack tight">
  <button type="button" class="chip small" aria-pressed={!!by} onclick={() => put(by ? undefined : true)}>≈ Not exact</button>
  {#if by}<Between tracker={{ ...tracker, type: 'timer' }} value={draft ?? { n: active, by }} fixed set={(v) => (draft = v)} done={() => draft && put(draft.by)} />{/if}
</div>

<style>
  .tight {
    gap: 8px;
  }
  .chip {
    justify-self: start;
  }
</style>
