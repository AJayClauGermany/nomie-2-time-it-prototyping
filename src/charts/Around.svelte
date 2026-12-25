<script lang="ts">
  import { mean } from '../core/stats'
  import { store } from '../state/store.svelte'
  /** The first and last answer of each session, joined. */
  let { tag, rating }: { tag: string; rating: string } = $props()
  const t = $derived(store.tracker(rating))
  const min = $derived(t.min ?? 1)
  const max = $derived(t.max ?? 5)
  const list = $derived(
    store.past.finished(tag).slice(-30).flatMap((s) => {
      const notes = new Set(store.past.bySpan.get(s.id) ?? [])
      const v = store.past.of(rating).filter((x) => x.note && notes.has(x.note)).map((x) => x.value)
      return v.length >= 2 ? [[v[0], v.at(-1)!] as const] : []
    }),
  )
  const y = (v: number) => 126 - ((v - min) / (max - min)) * 108
  const [a, b] = $derived([mean(list.map((l) => l[0])), mean(list.map((l) => l[1]))])
  // Many sessions share the same pair of answers: draw each once, thicker.
  const lines = $derived([...Map.groupBy(list, (l) => l.join('>')).values()].map((l) => ({ from: l[0][0], to: l[0][1], n: l.length })))
</script>

<svg viewBox="0 0 300 156" role="img" aria-label="{t.label} went from {a.toFixed(1)} to {b.toFixed(1)} on average over {list.length} sessions">
  {#each [min, max] as v (v)}<line x1="70" x2="230" y1={y(v)} y2={y(v)} class="grid" /><text x="62" y={y(v) + 4} text-anchor="end">{v}</text>{/each}
  {#each lines as l (`${l.from}${l.to}`)}<line x1="70" x2="230" y1={y(l.from)} y2={y(l.to)} stroke="var(--dim)" stroke-width={Math.min(8, l.n)} opacity="0.25" stroke-linecap="round" />{/each}
  <line x1="70" x2="230" y1={y(a)} y2={y(b)} style:stroke="var(--{t.colour})" stroke-width="3" />
  <circle cx="70" cy={y(a)} r="6" style:fill="var(--{t.colour})" /><circle cx="230" cy={y(b)} r="6" style:fill="var(--{t.colour})" />
  <text x="238" y={y(b) + 4} class="v">{b.toFixed(1)}</text><text x="70" y={y(a) - 12} text-anchor="middle" class="v">{a.toFixed(1)}</text>
  <text x="70" y="150" text-anchor="middle">Before</text><text x="230" y="150" text-anchor="middle">After</text>
</svg>
<p class="small dim">Each grey line is one or more of {list.length} sessions, thicker if more. The coloured one is the average.</p>

<style>
  svg {
    width: min(100%, 420px);
    margin: 0 auto;
  }
  .grid {
    stroke: var(--line);
  }
  text {
    fill: var(--dim);
    font-size: 12px;
  }
  .v {
    fill: var(--ink);
    font-weight: 700;
  }
</style>
