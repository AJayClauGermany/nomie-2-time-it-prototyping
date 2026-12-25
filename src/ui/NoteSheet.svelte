<script lang="ts">
  import { untrack } from 'svelte'
  import { offsetAt } from '../core/time'
  import { MIN } from '../core/time'
  import Media from '../now/Media.svelte'
  import { forget } from '../state/actions'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import Icon from './Icon.svelte'
  import Md from './Md.svelte'
  import { ui } from './ui.svelte'
  let { id }: { id: string } = $props()
  const note = $derived(store.get('note', id))
  let text = $state(untrack(() => note?.text ?? ''))
  let at = $state(untrack(() => (note ? new Date(note.at + offsetAt(note.at) * MIN).toISOString().slice(0, 16) : '')))
  // Stretches it could belong to: those that ran at the time, and the one it belongs to now.
  const near = $derived(note ? store.ix.spans.filter((s) => s.id === note.span || (s.start - 60 * MIN < note.at && (s.end ?? Infinity) + 60 * MIN > note.at)) : [])
  function save() {
    if (!note) return
    const ms = new Date(at).getTime()
    const moved = Number.isFinite(ms) && Math.abs(ms - note.at) >= MIN
    const undo = store.step(() => store.put('note', id, { text, ...(moved ? { at: ms, off: offsetAt(ms) } : {}) }))
    say('Changed', undo)
    ui.close()
  }
</script>

{#if note}
  <div class="stack">
    {#each note.media ?? [] as m (m)}<Media id={m} />{/each}
    <textarea rows="3" aria-label="Note" bind:value={text}></textarea>
    {#if /[*_#>\[`-]/.test(text)}<div class="preview"><Md {text} /></div>{/if}
    <label class="small dim">When<input type="datetime-local" bind:value={at} /></label>
    {#if near.length && !note.mark}
      <div class="row wrap" role="radiogroup" aria-label="Belongs to">
        {#each near as s (s.id)}<button type="button" class="chip" role="radio" aria-checked={note.span === s.id} onclick={() => store.put('note', id, { span: s.id })}>{store.tracker(s.tag).emoji} {store.tracker(s.tag).label}</button>{/each}
        <button type="button" class="chip" role="radio" aria-checked={!note.span} onclick={() => store.put('note', id, { span: undefined })}>On its own</button>
      </div>
    {/if}
    {#if note.place}<p class="small dim">📍 {note.place.name ?? `${note.place.lat}, ${note.place.lng}`} <button type="button" class="button small quiet" onclick={() => store.put('note', id, { place: undefined })}>Remove place</button></p>{/if}
    <div class="row spread">
      <button type="button" class="button danger" onclick={() => (ui.close(), forget('note', id))}><Icon name="trash" size={18} /> Delete</button>
      <button type="button" class="button main" onclick={save}>Save</button>
    </div>
  </div>
{/if}

<style>
  .preview {
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--sunk);
  }
</style>
