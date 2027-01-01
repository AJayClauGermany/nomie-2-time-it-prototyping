<script lang="ts">
  import { untrack } from 'svelte'
  import { settleContexts } from '../core/contexts'
  import { clock as clockText, dateOf, MIN, minuteOf, offsetAt } from '../core/time'
  import Media from '../now/Media.svelte'
  import { forget } from '../state/actions'
  import { tokens } from '../core/text'
  import { asksMore } from '../state/log'
  import { spelled } from '../state/reading'
  import { knownNoun, meet } from '../state/nouns'
  import { LEVELS, levelOf, scoreOf } from '../core/positivity'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import Icon from './Icon.svelte'
  import Md from './Md.svelte'
  import Trace from './Trace.svelte'
  import Where from './Where.svelte'
  import { ui } from './ui.svelte'
  let { id }: { id: string } = $props()
  const note = $derived(store.get('note', id))
  let text = $state(untrack(() => note?.text ?? ''))
  let at = $state(untrack(() => (note ? new Date(note.at + offsetAt(note.at) * MIN).toISOString().slice(0, 16) : '')))
  // Stretches it could belong to: those that ran at the time, and the one it belongs to now.
  const near = $derived(note ? store.ix.spans.filter((s) => s.id === note.span || (s.start - 60 * MIN < note.at && (s.end ?? Infinity) + 60 * MIN > note.at)) : [])
  /** What the sheet for one thing can change better than a keyboard. Not while the text is being changed by hand. */
  const things = $derived(note && text === note.text ? tokens(note.text).filter((t, i, all) => t.type === 'tracker' && (t.parts || store.byTag.has(t.name) && asksMore(store.tracker(t.name)) || store.ix.def(t.name)?.lasts) && all.findIndex((x) => x.name === t.name) === i) : [])
  /** What is read with an earlier packet or formula, so that nobody wonders why two of the same differ. */
  const earlier = $derived(note ? [...new Set(tokens(note.text).filter((t) => t.type === 'tracker').map((t) => t.name))].flatMap((tag) => { const until = store.ix.until(tag, note.at); return until === undefined ? [] : [{ tag, until }] }) : [])
  function save() {
    if (!note) return
    const ms = new Date(at).getTime()
    const moved = Number.isFinite(ms) && Math.abs(ms - note.at) >= MIN
    const day = store.ix.dayOf(moved ? ms : note.at)
    const undo = store.step(() => {
      const settled = text === note.text ? text : settleContexts(spelled(text), day, knownNoun)
      if (text !== note.text) meet(text, day)
      store.put('note', id, { text: settled, ...(moved ? { at: ms, off: offsetAt(ms) } : {}) })
    })
    say('Changed', undo)
    ui.close()
  }
</script>

{#if note}
  <div class="stack">
    {#each note.media ?? [] as m (m)}<Media id={m} />{/each}
    <textarea rows="3" aria-label="Note" bind:value={text}></textarea>
    {#if /[*_#>\[`-]/.test(text)}<div class="preview"><Md {text} at={note?.at} /></div>{/if}
    {#each things as t (t.name)}
      {const x = $derived(store.tracker(t.name))}
      <div class="row wrap">
        <button type="button" class="button small" onclick={() => ui.show({ kind: 'log', tag: t.name, note: id })}>{x.emoji} {x.label}: kind, amount, parts</button>
        {#if x.lasts && !note.more}<button type="button" class="button small" onclick={() => ui.show({ kind: 'log', tag: t.name, more: id })}><Icon name="plus" size={16} /> Had more of it</button>{/if}
      </div>
    {/each}
    {#each earlier as e (e.tag)}<p class="small dim">{store.tracker(e.tag).label} is worked out here as it was until {dateOf(e.until)}. <button type="button" class="button small quiet" onclick={() => ui.show({ kind: 'tracker', tag: e.tag })}>See what changed</button></p>{/each}
    <label class="small dim">When<input type="datetime-local" bind:value={at} /></label>
    {#if near.length && !note.mark}
      <div class="row wrap" role="radiogroup" aria-label="Belongs to">
        {#each near as s (s.id)}<button type="button" class="chip" role="radio" aria-checked={note.span === s.id} onclick={() => store.put('note', id, { span: s.id })}>{store.tracker(s.tag).emoji} {store.tracker(s.tag).label}</button>{/each}
        <button type="button" class="chip" role="radio" aria-checked={!note.span} onclick={() => store.put('note', id, { span: undefined })}>On its own</button>
      </div>
    {/if}
    {#if note.said && store.get('said', note.said)}<button type="button" class="button small quiet from" onclick={() => ui.show({ kind: 'said', id: note.said! })}>From what you said at {clockText(minuteOf(store.get('said', note.said)!.at), store.settings.hour12)} <Icon name="right" size={16} /></button>{/if}
    <details open={!!note.place || undefined}><summary class="small">Where it was</summary><Where value={note.place} set={(place) => store.put('note', id, { place })} /></details>
    {const score = $derived(scoreOf(store.ix, note))}
    <details open={score?.own || undefined}><summary class="small">How good it was{#if score}: {levelOf(score.score).emoji} {levelOf(score.score).name}{/if}</summary>
      <div class="row wrap" role="radiogroup" aria-label="How good it was">{#each LEVELS as l (l.score)}<button type="button" class="chip" role="radio" aria-checked={score?.score === l.score} onclick={() => store.put('note', id, { score: note.score === l.score ? undefined : l.score })}>{l.emoji} {l.name}</button>{/each}</div>
      <p class="small dim">{score?.own ? 'You said so. Tap it again to go by your trackers' : score ? 'From what you think of the trackers in it' : 'Nothing said yet'}</p>
    </details>
    <label class="row"><input type="checkbox" checked={note.pinned ?? false} onchange={(e) => store.put('note', id, { pinned: e.currentTarget.checked || undefined })} /> At the top of its day</label>
    <Trace kind="note" {id} />
    <div class="row spread">
      <button type="button" class="button danger" onclick={() => (ui.close(), forget('note', id))}><Icon name="trash" size={18} /> Delete</button>
      <button type="button" class="button main" onclick={save}>Save</button>
    </div>
  </div>
{/if}

<style>
  summary {
    min-height: 40px;
    align-content: center;
    cursor: pointer;
  }
  .from {
    justify-self: start;
  }
  .preview {
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--sunk);
  }
</style>
