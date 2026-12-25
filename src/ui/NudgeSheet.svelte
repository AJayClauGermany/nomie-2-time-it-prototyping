<script lang="ts">
  import { untrack } from 'svelte'
  import { newId } from '../core/id'
  import { clock as clockText } from '../core/time'
  import type { Nudge } from '../core/types'
  import { clock } from '../state/clock.svelte'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import { ui } from './ui.svelte'
  let { id, from }: { id?: string; from?: Record<string, unknown> } = $props()
  const old = untrack(() => (id ? store.get('nudge', id) : (from as Partial<Nudge> | undefined)))
  let text = $state(old?.text ?? '')
  let kind = $state<'clock' | 'after' | 'before'>(old?.when?.kind ?? 'clock')
  let time = $state(clockText(old?.when?.kind === 'clock' ? old.when.minute : 21 * 60))
  let whenTag = $state(old?.when && old.when.kind !== 'clock' ? old.when.tag : 'sleep')
  let tag = $state(old?.tag ?? '')
  let watch = $state(old?.watch ? `${old.watch.tag}:${old.watch.measure}` : 'sleep:total')
  const timers = $derived(store.trackers.filter((t) => t.type === 'timer'))
  const minute = $derived(Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)))
  function save(e: SubmitEvent) {
    e.preventDefault()
    const [t, measure] = watch.split(':')
    const fields = {
      text: text.trim(), when: kind === 'clock' ? { kind, minute } : { kind, tag: whenTag }, tag: tag || undefined,
      watch: t ? { tag: t, measure: measure as 'total' | 'start' | 'end' } : undefined,
    }
    if (id) store.put('nudge', id, fields)
    else {
      const undo = store.step(() => store.put('nudge', newId(clock.now()), { ...fields, since: clock.now(), log: {} }))
      say('Added', undo)
    }
    ui.close()
  }
</script>

<form class="stack" onsubmit={save}>
  <label class="small dim">What will you try?<input bind:value={text} required maxlength="90" placeholder="Phone stays in the kitchen" /></label>
  <div class="row wrap" role="radiogroup" aria-label="When">
    {#each [['clock', 'At a time'], ['before', 'Before something'], ['after', 'After something']] as const as [k, n] (k)}<button type="button" class="chip" role="radio" aria-checked={kind === k} onclick={() => (kind = k)}>{n}</button>{/each}
  </div>
  {#if kind === 'clock'}<label class="small dim">Around<input type="time" bind:value={time} required /></label>
  {:else}<label class="small dim">Which?<select bind:value={whenTag}>{#each timers as t (t.tag)}<option value={t.tag}>{t.label}</option>{/each}</select></label>{/if}
  <label class="small dim">Offer to log<select bind:value={tag}><option value="">Nothing</option>{#each store.trackers.filter((t) => t.type === 'timer' || t.type === 'tick') as t (t.tag)}<option value={t.tag}>{t.label}</option>{/each}</select></label>
  <label class="small dim">What should it change?
    <select bind:value={watch}>
      <option value="">Nothing I measure</option>
      {#each timers as t (t.tag)}<option value="{t.tag}:total">How long: {t.label}</option><option value="{t.tag}:start">Start of: {t.label}</option>{/each}
      {#each store.trackers.filter((t) => t.type === 'range' || t.type === 'value') as t (t.tag)}<option value="{t.tag}:total">{t.label}</option>{/each}
    </select>
  </label>
  <p class="small dim">It compares the weeks before with the days since. Change one thing at a time, or you will not know which one it was.</p>
  <div class="row spread">
    {#if id}
      <span class="row"><button type="button" class="button small danger" onclick={() => { const undo = store.step(() => store.remove('nudge', id!)); say('Removed', undo); ui.close() }}>Remove</button>
      <button type="button" class="button small" onclick={() => (store.put('nudge', id!, { off: !store.get('nudge', id!)?.off }), ui.close())}>{store.get('nudge', id)?.off ? 'Go on' : 'Pause'}</button></span>
    {:else}<span></span>{/if}
    <button class="button main" disabled={!text.trim()}>Save</button>
  </div>
</form>
