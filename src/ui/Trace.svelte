<script lang="ts">
  import { locale } from '../lang/lang'
  import { human, MIN } from '../core/time'
  import { store } from '../state/store.svelte'
  /** When something was really written down. Closed, since it is only for those who look for it. */
  let { kind, id }: { kind: 'note' | 'span'; id: string } = $props()
  const trace = $derived(store.trace(kind, id))
  const row = $derived(store.get(kind, id))
  const by = $derived(row?.by)
  /** From the end of a stretch of time, or from its start if it was running when it was written down. */
  const late = $derived.by(() => {
    if (!row || !trace) return
    if (!('start' in row)) return { ms: trace.made - row.at, from: 'it was' }
    return row.end !== undefined && trace.made >= row.end ? { ms: trace.made - row.end, from: 'it ended' } : { ms: trace.made - row.start, from: 'it began' }
  })
  const full = (ms: number) => new Date(ms).toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: store.settings.hour12 })
  const long = (ms: number) => (ms >= 2 * 1440 * MIN ? `${Math.floor(ms / 1440 / MIN)} days` : human(ms))
</script>

{#if trace}
  <details>
    <summary class="small dim">When this was written down</summary>
    <dl class="small">
      <dt class="dim">{['nomie', 'import', 'demo'].includes(by ?? '') ? 'Brought in' : 'Written down'}</dt>
      <dd class="num">{trace.sure ? '' : 'By '}{full(trace.made)}{#if late && Math.abs(late.ms) < MIN}<br /><span class="dim">Right when {late.from === 'it was' ? 'it happened' : late.from}</span>{:else if late && late.ms > 0}<br /><span class="dim">{long(late.ms)} after {late.from}</span>{/if}</dd>
      {#if trace.changed - trace.made >= 1000}<dt class="dim">Last changed</dt><dd class="num">{full(trace.changed)}</dd>{/if}
    </dl>
    <p class="small dim">{trace.sure ? 'The clock of the device set this. Nothing can change it, and it is shown nowhere else.' : 'From before this was kept, so it may have been earlier.'}</p>
  </details>
{/if}

<style>
  summary {
    min-height: 40px;
    align-content: center;
    cursor: pointer;
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 6px 14px;
    margin-bottom: 8px;
  }
</style>
