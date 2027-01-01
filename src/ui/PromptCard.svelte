<script lang="ts">
  import { fitting, PARTS, promptFor, type Part } from '../core/prompts'
  import { minuteOf } from '../core/time'
  import type { Prompt } from '../core/types'
  import { clock } from '../state/clock.svelte'
  import { go } from '../state/route.svelte'
  import { store } from '../state/store.svelte'
  import Icon from './Icon.svelte'
  import { ui } from './ui.svelte'
  /** A question for today, and where one's own are kept. */
  const own = $derived(store.settings.prompts)
  const minute = $derived(minuteOf(clock.minute))
  let skip = $state(0)
  const prompt = $derived(promptFor(own, store.today, minute, skip))
  let text = $state('')
  let at = $state<Part | ''>('')
  const set = (list: Prompt[]) => store.set('prompts', list)
  function add(e: SubmitEvent) {
    e.preventDefault()
    set([...own, { text: text.trim(), ...(at ? { at } : {}) }])
    text = ''
  }
</script>

<section class="card stack">
  <div class="row">
    <button type="button" class="grow ask" onclick={() => { ui.draft = `**${prompt.text}** `; go('now') }}><span class="small dim">A question for today</span><br /><b>{prompt.text}</b></button>
    {#if fitting(own, minute).length > 1}<button type="button" class="chip" aria-label="Another question" onclick={() => skip++}><Icon name="lap" size={18} /></button>{/if}
  </div>
  <details>
    <summary class="small">{own.length ? `Your questions: ${own.length}` : 'Ask something of your own'}</summary>
    <div class="stack">
      {#each own as p, i (i)}<div class="row">
        <input class="grow" aria-label="Question" value={p.text} onchange={(e) => e.currentTarget.value.trim() && set(own.with(i, { ...p, text: e.currentTarget.value.trim() }))} />
        <select aria-label="When to ask “{p.text}”" value={p.at ?? ''} onchange={(e) => set(own.with(i, { text: p.text, ...(e.currentTarget.value ? { at: e.currentTarget.value as Part } : {}) }))}><option value="">Any time</option>{#each PARTS as [id, name] (id)}<option value={id}>{name}</option>{/each}</select>
        <button type="button" class="chip" aria-label="Remove “{p.text}”" onclick={() => set(own.toSpliced(i, 1))}><Icon name="x" size={14} /></button>
      </div>{/each}
      <form class="row wrap" onsubmit={add}><input class="grow" bind:value={text} maxlength="200" aria-label="New question" placeholder="What did I learn today?" /><select aria-label="When to ask it" bind:value={at}><option value="">Any time</option>{#each PARTS as [id, name] (id)}<option value={id}>{name}</option>{/each}</select><button class="button small" disabled={!text.trim()}>Add</button></form>
      <p class="small dim">{own.length ? 'Only yours are asked, and ours at times when none of yours fits. One of them is offered when you begin to write.' : 'Once there are some of your own, only those are asked.'}</p>
    </div>
  </details>
</section>

<style>
  .ask {
    text-align: left;
  }
  select {
    width: auto;
    max-width: 40%;
  }
  summary {
    padding: 6px 0;
  }
</style>
