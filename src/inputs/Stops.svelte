<script lang="ts">
  import { placed } from '../core/stops'
  import type { Tracker } from '../core/types'
  import { bounds, type Answer } from './shared'
  /** The words under a scale: its two ends, and whatever was put in between, each where it belongs. */
  let { tracker, value = null, cells = 0, left = 0, right = 0, bare = false }: {
    tracker: Tracker
    value?: Answer
    /** For a row of buttons: how many. A word then stands under the middle of its button. */
    cells?: number
    /** Room between the edge and the first value, in px. */
    left?: number
    right?: number
    /** Says nothing at the ends if they have no words, instead of their numbers. */
    bare?: boolean
  } = $props()
  const b = $derived(bounds(tracker))
  const inner = $derived(placed(tracker))
  const low = $derived(tracker.minLabel ?? (bare ? '' : String(b.min)))
  const high = $derived(tracker.maxLabel ?? (bare ? '' : String(b.max)))
  let width = $state(300)

  /** Words that would touch go one line down. */
  const list = $derived.by(() => {
    const at = (share: number) => (cells ? ((share * (cells - 1) + 0.5) / cells) * width : left + share * (width - left - right))
    const all = [{ label: low, share: 0, value: b.min }, ...inner, { label: high, share: 1, value: b.max }].filter((x) => x.label)
    const near = typeof value === 'number' ? all.reduce((a, x) => (Math.abs(x.value - value) < Math.abs(a.value - value) ? x : a)) : undefined
    const ends: number[] = []
    const out: { label: string; x: number; from: number; w: number; row: number; on: boolean; tick: boolean }[] = []
    // The ends first: they are where people look for them.
    for (const s of [all[0], ...(all.length > 1 ? [all.at(-1)!] : []), ...all.slice(1, -1)]) {
      const w = Math.min(width * 0.45, s.label.length * 7.4 + 8)
      const x = at(s.share)
      const from = Math.min(Math.max(0, s.share === 0 ? 0 : s.share === 1 ? width - w : x - w / 2), width - w)
      let row = 0
      while (out.some((o) => o.row === row && from < o.from + o.w + 4 && o.from < from + w + 4)) row++
      ends[row] = 1
      out.push({ label: s.label, x, from, w, row, on: s === near, tick: s.share > 0 && s.share < 1 })
    }
    return { out, rows: ends.length }
  })
</script>

{#if inner.length}
  <div class="stops small dim" bind:clientWidth={width} style:height="{list.rows * 20 + 5}px">
    {#each list.out as s (s.label + s.x)}
      {#if s.tick}<i style:left="{s.x}px" style:height="{s.row * 20 + 6}px"></i>{/if}
      <span class={['cut', { on: s.on }]} style:left="{s.from}px" style:width="{s.w}px" style:top="{s.row * 20 + 5}px" style:text-align={s.x < s.from + s.w * 0.3 ? 'left' : s.x > s.from + s.w * 0.7 ? 'right' : 'center'}>{s.label}</span>
    {/each}
  </div>
{:else if low || high}<div class="row spread small dim"><span>{low}</span><span>{high}</span></div>{/if}

<style>
  .stops {
    position: relative;
  }
  .stops span {
    position: absolute;
    line-height: 20px;
  }
  .stops i {
    position: absolute;
    top: 0;
    width: 2px;
    margin-left: -1px;
    border-radius: 1px;
    background: var(--dim);
    opacity: 0.6;
  }
  .on {
    color: var(--ink);
    font-weight: 650;
  }
</style>
