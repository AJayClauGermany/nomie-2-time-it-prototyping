<script lang="ts">
  import { low } from '../lang/lang'
  import { clock as clockText, human, MIN, mod } from '../core/time'
  import { store } from '../state/store.svelte'
  import { dayName, dayTick, nights } from './charts'
  import Plot, { type Col } from './Plot.svelte'
  let { tag, days = 28 }: { tag: string; days?: number } = $props()
  const h12 = $derived(store.settings.hour12)
  const data = $derived(nights(store.past, tag, days))
  // The axis has whole hours of the clock, while the data is measured from the usual start.
  const lo = $derived(Math.min(...data.spans.map((s) => s.from), -60))
  const hi = $derived(Math.max(...data.spans.map((s) => s.to), 60))
  const step = $derived(hi - lo > 720 ? 240 : 120)
  const ticks = $derived.by(() => {
    const out: { v: number; text: string }[] = []
    for (let v = Math.floor(lo / step) * step - step; v <= hi + step; v += 1) if (mod(Math.round(data.mid + v), step) === 0 && v >= lo - step / 2 && v <= hi + step / 2) out.push({ v, text: clockText(Math.round(data.mid + v), h12).replace(':00', h12 ? '' : ':00') })
    return out
  })
  const cols = $derived<Col[]>(data.list.map((d, i) => {
    const own = data.spans.filter((s) => s.i === i)
    const at = (m: number) => clockText(data.mid + m, h12)
    return { key: d, title: dayName(d), tick: dayTick(d), cells: own.length ? [{ name: 'From', text: own.map((s) => `${at(s.from)}–${at(s.to)}`).join(', ') }, { name: 'in all', text: human(own.reduce((a, s) => a + (s.to - s.from) * MIN, 0)) }] : [{ name: 'From', text: '–' }, { name: 'in all', text: '' }] }
  }))
</script>

<Plot {cols} domain={[Math.min(lo, ticks[0]?.v ?? lo), Math.max(hi, ticks.at(-1)?.v ?? hi)]} {ticks} flip height={220} label="When {low(store.tracker(tag).label)} started and ended, last {days} days">
  {#snippet marks({ x, bar, y, on })}
    {#each data.spans as s (s.span.id)}
      <rect x={x(s.i) - Math.min(bar, 16) / 2} width={Math.min(bar, 16)} y={y(s.from)} height={Math.max(3, y(s.to) - y(s.from))} rx={Math.min(4, bar / 2)} style:fill="var(--{store.tracker(tag).colour})" opacity={on < 0 || on === s.i ? 1 : 0.55} />
    {/each}
  {/snippet}
</Plot>
