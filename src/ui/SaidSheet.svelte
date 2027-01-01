<script lang="ts">
  import { low } from '../lang/lang'
  import { clock as clockText, human, minuteOf } from '../core/time'
  import { loosely } from '../core/about'
  import { untracked } from '../core/library'
  import { sort } from '../core/sort'
  import { giveOfSpan } from '../core/span'
  import Media from '../now/Media.svelte'
  import { forget } from '../state/actions'
  import { understood } from '../state/contexts'
  import { peers } from '../state/peers.svelte'
  import { sorter } from '../state/said.svelte'
  import { store } from '../state/store.svelte'
  import Icon from './Icon.svelte'
  import NoteLine from './NoteLine.svelte'
  import { ui } from './ui.svelte'

  /** Before and after: what was said, and what became of it. */
  let { id }: { id: string } = $props()
  const said = $derived(store.get('said', id))
  const busy = $derived(sorter.busy?.id === id)
  const made = $derived(said ? sorter.made(said) : [])
  const offers = $derived(said?.offers?.length ? untracked(store.trackers).filter((t) => said.offers!.includes(t.tag)) : [])
  const guesses = $derived(said ? sorter.guesses(said) : [])
  const goes = $derived(said ? sorter.goes(said) : [])
  const h12 = $derived(store.settings.hour12)
  const time = (at: number, off?: number) => clockText(minuteOf(at, off), h12)
  /** Stretches of time and the words that go with them, as one. */
  const lines = $derived.by(() => {
    const notes = made.filter((r) => r.kind === 'note').map((r) => store.get('note', r.id)!)
    const spans = made.filter((r) => r.kind === 'span').map((r) => store.get('span', r.id)!)
    const alone = spans.filter((s) => !notes.some((n) => n.span === s.id))
    return [...notes.map((note) => ({ id: note.id, note, span: spans.find((s) => s.id === note.span), ran: note.span && !spans.some((s) => s.id === note.span) ? store.get('span', note.span) : undefined })), ...alone.map((span) => ({ id: span.id, note: undefined, span, ran: undefined }))]
  })

  // Words can be tapped, to say what they mean.
  const words = $derived(Array.from(said?.text.matchAll(/\S+\s*/g) ?? [], (m) => ({ from: m.index, to: m.index + m[0].trimEnd().length, text: m[0] })))
  const found = $derived(said && sort(said.text, [...store.trackers, ...offers], { now: said.at }))
  const used = $derived(said && found ? [...found.facts, ...found.tasks, ...[...guesses, ...goes].flatMap((g) => { const from = said.text.indexOf(g.words); return from < 0 ? [] : [{ from, to: from + g.words.length }] })] : [])
  let pick = $state<{ from: number; to: number } | undefined>()
  const chosen = $derived(pick && words.length ? words.slice(pick.from, pick.to + 1).map((w) => w.text).join('').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') : '')
  function tap(i: number) {
    if (!pick || i < pick.from - 1 || i > pick.to + 1) pick = { from: i, to: i }
    else if (i === pick.from && i === pick.to) pick = undefined
    else pick = i < pick.from ? { ...pick, from: i } : i > pick.to ? { ...pick, to: i } : { from: i, to: i }
  }
  let means = $state('')
  let edit = $state<string | undefined>()
  const teachable = $derived(store.trackers.filter((t) => t.type !== 'form' && t.type !== 'choice' && !t.formula))
  async function teach() {
    sorter.teach(means, chosen)
    pick = undefined
    means = ''
    await sorter.again(id)
    if (!store.get('said', id)) ui.close()
  }
  async function fix() {
    const text = edit?.trim()
    edit = undefined
    if (!text || text === said?.text) return
    pick = undefined
    await sorter.again(id, text)
    if (!store.get('said', id)) ui.close()
  }
  function takeOut(token: string) {
    sorter.goOn(id, token, false)
    if (!store.get('said', id)) ui.close()
  }
  function remove(l: (typeof lines)[number]) {
    if (l.span) forget('span', l.span.id)
    else if (l.note) forget('note', l.note.id)
    if (!store.get('said', id)) ui.close()
  }
</script>

{#if said}
  <div class="stack">
    <section class="stack before" aria-label="Before">
      <div class="row spread"><h3>Before <span class="dim small">{time(said.at, said.off)}</span></h3>{#if said.text && edit === undefined}<button type="button" class="button small quiet" onclick={() => (edit = said.text)}><Icon name="pen" size={16} /> Correct the words</button>{/if}</div>
      {#each said.media ?? [] as m (m)}<Media id={m} />{/each}
      {#if edit !== undefined}
        <textarea rows="4" aria-label="What you said" bind:value={edit}></textarea>
        <div class="row"><button type="button" class="button small main" onclick={fix}>Sort again</button><button type="button" class="button small" onclick={() => (edit = undefined)}>Cancel</button></div>
      {:else if said.text}
        <p class="words">{#each words as w, i (w.from)}<button type="button" class={{ used: used.some((u) => u.from < w.to && u.to > w.from) }} aria-pressed={!!pick && i >= pick.from && i <= pick.to} onclick={() => tap(i)}>{w.text}</button>{/each}</p>
        {#if chosen}
          <div class="row wrap teach">
            <label class="row grow"><span class="cut">“{chosen}” means</span>
              <select bind:value={means}><option value="" disabled>…</option>{#each teachable as t (t.tag)}<option value={t.tag}>{t.emoji} {t.label}</option>{/each}</select></label>
            <button type="button" class="button small main" disabled={!means} onclick={teach}>Remember it</button>
          </div>
        {:else}<p class="small dim">Something missing? Tap the words for it, and say what they mean.</p>{/if}
      {/if}
    </section>

    <section class="stack" aria-label="After">
      <h3>After</h3>
      {#if busy}<p role="status" class="dim">{sorter.busy?.doing === 'hear' ? 'Listening to it…' : 'Sorting it…'}</p>
      {:else if !said.made}<p class="dim">{said.from === store.me.id ? 'Not sorted yet.' : `${peers.nameOf(said.from)} will sort it when it is opened there.`}</p><button type="button" class="button small" onclick={() => sorter.work(id)}>Sort it here</button>{/if}
      {#each guesses as g (g.row + g.tag)}
        {const t = $derived(store.tracker(g.tag))}
        <div class="guess row wrap" role="group" aria-label="Is it {t.label}?">
          <span class="grow">Is “{g.words}” {t.emoji} <b>{t.label}</b>?</span>
          <button type="button" class="button small main" onclick={() => sorter.settle(id, g, true)}>Yes</button>
          <button type="button" class="button small" onclick={() => sorter.settle(id, g, false)}>No</button>
        </div>
      {/each}
      {#each goes as g (g.token)}
        {const u = $derived(understood(g.token, g.nouns))}
        <div class={['row wrap', g.asked ? 'guess' : 'goes']} role="group" aria-label="Goes on: {u.what}, {u.when}">
          {#if g.asked}
            <span class="grow">“{g.words}”: is that <b>{u.what}</b>, {u.when}?</span>
            <button type="button" class="button small main" onclick={() => sorter.goOn(id, g.token, true)}>Yes</button>
            <button type="button" class="button small" onclick={() => sorter.goOn(id, g.token, false)}>No</button>
          {:else}
            <span class="grow"><b>{u.what}</b><br /><span class="small dim">{u.when}</span></span>
            <button type="button" class="button small quiet" onclick={() => takeOut(g.token)}>Not that</button>
          {/if}
        </div>
      {/each}
      {#if offers.length}
        <div class="guess row wrap" role="group" aria-label="Not tracked yet"><span>You also mentioned</span>
          {#each offers as t (t.tag)}<button type="button" class="chip" aria-label="Track {low(t.label)}" onclick={() => sorter.track(id, t)}><Icon name="plus" size={14} /> {t.emoji} {t.label}</button>{/each}
        </div>
      {/if}
      <ul>
        {#each lines as l (l.id)}
          {const t = $derived(l.span && store.tracker(l.span.tag))}
          <li style:--c={t ? `var(--${t.colour})` : 'var(--line)'}>
            <div class="grow">
              {#if l.span && t}<button type="button" class="span" onclick={() => ui.show({ kind: 'span', id: l.span!.id })}>{t.emoji} <b>{t.label}</b> <span class="num">{loosely(human, (l.span.end ?? said.at) - l.span.start, giveOfSpan(l.span, (l.span.end ?? said.at) - l.span.start))}</span> <span class="num dim small">{time(l.span.start, l.span.off)}–{l.span.end ? time(l.span.end, l.span.endOff) : ''}</span></button>{/if}
              {#if l.note}<NoteLine note={l.note} time={!l.span} />{/if}
              {#if l.ran}<span class="small dim">With the {low(store.tracker(l.ran.tag).label)} you had already recorded, {time(l.ran.start, l.ran.off)}–{l.ran.end ? time(l.ran.end, l.ran.endOff) : ''}</span>{/if}
            </div>
            <button type="button" class="chip" aria-label="Remove" onclick={() => remove(l)}><Icon name="x" size={16} /></button>
          </li>
        {/each}
      </ul>
    </section>

    {#if said.made}
      <div class="row spread">
        <button type="button" class="button small quiet" onclick={() => (ui.close(), sorter.leave(id))}>Leave it as I said it</button>
        <button type="button" class="button main" onclick={() => (sorter.done(id), ui.close())}>Looks right</button>
      </div>
    {/if}
  </div>
{/if}

<style>
  h3 {
    margin: 0;
    font-size: 1rem;
  }
  .before {
    padding: 12px;
    border-radius: 12px;
    background: var(--sunk);
    gap: 8px;
  }
  .words {
    line-height: 1.9;
  }
  .words button {
    white-space: pre-wrap;
    text-align: left;
    border-radius: 5px;
    padding: 2px 0;
  }
  .words .used {
    text-decoration: underline 2px var(--accent);
    text-underline-offset: 4px;
  }
  .words [aria-pressed='true'] {
    background: var(--accent);
    color: var(--on-accent);
  }
  .teach label {
    min-width: 0;
  }
  .teach select {
    width: auto;
    max-width: 180px;
  }
  .guess {
    padding: 8px 12px;
    border-radius: 10px;
    background: color-mix(in oklab, var(--accent) 12%, var(--card));
  }
  .goes {
    padding: 4px 4px 4px 12px;
    border-radius: 10px;
    border: 1px solid var(--line);
  }
  ul {
    display: grid;
    gap: 6px;
  }
  li {
    display: flex;
    gap: 8px;
    align-items: start;
    border-left: 4px solid var(--c);
    padding: 2px 0 2px 10px;
    border-radius: 4px;
  }
  li .grow {
    min-width: 0;
  }
  .span {
    min-height: 40px;
    text-align: left;
  }
</style>
