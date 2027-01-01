<script lang="ts" module>
  export interface Col {
    key: string
    /** Heading of the tooltip and first cell of the table. */
    title: string
    /** Under the axis, if there is room. */
    tick?: string
    cells: { name: string; text: string }[]
  }
  /** Round numbers between two values. */
  export function niceTicks(a: number, b: number, n = 4): number[] {
    const raw = (b - a) / n
    const mag = 10 ** Math.floor(Math.log10(raw))
    const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw * 0.99) ?? 10 * mag
    const out: number[] = []
    for (let v = Math.ceil(a / step - 1e-9) * step; v <= b + step * 1e-6; v += step) out.push(Math.round(v * 1e6) / 1e6)
    return out
  }
  /** The same for time, where 90 minutes is a round number and 100 is not. In the unit of `hour`. */
  export function hourTicks(a: number, b: number, hour: number, n = 4): number[] {
    const step = [1 / 12, 1 / 6, 0.25, 0.5, 1, 2, 3, 4, 6, 12].map((h) => h * hour).find((s) => (b - a) / s <= n) ?? 24 * hour
    const out: number[] = []
    for (let v = Math.ceil(a / step - 1e-9) * step; v <= b + 1e-6; v += step) out.push(v)
    return out
  }
</script>

<script lang="ts">
  import { low } from '../lang/lang'
  import type { Snippet } from 'svelte'
  /** The frame all column charts share: grid, axis labels, a tooltip that follows, and the same data as a table. */
  let { cols, domain, ticks, height = 180, flip = false, label, note = '', shade = [], marks }: {
    cols: Col[]
    domain: [number, number]
    ticks: { v: number; text: string }[]
    height?: number
    /** Larger values further down, for times of day. */
    flip?: boolean
    label: string
    /** What the dashed line is. */
    note?: string
    /** What was going on in a column, to set it apart from the others. */
    shade?: (string | undefined)[]
    marks: Snippet<[{ x: (i: number) => number; band: number; bar: number; y: (v: number) => number; w: number; h: number; on: number }]>
  } = $props()
  let width = $state(320)
  let on = $state(-1)
  let table = $state(false)
  const left = $derived(Math.max(...ticks.map((t) => t.text.length), 2) * 7 + 8)
  const w = $derived(Math.max(40, width - left))
  const h = $derived(height - 26)
  const band = $derived(w / Math.max(1, cols.length))
  // Never wider than 24 px, so few days do not look like more.
  const bar = $derived(Math.min(24, Math.max(2, band - 2)))
  const x = (i: number) => left + band * (i + 0.5)
  const y = (v: number) => {
    const p = (v - domain[0]) / (domain[1] - domain[0] || 1)
    return 6 + (flip ? p : 1 - p) * (h - 6)
  }
  const bands = $derived.by(() => {
    const out: { from: number; to: number }[] = []
    shade.forEach((s, i) => {
      if (!s) return
      if (out.at(-1)?.to === i - 1) out.at(-1)!.to = i
      else out.push({ from: i, to: i })
    })
    return out
  })
  const shown = $derived([...new Set(shade.flatMap((s) => (s ? s.split(', ') : [])))].join(', '))
  const every = $derived(Math.max(1, Math.ceil(34 / band)))
  const point = (e: PointerEvent) => {
    const r = (e.currentTarget as Element).getBoundingClientRect()
    const i = Math.floor((e.clientX - r.left - left) / band)
    on = i >= 0 && i < cols.length ? i : -1
  }
</script>

<div class="plot" bind:clientWidth={width}>
  {#if table}
    <div class="table">
      <table>
        <thead><tr><th></th>{#each cols[0]?.cells ?? [] as c (c.name)}<th>{c.name}</th>{/each}{#if shown}<th>Going on</th>{/if}</tr></thead>
        <tbody>{#each cols as c, i (c.key)}<tr><th>{c.title}</th>{#each c.cells as x (x.name)}<td class="num">{x.text}</td>{/each}{#if shown}<td>{shade[i] ?? ''}</td>{/if}</tr>{/each}</tbody>
      </table>
    </div>
  {:else}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (arrow keys read the values) -->
    <svg
      {width} {height} role="img" aria-label={label} tabindex="0"
      onpointermove={point} onpointerdown={point} onpointerleave={() => (on = -1)} onblur={() => (on = -1)}
      onkeydown={(e) => {
        const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
        if (!by) return
        e.preventDefault()
        on = Math.min(cols.length - 1, Math.max(0, on < 0 ? (by > 0 ? 0 : cols.length - 1) : on + by))
      }}
    >
      {#each bands as b (b.from)}<rect x={x(b.from) - band / 2} y="0" width={band * (b.to - b.from + 1)} height={h} class="shade" />{/each}
      {#each ticks as t (t.v)}
        <line x1={left} x2={width} y1={y(t.v)} y2={y(t.v)} class="grid" />
        <text x={left - 6} y={y(t.v) + 4} text-anchor="end">{t.text}</text>
      {/each}
      {#if on >= 0}<rect x={x(on) - band / 2} y="0" width={band} height={h} class="over" />{/if}
      {@render marks({ x, band, bar, y, w, h, on })}
      {#each cols as c, i (c.key)}{#if c.tick !== undefined && (cols.length - 1 - i) % every === 0}<text x={x(i)} y={height - 8} text-anchor="middle">{c.tick}</text>{/if}{/each}
    </svg>
    {#if on >= 0 && cols[on]}
      <div class="tip" style:left="{Math.min(width - 90, Math.max(90, x(on)))}px">
        <b>{cols[on].title}</b>
        {#each cols[on].cells as c (c.name)}<span class="num">{c.text}{cols[on].cells.length > 1 ? ` ${low(c.name)}` : ''}</span>{/each}
        {#if shade[on]}<span>{shade[on]}</span>{/if}
      </div>
    {/if}
  {/if}
  <div class="row spread small dim"><span class="num">{note}{#if shown}{note ? ' ' : ''}<span class="key"><i></i>{shown}</span>{/if}</span><button type="button" class="switch" onclick={() => (table = !table)}>{table ? 'Chart' : 'Table'}</button></div>
</div>

<style>
  .plot {
    position: relative;
    min-width: 0;
  }
  svg {
    touch-action: pan-y;
    overflow: visible;
    outline-offset: 4px;
  }
  .grid {
    stroke: var(--line);
    stroke-width: 1;
    shape-rendering: crispEdges;
  }
  text {
    fill: var(--dim);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .shade,
  .key i {
    fill: var(--ink);
    background: var(--ink);
    opacity: 0.09;
  }
  .key {
    margin-left: 6px;
  }
  .key i {
    display: inline-block;
    width: 14px;
    height: 12px;
    margin-right: 5px;
    border-radius: 3px;
    opacity: 0.18;
    vertical-align: -1px;
  }
  .over {
    fill: var(--ink);
    opacity: 0.06;
  }
  .tip {
    position: absolute;
    top: -6px;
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
  .switch {
    flex: none;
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
  thead th {
    color: var(--dim);
  }
</style>
