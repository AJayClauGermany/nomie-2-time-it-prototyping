<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import Questions from '../inputs/Questions.svelte'
  import { lab } from '../lab/experiments.svelte'
  import { split } from '../core/brackets'
  import { token, tokens } from '../core/text'
  import { answer, answerOf, textToAnswers, type Answers } from '../state/asks.svelte'
  import { world } from '../state/reading'
  import { store } from '../state/store.svelte'
  import { ui, type SheetState } from './ui.svelte'
  let { ask }: { ask: Extract<SheetState, { kind: 'ask' }> } = $props()
  let answers = $state<Answers>(untrack(() => (ask.note ? textToAnswers(store.get('note', ask.note)?.text ?? '', store.get('note', ask.note)?.at) : begins())))
  /** On a card, what nobody touched is no answer. For one thing alone, saving it is what says so. */
  function begins(): Answers {
    const { type, preset, many } = ask.tags.length === 1 && !ask.card ? store.tracker(ask.tags[0]) : {}
    return preset === undefined || type === 'timer' ? {} : { [ask.tags[0]]: many ? [String(preset)] : preset }
  }
  const any = $derived(Object.values(answers).some((v) => v != null))
  onMount(() => {
    if (ask.tags.length > 1) lab.begin('answer questions')
    return () => lab.drop('answer questions')
  })
  /** `120/80` instead of two answers, one after the other. */
  let line = $state('')
  let odd = $state('')
  const card = $derived(ask.card ? store.byTag.get(ask.card) : undefined)
  function fill() {
    const s = card && line.trim() ? split(line.trim(), card, world) : undefined
    odd = s?.left.length ? `“${s.left.join(' ')}” fits nowhere here` : ''
    if (s && !s.left.length) for (const p of s.parts) answers[p.tag] = store.tracker(p.tag).type === 'text' ? p.text : answerOf(tokens(token(p.tag, p.text))[0])
  }
  function save() {
    if (!any && !ask.note) return skip()
    answer(ask, $state.snapshot(answers))
    lab.finish('answer questions')
    ui.close()
  }
  function skip() {
    // An empty answer is remembered as "skipped", so nobody is asked twice.
    if (ask.mark && !ask.note) answer(ask, {})
    ui.close()
  }
</script>

<div class="stack">
  {#if card && ask.tags.length > 1}
    <form class="stack line" onsubmit={(e) => (e.preventDefault(), !odd && save())}>
      <input bind:value={line} oninput={fill} aria-label="All in one line" placeholder="All in one line, in this order" aria-invalid={!!odd} autocapitalize="off" autocomplete="off" enterkeyhint="done" />
      {#if odd}<p class="small" role="status">{odd}</p>{/if}
    </form>
  {/if}
  {#if ask.tags.length}<Questions tags={ask.tags} bind:answers onlast={save} />{:else}<p class="dim">This card has no questions yet. Choose some in its settings.</p>{/if}
  <div class="row spread">
    {#if ask.mark && !ask.note}<button type="button" class="button quiet" onclick={skip}>Skip</button>{:else}<span></span>{/if}
    <button type="button" class="button main" disabled={!any} onclick={save}>Save</button>
  </div>
</div>
