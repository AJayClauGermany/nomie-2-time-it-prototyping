<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import Questions from '../inputs/Questions.svelte'
  import { lab } from '../lab/experiments.svelte'
  import { answer, textToAnswers, type Answers } from '../state/asks.svelte'
  import { store } from '../state/store.svelte'
  import { ui, type SheetState } from './ui.svelte'
  let { ask }: { ask: Extract<SheetState, { kind: 'ask' }> } = $props()
  let answers = $state<Answers>(untrack(() => (ask.note ? textToAnswers(store.get('note', ask.note)?.text ?? '') : {})))
  const any = $derived(Object.values(answers).some((v) => v != null))
  onMount(() => {
    if (ask.tags.length > 1) lab.begin('answer questions')
    return () => lab.drop('answer questions')
  })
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
  {#if ask.tags.length}<Questions tags={ask.tags} bind:answers onlast={save} />{:else}<p class="dim">This card has no questions yet. Choose some in its settings.</p>{/if}
  <div class="row spread">
    {#if ask.mark && !ask.note}<button type="button" class="button quiet" onclick={skip}>Skip</button>{:else}<span></span>{/if}
    <button type="button" class="button main" disabled={!any} onclick={save}>Save</button>
  </div>
</div>
