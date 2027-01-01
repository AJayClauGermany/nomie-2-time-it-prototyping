<script lang="ts">
  import { bringTable, CsvError, parseCsv, study, type Order, type Role, type Table } from '../core/csv'
  import { singles } from '../core/singles'
  import { clock, dateOf, human, minuteOf } from '../core/time'
  import { store } from '../state/store.svelte'
  import { takeTable } from '../state/table'
  /** What each column of a table is, and what would come of it, before anything is brought in. */
  let { file, done }: { file: File; done: () => void } = $props()
  const ready = singles.flatMap((s) => s.list)
  const find = (tag: string) => store.byTag.get(tag) ?? ready.find((t) => t.tag === tag)
  let table = $state<Table | null>(null)
  let error = $state('')
  let all = $state('')
  async function read() {
    try {
      table = study(parseCsv(await file.text()), find)
    } catch (e) {
      error = e instanceof CsvError ? e.message : 'This file could not be read.'
    }
  }
  void read()
  const ROLES: [Role, string][] = [['skip', 'Leave out'], ['when', 'When'], ['time', 'Time of day'], ['until', 'Until when'], ['untilTime', 'Until, time of day'], ['length', 'How long'], ['what', 'What it was'], ['amount', 'How much of it'], ['text', 'Words'], ['tracker', 'A tracker']]
  const ORDERS: [Order, string][] = [['dmy', 'Day, month, year'], ['mdy', 'Month, day, year'], ['ymd', 'Year, month, day']]
  const has = (r: Role) => !!table?.columns.some((c) => c.role === r)
  const result = $derived(table ? bringTable(table, find, all) : undefined)
  const long = $derived(has('until') || has('untilTime') || has('length'))
  const some = $derived(result ? [...result.spans.map((s) => ({ id: `s${s.id}`, at: s.start, off: s.off, text: `${find(s.tag)?.label ?? s.tag}, ${human(s.end! - s.start)}` })), ...result.notes.filter((n) => !n.span).map((n) => ({ id: n.id, at: n.at, off: n.off, text: n.text }))].sort((a, b) => b.at - a.at).slice(0, 4) : [])
  const count = $derived((result?.notes.filter((n) => !n.span).length ?? 0) + (result?.spans.length ?? 0))
  function go() {
    if (result) takeTable(result, file.name)
    done()
  }
</script>

<div class="stack in" aria-busy={!table && !error}>
  <h3>{file.name}</h3>
  {#if error}<p class="warn" role="alert">{error}</p><div><button type="button" class="button small" onclick={done}>Close</button></div>
  {:else if table && result}
    <p class="small dim">{table.rows.length} rows. What is in each column?</p>
    {#each table.columns as c, i (i)}
      <div class="col">
        <div class="row spread"><span class="grow cut"><b>{c.name}</b><br /><span class="small dim">{c.some.join(', ') || 'empty'}</span></span>
          <select aria-label="What {c.name} is" bind:value={c.role}>{#each ROLES as [id, name] (id)}<option value={id}>{name}</option>{/each}</select></div>
        {#if c.role === 'tracker'}<div class="two"><label class="small dim">Tracker<input value={c.tag} list="csv-tags" autocapitalize="off" onchange={(e) => (c.tag = e.currentTarget.value.replace(/^#/, ''))} /></label>{#if c.kind === 'number'}<label class="small dim">Unit<input value={c.unit ?? ''} autocapitalize="off" onchange={(e) => (c.unit = e.currentTarget.value.trim() || undefined)} /></label>{/if}</div>{/if}
      </div>
    {/each}
    <datalist id="csv-tags">{#each store.trackers as t (t.tag)}<option value={t.tag}>{t.label}</option>{/each}</datalist>
    {#if table.unsure}<label class="small dim">How are dates written here?<select bind:value={table.order}>{#each ORDERS as [id, name] (id)}<option value={id}>{name}</option>{/each}</select></label>{/if}
    {#if !has('what')}<label class="small dim">{long ? 'What did you do in this time?' : 'What is every row about? Can stay empty'}<input bind:value={all} placeholder={long ? 'Running' : ''} /></label>{/if}
    {#if has('when')}
      <div class="stack" role="status">
        {#each some as s (s.id)}<p class="small cut"><span class="dim num">{dateOf(s.at)}, {clock(minuteOf(s.at, s.off), store.settings.hour12)}</span> {s.text}</p>{/each}
        {#if result.undated || result.empty}<p class="small dim">{[result.undated && `${result.undated} without a date`, result.empty && `${result.empty} with nothing in them`].filter(Boolean).join(' and ')} stay out.</p>{/if}
      </div>
    {:else}<p class="warn small">Which column says when it was?</p>{/if}
    <div class="row"><button type="button" class="button main" disabled={!count} onclick={go}>Bring in {count}</button><button type="button" class="button" onclick={done}>Cancel</button></div>
  {/if}
</div>

<style>
  .in {
    border-top: 1px solid var(--line);
    padding-top: 12px;
  }
  .col {
    display: grid;
    gap: 6px;
    border-bottom: 1px solid var(--line);
    padding-bottom: 8px;
  }
  .col select {
    width: 46%;
    flex: none;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .warn {
    color: var(--warn);
  }
</style>
