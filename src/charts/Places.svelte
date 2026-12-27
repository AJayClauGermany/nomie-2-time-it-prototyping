<script lang="ts">
  import type { Index } from '../core/index'
  import { middle, series } from '../core/insights'
  import { byPlace, findPlaces, staysOf } from '../core/places'
  import { quantile } from '../core/stats'
  import { nounText } from '../state/nouns'
  import { store } from '../state/store.svelte'
  import { ui } from '../ui/ui.svelte'
  import { dayName } from './charts'
  /** The places something led to, one below the other, with a dot for each day there. */
  let { ix, name, id, here, title = false }: {
    ix: Index
    /** Only those of one context. */
    name?: string
    /** What to compare. Without it, one can be chosen. */
    id?: string
    /** The place this is about. */
    here?: string
    title?: boolean
  } = $props()
  const stays = $derived(staysOf(ix, name))
  const enough = $derived(stays.at.size > 1 && (!here || stays.at.has(here)))
  const all = $derived(enough ? series(ix, store.settings.hour12, true) : [])
  const found = $derived(enough && !id ? findPlaces(ix, all, name) : [])
  /** What differs most comes first, then the rest as it was. Only what is known of two places. */
  const list = $derived.by(() => {
    const first = [...new Set(found.map((f) => f.series.id))]
    const at = (x: string) => (first.includes(x) ? first.indexOf(x) : first.length)
    return all.map((s) => byPlace(ix, s, stays)).filter((x) => (id ? x.series.id === id : x.places.length > 1 && (!here || x.places.some((p) => p.name === here)))).sort((a, b) => at(a.series.id) - at(b.series.id))
  })
  let picked = $state('')
  const now = $derived(list.find((x) => x.series.id === picked) ?? list[0])
  const s = $derived(now?.series)
  /** Of two, both: one differs from the other as much as the other from the one. */
  const sure = $derived(found.filter((f) => f.series.id === s?.id && f.q < 0.1).flatMap((f) => [f.place, ...(f.others.length === 1 ? f.others : [])]).map((p) => p.name))
  const colour = $derived(store.tracker(s?.tag ?? '').colour)
  const usual = $derived(s && now.otherwise.length >= 5 ? middle(ix, s, now.otherwise) : undefined)

  let width = $state(320)
  const R = 4
  const domain = $derived.by((): [number, number] => {
    const v = [...(now?.places.flatMap((p) => p.days.map((d) => d[1])) ?? []), ...(usual === undefined ? [] : [usual])]
    return [Math.min(...v), Math.max(...v)]
  })
  const x = (v: number) => R + 1 + ((v - domain[0]) / (domain[1] - domain[0] || 1)) * (width - 2 * R - 2)
  /** Room for the most days with the same value, above and below each other. */
  const most = $derived(Math.max(1, ...(now?.places ?? []).flatMap((p) => [...Map.groupBy(p.days, (d) => Math.round(x(d[1]) / (2 * R))).values()].map((l) => l.length))))
  const gap = $derived(Math.min(2 * R, 80 / most))
  const H = $derived(Math.max(36, most * gap + 12))
  const rows = $derived((now?.places ?? []).map((p) => {
    const mid = middle(ix, s, p.days.map((d) => d[1]))
    const taken: number[] = []
    const dots = p.days.map(([day, v]) => {
      const cx = x(v)
      const n = taken.filter((t) => Math.abs(t - cx) < 2 * R).length
      taken.push(cx)
      return { day, cx, cy: H / 2 + (n % 2 ? -1 : 1) * Math.ceil(n / 2) * gap, text: `${dayName(day)}: ${s.show(v)}` }
    })
    return { ...p, mid, dots, range: [quantile(p.days.map((d) => d[1]), 0), quantile(p.days.map((d) => d[1]), 1)] }
  }).sort((a, b) => b.mid - a.mid))
</script>

{#if now && rows.length > 1}
  <section class="stack tight">
    {#if title}<h3>Place by place</h3>{/if}
    {#if !id && list.length > 1}
      <label class="small dim">Compare
        <select value={s.id} onchange={(e) => (picked = e.currentTarget.value)}>{#each list as l (l.series.id)}<option value={l.series.id}>{l.series.name}</option>{/each}</select>
      </label>
    {/if}
    <div class="rows" bind:clientWidth={width}>
      {#each rows as r (r.name)}
        <button type="button" class="place" aria-current={r.name === here ? 'true' : undefined} onclick={() => ui.show({ kind: 'noun', name: r.name })}>
          <span class="row spread"><span class={['cut', { on: (id && r.name === here) || sure.includes(r.name) }]}>{nounText(r.name)}{#if sure.includes(r.name)}<span class="sr">, more than chance</span>{/if}</span><span class="num"><b>{s.show(r.mid)}</b> <span class="small dim">{r.days.length === 1 ? '1 day' : `${r.days.length} days`}</span></span></span>
          <svg {width} height={H} role="img" aria-label="From {s.show(r.range[0])} to {s.show(r.range[1])}">
            <line x1="0" x2={width} y1={H / 2} y2={H / 2} class="grid" />
            {#if usual !== undefined}<line x1={x(usual)} x2={x(usual)} y1="0" y2={H} class="usual" />{/if}
            {#each r.dots as d (d.day)}<circle cx={d.cx} cy={d.cy} r={R} style:fill="var(--{colour})" class="dot"><title>{d.text}</title></circle>{/each}
            <line x1={x(r.mid)} x2={x(r.mid)} y1="2" y2={H - 2} class="mid" />
          </svg>
        </button>
      {/each}
    </div>
    <div class="row spread small dim num"><span>{s.show(domain[0])}</span><span>{s.show(domain[1])}</span></div>
    <p class="small dim">A dot for each day{usual === undefined ? '' : `, ┄ ${s.show(usual)} otherwise`}.{#if !id}{' '}{sure.length ? 'Bold: more than chance would explain.' : 'Nothing here is more than chance would explain.'}{/if}</p>
  </section>
{/if}

<style>
  .tight {
    gap: 6px;
  }
  .rows {
    min-width: 0;
  }
  .place {
    display: block;
    width: 100%;
    padding: 6px 0 2px;
    text-align: left;
  }
  .place + .place {
    border-top: 1px solid var(--line);
  }
  .on {
    font-weight: 700;
  }
  svg {
    display: block;
  }
  .grid {
    stroke: var(--line);
  }
  .dot {
    stroke: var(--card);
    stroke-width: 1;
  }
  .mid {
    stroke: var(--ink);
    stroke-width: 2.5;
    stroke-linecap: round;
  }
  .usual {
    stroke: var(--dim);
    stroke-width: 1.5;
    stroke-dasharray: 3 3;
  }
</style>
