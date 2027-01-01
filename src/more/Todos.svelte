<script lang="ts">
  import { allTodos, check, type Todo } from '../core/todos'
  import type { Note } from '../core/types'
  import { dayName } from '../charts/charts'
  import { inline } from '../core/markdown'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import { ui } from '../ui/ui.svelte'
  import Parts from '../ui/Parts.svelte'

  let show = $state<'open' | 'done' | 'all'>('open')
  const all = $derived(allTodos(store.ix.notes))
  const open = $derived(all.filter((t) => !t.done).length)
  const list = $derived(all.filter((t) => show === 'all' || t.done === (show === 'done')))
  let most = $state(60)
  const days = $derived([...Map.groupBy(list.slice(0, most), (t) => store.ix.dayOf(t.note.at, t.note.off))])
  function tick(t: Todo & { note: Note }) {
    const undo = store.step(() => store.put('note', t.note.id, { text: check(t.note.text, t.line, t.nth) }))
    say(t.done ? `To do again: ${t.text}` : `Done: ${t.text}`, undo)
  }
</script>

<div class="stack">
  <p class="dim small">Write <code>[ ] call Mum</code> in any note, and it stands here until it is ticked.</p>
  <div class="row wrap" role="radiogroup" aria-label="Show">
    {#each [['open', `To do (${open})`], ['done', 'Done'], ['all', 'All']] as const as [id, name] (id)}<button type="button" class="chip" role="radio" aria-checked={show === id} onclick={() => (show = id)}>{name}</button>{/each}
  </div>
  {#each days as [day, todos] (day)}
    <section class="card stack tight">
      <h2><a href="#/days/{day}">{day === store.today ? 'Today' : dayName(day)}</a></h2>
      {#each todos as t (`${t.note.id} ${t.line} ${t.nth}`)}
        <div class="row todo">
          <input type="checkbox" checked={t.done} onclick={(e) => (e.preventDefault(), tick(t))} aria-label={t.text} />
          <button type="button" class={['grow', { done: t.done }]} onclick={() => ui.show({ kind: 'note', id: t.note.id })}><Parts parts={inline(t.text)} at={t.note.at} links={false} /></button>
        </div>
      {/each}
    </section>
  {:else}<p class="dim">{show === 'done' ? 'Nothing ticked yet.' : 'Nothing to do.'}</p>{/each}
  {#if list.length > most}<button type="button" class="button" onclick={() => (most += 60)}>Show more</button>{/if}
</div>

<style>
  .tight {
    gap: 4px;
  }
  .todo {
    min-height: 44px;
  }
  .done {
    color: var(--dim);
    text-decoration: line-through;
  }
  a {
    color: inherit;
    text-decoration: none;
  }
</style>
