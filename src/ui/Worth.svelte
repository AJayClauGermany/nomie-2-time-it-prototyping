<script lang="ts">
  import { FOCUS, LEVELS } from '../core/positivity'
  import type { Compare, Focus, Score, Tracker } from '../core/types'
  import { HOUR } from '../core/time'
  import { store } from '../state/store.svelte'
  import Icon from './Icon.svelte'
  /** What someone thinks of it: how good it is that it happened, and what it is for. */
  let { t }: { t: Tracker } = $props()
  const rules = $derived(t.scores ?? [])
  const fixed = $derived(rules.length === 1 && !rules[0].if ? rules[0].score : undefined)
  const edit = (scores: Score[]) => store.put('tracker', t.tag, { scores: scores.length ? scores : undefined })
  const change = (i: number, f: Partial<Score>) => edit(rules.map((r, k) => (k === i ? { ...r, ...f } : r)))
  const counts = $derived(!['tick', 'text', 'choice', 'form'].includes(t.type))
  const k = $derived(t.type === 'timer' ? HOUR : 1)
  const IS: [Compare, string][] = [['lt', 'less than'], ['lte', 'at most'], ['eq', 'exactly'], ['gte', 'at least'], ['gt', 'more than']]
  const flip = (f: Focus) => {
    const next = t.focus?.includes(f) ? t.focus.filter((x) => x !== f) : [...(t.focus ?? []), f]
    store.put('tracker', t.tag, { focus: next.length ? next : undefined })
  }
</script>

<details open={rules.length > 0 || !!t.focus?.length || undefined}>
  <summary><h3>How good it is</h3></summary>
  <div class="stack tight">
    <p class="small dim">Time It has no opinion of its own. With yours, it can show how good your days were.</p>
    <div class="row wrap" role="radiogroup" aria-label="How good it is">
      <button type="button" class="chip" role="radio" aria-checked={!rules.length} onclick={() => edit([])}>No opinion</button>
      {#each LEVELS as l (l.score)}<button type="button" class="chip" role="radio" aria-checked={fixed === l.score} onclick={() => edit([{ score: l.score }])}>{l.emoji} {l.name}</button>{/each}
      <button type="button" class="chip" role="radio" aria-checked={rules.length > 0 && fixed === undefined} onclick={() => edit([counts ? { if: 'value', is: 'gte', than: (t.max ?? 1) * k, score: 1 } : { if: 'hour', is: 'gte', than: 18, score: 1 }])}>It depends</button>
    </div>
    {#if rules.length && fixed === undefined}
      {#each rules as r, i (i)}
        <div class="rule">
          <select aria-label="What counts" value={r.if ?? ''} onchange={(e) => change(i, { if: (e.currentTarget.value || undefined) as Score['if'], is: r.is ?? 'gte', than: r.than ?? 0 })}>{#if counts}<option value="value">{t.type === 'timer' ? 'Hours' : 'The value'}</option>{/if}<option value="hour">The hour of the day</option><option value="day">The day of the month</option><option value="">Otherwise</option></select>
          <button type="button" class="chip" aria-label="Remove this rule" onclick={() => edit(rules.filter((_, k) => k !== i))}><Icon name="x" size={14} /></button>
          {#if r.if}
            <select aria-label="Compared" value={r.is} onchange={(e) => change(i, { is: e.currentTarget.value as Compare })}>{#each IS as [id, name] (id)}<option value={id}>{name}</option>{/each}</select>
            <input type="number" step="any" aria-label="Than" value={(r.than ?? 0) / (r.if === 'value' ? k : 1)} onchange={(e) => change(i, { than: Number(e.currentTarget.value) * (r.if === 'value' ? k : 1) })} />
          {/if}
          <select aria-label="Is" value={String(r.score)} onchange={(e) => change(i, { score: Number(e.currentTarget.value) })}>{#each LEVELS as l (l.score)}<option value={String(l.score)}>{l.emoji} {l.name}</option>{/each}</select>
        </div>
      {/each}
      <button type="button" class="button small quiet start" onclick={() => edit([...rules, { score: 0 }])}><Icon name="plus" size={16} /> Another rule</button>
      <p class="small dim">The first that fits counts.</p>
    {/if}
    <div class="row wrap" role="group" aria-label="What it is for"><span class="small dim">It is for</span>{#each FOCUS as f (f.id)}<button type="button" class="chip" aria-pressed={t.focus?.includes(f.id) ?? false} onclick={() => flip(f.id)}>{f.emoji} {f.name}</button>{/each}</div>
  </div>
</details>

<style>
  .tight {
    gap: 10px;
  }
  summary {
    min-height: 40px;
    align-content: center;
    cursor: pointer;
  }
  h3 {
    display: inline;
  }
  .rule {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 8px;
    border-radius: 12px;
    background: var(--sunk);
  }
  .rule select {
    width: auto;
    flex: 1 1 130px;
  }
  .rule input {
    width: 90px;
  }
  .rule .chip {
    min-height: 44px;
    background: none;
  }
  .start {
    justify-self: start;
  }
</style>
