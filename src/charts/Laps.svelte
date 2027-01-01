<script lang="ts">
  import { low } from '../lang/lang'
  import { life } from '../core/span'
  import { median } from '../core/stats'
  import { hms, MIN } from '../core/time'
  import { store } from '../state/store.svelte'
  import { barPath } from './charts'
  import Plot, { hourTicks, type Col } from './Plot.svelte'
  let { tag }: { tag: string } = $props()
  const t = $derived(store.tracker(tag))
  const runs = $derived(store.past.finished(tag).slice(-20).map((s) => life(s, store.past.bySpan.get(s.id) ?? [], s.end!).laps.map((l) => l.active)).filter((l) => l.length))
  const data = $derived.by(() => {
    const out: { v: number; n: number }[] = []
    for (let i = 0; i < 20; i++) {
      const v = runs.filter((r) => r.length > i).map((r) => r[i])
      if (v.length < 3) break
      out.push({ v: median(v), n: v.length })
    }
    return out
  })
  const max = $derived(Math.max(...data.map((d) => d.v), MIN) * 1.08)
  const cols = $derived<Col[]>(data.map((d, i) => ({ key: String(i), title: `Lap ${i + 1}`, tick: String(i + 1), cells: [{ name: 'Middle value', text: hms(d.v) }, { name: 'sessions', text: String(d.n) }] })))
</script>

<Plot {cols} domain={[0, max]} ticks={hourTicks(0, max, 60 * MIN).map((v) => ({ v, text: hms(v) }))} label="Length of each lap of {low(t.label)}">
  {#snippet marks({ x, bar, y })}
    {#each data as d, i (i)}<path d={barPath(x(i), bar, y(0), y(d.v))} style:fill="var(--{t.colour})" />{/each}
  {/snippet}
</Plot>
