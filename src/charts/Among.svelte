<script lang="ts">
  import type { Index } from '../core/index'
  import { middle, series } from '../core/insights'
  import { among, differing, LIMIT, staysOf, type Kind } from '../core/among'
  import { quantile } from '../core/stats'
  import { nounText } from '../state/nouns'
  import { store } from '../state/store.svelte'
  import { ui } from '../ui/ui.svelte'
  import { dayName } from './charts'
  /** Places, or people, one below the other, with a dot for each day. */
  let { kind, ix, name, id, here, title = false }: {
    kind: Kind
    ix: Index
    /** Only those of one context. */
    name?: string
    /** What to compare. Without it, one can be chosen. */
    id?: string
    /** The one this is about. */
    here?: string
    title?: boolean
  } = $props()
  const stays = $derived(staysOf(ix, kind, name))
  const enough = $derived(stays.at.length > 1 && (!here || stays.at.some((o) => o.names.includes(here))))
  const all = $derived(enough ? series(ix, store.settings.hour12, true).filter((s) => !id || s.id === id).map((s) => among(ix, s, stays)) : [])
  const found = $derived(enough && !id ? differing(ix, all, kind === 'person' ? here : undefined) : [])
  /** What differs most comes first, then the rest as it was. Only what is known of two. */
  const list = $derived.by(() => {
    const first = [...new Set(found.map((f) => f.series.id))]
    const at = (x: string) => (first.includes(x) ? first.indexOf(x) : first.length)
    return all.filter((x) => (id ? true : x.list.length > 1 && (!here || x.list.some((o) => o.names.includes(here))))).sort((a, b) => at(a.series.id) - at(b.series.id))
  })
  let picked = $state('')
  const now = $derived(list.find((x) => x.series.id === picked) ?? list[0])
  const s = $derived(now?.series)
  /** Of two, both: one differs from the other as much as the other from the one. */
  const sure = $derived(found.filter((f) => f.series.id === s?.id && f.q < LIMIT[kind]).flatMap((f) => [f.one, ...(f.others.length === 1 ? f.others : [])]).map((o) => o.name))
  const colour = $derived(store.tracker(s?.tag ?? '').colour)
  const usual = $derived(s && now.otherwise.length >= 5 ? middle(ix, s, now.otherwise) : undefined)

  /** Those seen most, the one this is about, and any that stands out. The others can be asked for. */
  const MOST = 6
  let more = $state(false)
  const shown = $derived((now?.list ?? []).filter((o, i) => more || i < MOST || sure.includes(o.name) || (here && o.names.includes(here))))
  const hidden = $derived((now?.list.length ?? 0) - shown.length)

  let width = $state(320)
  const R = 4
  const domain = $derived.by((): [number, number] => {
    const v = [...shown.flatMap((p) => p.days.map((d) => d[1])), ...(usual === undefined ? [] : [usual])]
    return [Math.min(...v), Math.max(...v)]
  })
  const x = (v: number) => R + 1 + ((v - domain[0]) / (domain[1] - domain[0] || 1)) * (width - 2 * R - 2)
  /** How many dots one has above each other, at most. */
  const pile = (days: [string, number][]) => Math.max(1, ...[...Map.groupBy(days, (d) => Math.round(x(d[1]) / (2 * R))).values()].map((l) => l.length))
  /** Closer together if there are many, so that all fit on a phone. */
  const gap = $derived(Math.min(2 * R, (shown.length > 3 ? 48 : 80) / Math.max(1, ...shown.map((o) => pile(o.days)))))
  const rows = $derived(shown.map((p) => {
    const mid = middle(ix, s, p.days.map((d) => d[1]))
    const taken: number[] = []
    const dots = p.days.map(([day, v]) => {
      const cx = x(v)
      const n = taken.filter((t) => Math.abs(t - cx) < 2 * R).length
      taken.push(cx)
      return { day, cx, off: (n % 2 ? -1 : 1) * Math.ceil(n / 2) * gap, text: `${dayName(day)}: ${s.show(v)}` }
    })
    const H = Math.max(32, 2 * Math.max(...dots.map((d) => Math.abs(d.off))) + 2 * R + 6)
    return { ...p, H, mid, dots, range: [quantile(p.days.map((d) => d[1]), 0), quantile(p.days.map((d) => d[1]), 1)] }
  }).sort((a, b) => b.mid - a.mid))
</script>

{#if now && rows.length > 1}
  <section class="stack tight">
    {#if title}<h3>{kind === 'place' ? 'Place by place' : 'Person by person'}</h3>{/if}
    {#if !id && list.length > 1}
      <label class="small dim">Compare
        <select value={s.id} onchange={(e) => (picked = e.currentTarget.value)}>{#each list as l (l.series.id)}<option value={l.series.id}>{l.series.name}</option>{/each}</select>
      </label>
    {/if}
    <div class="rows" bind:clientWidth={width}>
      {#each rows as r (r.name)}
        <button type="button" class="place" aria-current={here && r.names.includes(here) ? 'true' : undefined} onclick={() => ui.show({ kind: 'noun', name: r.name })}>
          <span class="row spread"><span class={['cut', { on: (id && here && r.names.includes(here)) || sure.includes(r.name) }]}>{r.names.map(nounText).join(' ')}{#if sure.includes(r.name)}<span class="sr">, more than chance</span>{/if}</span><span class="num"><b>{s.show(r.mid)}</b> <span class="small dim">{r.days.length === 1 ? '1 day' : `${r.days.length} days`}</span></span></span>
          <svg {width} height={r.H} role="img" aria-label="From {s.show(r.range[0])} to {s.show(r.range[1])}">
            <line x1="0" x2={width} y1={r.H / 2} y2={r.H / 2} class="grid" />
            {#if usual !== undefined}<line x1={x(usual)} x2={x(usual)} y1="0" y2={r.H} class="usual" />{/if}
            {#each r.dots as d (d.day)}<circle cx={d.cx} cy={r.H / 2 + d.off} r={R} style:fill="var(--{colour})" class="dot"><title>{d.text}</title></circle>{/each}
            <line x1={x(r.mid)} x2={x(r.mid)} y1="2" y2={r.H - 2} class="mid" />
          </svg>
        </button>
      {/each}
    </div>
    {#if hidden}<button type="button" class="button small quiet start" onclick={() => (more = true)}>{hidden} more</button>{/if}
    <div class="row spread small dim num"><span>{s.show(domain[0])}</span><span>{s.show(domain[1])}</span></div>
    <p class="small dim">A dot for each day{usual === undefined ? '' : `, ┄ ${s.show(usual)} ${kind === 'place' ? 'otherwise' : 'without any of them'}`}.{now.night ? ` Nights count for ${kind === 'place' ? 'where they began' : 'the day before'}.` : ''}{#if !id}{' '}{sure.length ? 'Bold: more than chance would explain.' : 'Nothing here is more than chance would explain.'}{/if}</p>
  </section>
{/if}

<style>
  .tight {
    gap: 6px;
  }
  .start {
    justify-self: start;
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
  .place[aria-current] {
    width: calc(100% + 16px);
    margin: 0 -8px;
    padding-inline: 8px;
    border-radius: 10px;
    background: var(--sunk);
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
