<script lang="ts">
  import { compare, middle, series } from '../core/insights'
  import { runs } from '../core/contexts'
  import { addDays, daysBetween, HOUR } from '../core/time'
  import { contextOf, signOf } from '../state/contexts'
  import { store } from '../state/store.svelte'
  import { dayName } from './charts'
  import Plot, { hourTicks, niceTicks, type Col } from './Plot.svelte'
  /** One thing, day by day, around the last times something went on. */
  let { id, context }: { id: string; context: string } = $props()
  const ix = $derived(store.past)
  const s = $derived(series(ix, store.settings.hour12, true).find((x) => x.id === id))
  const c = $derived(s && compare(ix, context, s))
  const days = $derived(ix.during(context))
  const name = $derived(`${signOf(contextOf(context))} ${contextOf(context).label}`)
  const list = $derived.by(() => {
    const all = runs(days)
    const until = [addDays(all.at(-1)?.last ?? ix.today, 7), ix.today].sort()[0]
    // The last two times if they are near each other, and a week before.
    const two = all.at(-2) && daysBetween(all.at(-2)!.first, until) <= 63 ? all.at(-2)! : all.at(-1)
    const n = Math.min(70, Math.max(28, two ? daysBetween(two.first, until) + 8 : 28))
    return Array.from({ length: n }, (_, i) => addDays(until, i - n + 1))
  })
  const values = $derived(list.map((d) => s?.days.get(d)))
  const isTime = $derived(!!s && !s.time && ix.isTime(s.tag))
  const t = $derived(s && store.tracker(s.tag))
  const have = $derived(values.filter((v) => v !== undefined))
  const domain = $derived.by((): [number, number] => {
    if (t?.type === 'range' && !s?.time) return [t.min ?? 1, t.max ?? 5]
    const [lo, hi] = [Math.min(...have), Math.max(...have)]
    const pad = (hi - lo || 1) * 0.08
    return [s?.time ? lo - pad : Math.min(0, lo), hi + pad]
  })
  const ticks = $derived(
    s?.time ? hourTicks(domain[0] + s.mid!, domain[1] + s.mid!, 60).map((v) => ({ v: v - s.mid!, text: s.show(v - s.mid!) }))
    : isTime ? hourTicks(...domain, HOUR).map((v) => ({ v, text: `${Math.round((v / HOUR) * 10) / 10}h` })) : niceTicks(...domain).map((v) => ({ v, text: String(v) })),
  )
  const cols = $derived<Col[]>(list.map((d, i) => ({ key: d, title: dayName(d), tick: String(Number(d.slice(8))), cells: [{ name: s?.name ?? '', text: values[i] === undefined ? '–' : s!.show(values[i]) }] })))
  const lines = $derived(c && s ? [middle(ix, s, c.with), middle(ix, s, c.without)] : [])
  /** The typical value, as one line for each stretch with it and each without. */
  const parts = $derived.by(() => {
    const out: { from: number; to: number; v: number }[] = []
    list.forEach((d, i) => {
      const v = days.has(d) ? lines[0] : lines[1]
      const at = out.at(-1)
      if (at?.v === v) at.to = i
      else out.push({ from: i, to: i, v })
    })
    return out
  })
</script>

{#if s && c && have.length}
  <Plot {cols} {domain} {ticks} flip={s.time} shade={list.map((d) => (days.has(d) ? name : undefined))} label="{s.name}, day by day, with and without {contextOf(context).label}" note="┄ {s.show(lines[0])} with it, {s.show(lines[1])} otherwise">
    {#snippet marks({ x, band, y })}
      {#each parts as p (p.from)}<line x1={x(p.from) - band / 2} x2={x(p.to) + band / 2} y1={y(p.v)} y2={y(p.v)} class="mid" />{/each}
      {#each values as v, i (list[i])}{#if v !== undefined}<circle cx={x(i)} cy={y(v)} r="4" style:fill="var(--{t?.colour ?? 'blue'})" stroke="var(--card)" stroke-width="1.5" />{/if}{/each}
    {/snippet}
  </Plot>
{/if}

<style>
  .mid {
    stroke: var(--ink);
    stroke-width: 1.5;
    stroke-dasharray: 3 2;
  }
</style>
