<script lang="ts">
  import { check } from '../core/markdown'
  import { clock as clockText, minuteOf } from '../core/time'
  import type { Note } from '../core/types'
  import Media from '../now/Media.svelte'
  import { follow } from '../state/log'
  import { levelOf, scoreOf } from '../core/positivity'
  import { store } from '../state/store.svelte'
  import Icon from './Icon.svelte'
  import Md from './Md.svelte'
  import { ui } from './ui.svelte'
  let { note, time = true }: { note: Note; time?: boolean } = $props()
  const score = $derived(scoreOf(store.ix, note))
  const names = { start: 'Before', lap: 'Lap', pause: 'Paused', resume: 'Went on', end: 'After' }
  const when = (n: Note) => clockText(minuteOf(n.at, n.off), store.settings.hour12)
  const first = $derived(note.more ? store.get('note', note.more) : undefined)
  const later = $derived(follow(note.id))
</script>

<div class="line">
  {#if time}<button type="button" class="num dim small" onclick={() => ui.show({ kind: 'note', id: note.id })} aria-label="Edit note from {clockText(minuteOf(note.at, note.off), store.settings.hour12)}">{clockText(minuteOf(note.at, note.off), store.settings.hour12)}</button>{/if}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the time beside it is the button) -->
  <div class="body" onclick={(e) => !(e.target as Element).closest('a, audio, input, button') && ui.show({ kind: 'note', id: note.id })}>
    {#if note.pinned}<span class="dim small"><Icon name="lap" size={12} /> <span class="sr">Pinned</span></span>{/if}
    {#if score && score.score}<a class="dim small mood" href="#/look/%3Dgood" aria-label={levelOf(score.score).name}>{levelOf(score.score).emoji}</a>{/if}
    {#if note.mark}<span class="dim small">{names[note.mark]}{note.text ? ' ' : ''}</span>{/if}
    {#if note.text}<Md text={note.text} at={note.at} oncheck={(l, nth) => store.put('note', note.id, { text: check(note.text, l, nth) })} />{/if}
    {#if first}<span class="dim small">The same as at {when(first)}, not counted again</span>{/if}
    {#if later.length}<span class="dim small">Went on with it at {later.map(when).join(', ')}</span>{/if}
    {#each note.media ?? [] as m (m)}<Media id={m} />{/each}
    {#if note.place?.name}<span class="dim small">📍 {note.place.name}</span>{/if}
    {#if note.by && note.by !== 'nomie' && note.by !== 'demo'}<span class="dim small">by {note.by.replace(/^plugin:/, '')}</span>{/if}
  </div>
</div>

<style>
  .line {
    display: grid;
    grid-template-columns: 52px 1fr;
    gap: 8px;
    align-items: start;
  }
  .line:not(:has(> button)) {
    grid-template-columns: 1fr;
  }
  .line > button {
    min-height: 32px;
    align-content: center;
  }
  .body {
    min-width: 0;
    padding: 4px 0;
    display: grid;
    gap: 6px;
    cursor: pointer;
    position: relative;
  }
  .mood {
    position: absolute;
    right: 0;
    top: 4px;
    text-decoration: none;
  }
  .body:has(> .mood) {
    padding-right: 26px;
  }
</style>
