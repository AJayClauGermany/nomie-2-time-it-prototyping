<script lang="ts">
  import { paired, series, show } from '../core/insights'
  import { mean, median } from '../core/stats'
  import { HOUR } from '../core/time'
  import { store } from '../state/store.svelte'
  import { dayName } from './charts'
  import { hourTicks, niceTicks } from './Plot.svelte'
  /** Every day as a dot. `a` and `b` are series ids: a tag, or `sleep@start`. */
  let { a, b, lag = 0 }: { a: string; b: string; lag?: number } = $props()
  const all = $derived(series(store.ix, store.settings.hour12))
  const [A, B] = $derived([all.find((s) => s.id === a), all.find((s) => s.id === b)])
  const pts = $derived(A && B ? paired(A.days, B.days, lag).slice(-120) : [])
  let width = $state(320)
  let on = $state(-1)
  let table = $state(false)
  const H = 230
  const L = 52
  /** Two answers only, such as yes and no: columns of dots instead of a scale. */
  const two = $derived(!!A && !A.time && !store.ix.isTime(A.tag) && new Set(pts.map((p) => p.x)).size === 2)
  const range = (v: number[]) => {
    const [lo, hi] = [Math.min(...v), Math.max(...v)]
    const pad = (hi - lo || 1) * 0.06
    return [lo - pad, hi + pad]
  }
  const rx = $derived(two ? [Math.min(...pts.map((p) => p.x)) - 0.5, Math.max(...pts.map((p) => p.x)) + 0.5] : range(pts.map((p) => p.x)))
  const ry = $derived(range(pts.map((p) => p.y)))
  const x = (v: number) => L + ((v - rx[0]) / (rx[1] - rx[0])) * (width - L - 10)
  const y = (v: number) => H - 40 - ((v - ry[0]) / (ry[1] - ry[0])) * (H - 54)
  // Dots with the same values would hide each other, so they move apart a little, always the same way.
  const jitter = (day: string, k: number) => (((parseInt(day.slice(8)) * 7919 * k + parseInt(day.slice(5, 7)) * 104729) % 100) / 100 - 0.5) * (two && k === 3 ? 70 : 7)
  const few = $derived(new Set(pts.map((p) => p.x)).size <= 12)
  const tick = (s: NonNullable<typeof A>, v: number) => (!s.time && store.ix.isTime(s.tag) ? `${Math.round((v / HOUR) * 10) / 10}h` : s.show(v).replace(/ .*$/, ''))
  const ticksFor = (s: NonNullable<typeof A>, r: number[]) => (s.time ? hourTicks(r[0] + s.mid!, r[1] + s.mid!, 60).map((v) => v - s.mid!) : store.ix.isTime(s.tag) ? hourTicks(r[0], r[1], HOUR) : niceTicks(r[0], r[1]))
  /** Middle of the lower and the upper half, which is what the sentence compares. */
  const halves = $derived.by(() => {
    if (pts.length < 10) return []
    const cut = two ? Math.min(...pts.map((p) => p.x)) : median(pts.map((p) => p.x))
    // The same kind of middle as in the sentence.
    const middle = B && (B.time || store.ix.isTime(B.tag)) ? median : mean
    return [pts.filter((p) => p.x <= cut), pts.filter((p) => p.x > cut)].filter((h) => h.length >= 4).map((h) => ({ from: Math.min(...h.map((p) => p.x)), to: Math.max(...h.map((p) => p.x)), y: middle(h.map((p) => p.y)) }))
  })
  const near = (e: PointerEvent) => {
    const r = (e.currentTarget as Element).getBoundingClientRect()
    let best = 26
    on = -1
    pts.forEach((p, i) => {
      const d = Math.hypot(x(p.x) - (e.clientX - r.left), y(p.y) - (e.clientY - r.top))
      if (d < best) [best, on] = [d, i]
    })
  }
</script>

{#if A && B && pts.length}
  <div class="pair" bind:clientWidth={width}>
    {#if table}
      <div class="table"><table><thead><tr><th></th><th>{A.name}</th><th>{B.name}{lag ? ', next day' : ''}</th></tr></thead><tbody>{#each pts.toReversed() as p (p.day)}<tr><th>{dayName(p.day)}</th><td>{A.show(p.x)}</td><td>{B.show(p.y)}</td></tr>{/each}</tbody></table></div>
    {:else}
      <svg {width} height={H} role="img" aria-label="{A.name} against {B.name}, {pts.length} days" onpointermove={near} onpointerdown={near} onpointerleave={() => (on = -1)}>
        {#each ticksFor(B, ry) as v (v)}<line x1={L} x2={width} y1={y(v)} y2={y(v)} class="grid" /><text x={L - 6} y={y(v) + 4} text-anchor="end">{tick(B, v)}</text>{/each}
        {#if two}{#each halves as h, i (i)}<text x={x(h.from)} y={H - 20} text-anchor="middle">{i ? 'with' : 'without'} {A.name}</text>{/each}
        {:else}{#each ticksFor(A, rx) as v (v)}<text x={x(v)} y={H - 24} text-anchor="middle">{tick(A, v)}</text>{/each}
          <text x={(width + L) / 2} y={H - 6} text-anchor="middle">{A.name} →</text>{/if}
        {#each halves as h, i (i)}<line x1={x(h.from) - (two ? 44 : 5)} x2={x(h.to) + (two ? 44 : 5)} y1={y(h.y)} y2={y(h.y)} class="mid" />{#if two}<text x={x(h.to) + 48} y={y(h.y) + 4} class="val">{B.show(h.y)}</text>{/if}{/each}
        {#each pts as p, i (p.day)}<circle cx={x(p.x) + (few ? jitter(p.day, 3) : 0)} cy={y(p.y) + (B.show(p.y).length < 3 ? jitter(p.day, 5) : 0)} r={on === i ? 7 : 4.5} style:fill="var(--{store.tracker(B.tag).colour})" />{/each}
      </svg>
      {#if on >= 0 && pts[on]}<div class="tip" style:left="{Math.min(width - 100, Math.max(100, x(pts[on].x)))}px" style:top="{y(pts[on].y) - 12}px"><b>{dayName(pts[on].day)}</b><span>{A.name}: {A.show(pts[on].x)}</span><span>{B.name}{lag ? ', next day' : ''}: {B.show(pts[on].y)}</span></div>{/if}
    {/if}
    <div class="row spread small dim"><span>↑ {B.name}. {halves.length === 2 ? two ? 'Dashes: the middle' : 'Dashes: middle of each half' : ''}</span><button type="button" class="tb" onclick={() => (table = !table)}>{table ? 'Chart' : 'Table'}</button></div>
  </div>
{:else}
  <p class="dim small">Not enough days with both of these yet{#if store.byTag.has(a) && store.ix.usual(a) !== undefined}. {store.tracker(a).label} is usually {show(store.ix, a, store.ix.usual(a)!)}{/if}.</p>
{/if}

<style>
  .pair {
    position: relative;
    min-width: 0;
  }
  svg {
    touch-action: pan-y;
  }
  .grid {
    stroke: var(--line);
    shape-rendering: crispEdges;
  }
  text {
    fill: var(--dim);
    font-size: 12px;
  }
  circle {
    stroke: var(--card);
    stroke-width: 1.5;
    opacity: 0.85;
  }
  .val {
    fill: var(--ink);
    font-weight: 700;
    paint-order: stroke;
    stroke: var(--card);
    stroke-width: 4px;
  }
  .mid {
    stroke: var(--ink);
    stroke-width: 1.5;
    stroke-dasharray: 4 4;
  }
  .tip {
    position: absolute;
    translate: -50% -100%;
    z-index: 3;
    display: grid;
    padding: 6px 10px;
    border-radius: 9px;
    background: var(--ink);
    color: var(--page);
    font-size: 0.84rem;
    white-space: nowrap;
    pointer-events: none;
  }
  .tb {
    white-space: nowrap;
    min-height: 32px;
    padding: 0 4px;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .table {
    max-height: 260px;
    overflow: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.88rem;
  }
  th,
  td {
    text-align: left;
    font-weight: 400;
    padding: 5px 8px 5px 0;
    border-bottom: 1px solid var(--line);
  }
</style>
