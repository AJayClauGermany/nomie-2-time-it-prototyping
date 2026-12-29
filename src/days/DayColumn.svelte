<script lang="ts">
  import { newId } from '../core/id'
  import { loosely } from '../core/about'
  import { giveOfSpan, life } from '../core/span'
  import { clamp, clock as clockText, HOUR, human, MIN, minuteOf, offsetAt } from '../core/time'
  import type { Span } from '../core/types'
  import { drag } from '../inputs/gestures'
  import { clock } from '../state/clock.svelte'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import { ui } from '../ui/ui.svelte'

  /** A calendar column. Tap an empty hour to add something, drag the ends of a block to correct it. */
  let { day }: { day: string } = $props()
  const PX = 44
  const from = $derived(store.ix.calendar.begins(day))
  // A day that goes by sleep can be long or short. Today is as long as it has become.
  const until = $derived(Math.min(from + 40 * HOUR, Math.max(store.ix.calendar.ends(day), day === store.today ? clock.minute + HOUR : 0, from + 6 * HOUR)))
  const hours = $derived((until - from) / HOUR)
  /** Full hours, wherever the day began. */
  const lines = $derived.by(() => {
    const first = from + ((60 - (minuteOf(from) % 60)) % 60) * MIN
    return Array.from({ length: Math.floor((until - first) / HOUR) + 1 }, (_, i) => ({ at: first + i * HOUR, hour: Math.floor(minuteOf(first + i * HOUR) / 60) }))
  })
  const y = (ms: number) => ((clamp(ms, from, until) - from) / HOUR) * PX
  const end = (s: Span) => s.end ?? clock.minute
  const h12 = $derived(store.settings.hour12)

  /** Blocks that overlap stand beside each other. */
  const blocks = $derived.by(() => {
    const list = store.ix.spans.filter((s) => end(s) > from && s.start < until)
    const lanes: number[] = []
    const out = list.map((s) => {
      let lane = lanes.findIndex((e) => e <= s.start)
      if (lane < 0) lane = lanes.push(0) - 1
      lanes[lane] = end(s)
      return { s, lane }
    })
    return { list: out, lanes: Math.max(1, lanes.length) }
  })
  const notes = $derived(store.ix.notes.filter((n) => !n.span && n.at >= from && n.at < until))
  let draft = $state<{ from: number; to: number } | null>(null)
  const timers = $derived(store.trackers.filter((t) => t.type === 'timer'))
  const snap = (ms: number) => Math.round(ms / (5 * MIN)) * 5 * MIN

  function add(tag: string) {
    if (!draft) return
    const { from: a, to: b } = draft
    const undo = store.step(() => store.put('span', newId(a), { tag, start: a, off: offsetAt(a), end: b, endOff: offsetAt(b) }))
    say(`${store.tracker(tag).label} added`, undo)
    draft = null
  }
  let base = 0
  let undo: (() => void) | undefined
  const edge = (s: Span, which: 'start' | 'end') =>
    drag({
      start: () => {
        base = which === 'start' ? s.start : end(s)
        undo = store.step(() => store.put('span', s.id, which === 'start' ? { start: s.start } : { end: s.end }))
      },
      move: (p) => {
        const ms = snap(base + (p.py / PX) * HOUR)
        const now = store.get('span', s.id)
        if (!now) return
        if (which === 'start' && ms < end(now)) store.put('span', s.id, { start: ms, off: offsetAt(ms) })
        else if (which === 'end' && ms > now.start && ms <= clock.now()) store.put('span', s.id, { end: ms, endOff: offsetAt(ms) })
      },
      end: (_, moved) => moved && say('Changed', undo),
    })
</script>

{#if draft}
  <div class="pick card stack">
    <b class="num">{clockText(minuteOf(draft.from), h12)} – {clockText(minuteOf(draft.to), h12)} <span class="dim">{human(draft.to - draft.from)}</span></b>
    <div class="scroll">{#each timers as t (t.tag)}<button type="button" class="chip" onclick={() => add(t.tag)}>{t.emoji} {t.label}</button>{/each}<button type="button" class="chip" onclick={() => (draft = null)}>Cancel</button></div>
  </div>
{/if}
<div class="col" style:height="{hours * PX}px">
  {#each lines as l (l.at)}<div class={['hour', { midnight: l.hour === 0 }]} style:top="{((l.at - from) / HOUR) * PX}px"><span class="num dim">{l.hour % 2 ? '' : clockText(l.hour * 60, h12)}</span></div>{/each}
  <button
    type="button" class="field" aria-label="Add at a time"
    onclick={(e) => {
      const r = e.currentTarget.getBoundingClientRect()
      const at = snap(from + ((e.clientY - r.top) / PX) * HOUR - 15 * MIN)
      draft = { from: at, to: Math.min(at + HOUR, Math.max(at + 5 * MIN, clock.now())) }
      if (at > clock.now()) draft = null
    }}
  ></button>
  {#if draft}
    <div class="draft" style:top="{y(draft.from)}px" style:height="{y(draft.to) - y(draft.from)}px">
      <i {@attach drag({ start: () => void (base = draft!.from), move: (p) => (draft = { from: Math.min(snap(base + (p.py / PX) * HOUR), draft!.to - 5 * MIN), to: draft!.to }) })}></i>
      <i class="b" {@attach drag({ start: () => void (base = draft!.to), move: (p) => (draft = { from: draft!.from, to: Math.max(snap(base + (p.py / PX) * HOUR), draft!.from + 5 * MIN) }) })}></i>
    </div>
  {/if}
  {#each blocks.list as { s, lane } (s.id)}
    {const t = $derived(store.tracker(s.tag))}
    {const high = $derived(Math.max(3, y(end(s)) - y(s.start)))}
    {const l = $derived(life(s, store.ix.bySpan.get(s.id) ?? [], clock.minute))}
    <div class="block" style:--c="var(--{t.colour})" style:top="{y(s.start)}px" style:height="{high}px" style:left="calc(52px + (100% - 56px) * {lane / blocks.lanes})" style:width="calc((100% - 56px) / {blocks.lanes} - 3px)">
      <button type="button" onclick={() => ui.show({ kind: 'span', id: s.id })} aria-label="{t.label}, {loosely(human, l.active, giveOfSpan(s, l.active))}">
        {#if high > 17}<b class="cut">{t.emoji} {t.label}</b>{/if}{#if high > 38}<span class="num small">{loosely(human, l.active, giveOfSpan(s, l.active))}</span>{/if}
      </button>
      {#each l.laps as lap (lap.to)}<s style:top="{y(lap.to) - y(s.start)}px"></s>{/each}
      {#if high > 26 && s.start >= from}<i {@attach edge(s, 'start')}></i>{/if}
      {#if high > 26 && s.end !== undefined && s.end <= until}<i class="b" {@attach edge(s, 'end')}></i>{/if}
    </div>
  {/each}
  {#each notes as n (n.id)}<button type="button" class="note" style:top="{y(n.at) - 10}px" aria-label="Note: {n.text}" title={n.text} onclick={() => ui.show({ kind: 'note', id: n.id })}></button>{/each}
  {#if clock.minute >= from && clock.minute < until}<div class="now" style:top="{y(clock.minute)}px"></div>{/if}
</div>

<style>
  .pick {
    position: sticky;
    top: calc(8px + var(--safe-t));
    z-index: 4;
    gap: 8px;
    box-shadow: 0 6px 24px rgb(0 0 0 / 0.16);
  }
  .col {
    position: relative;
    margin: 8px 0 20px;
  }
  .hour {
    position: absolute;
    inset: auto 0;
    border-top: 1px solid var(--line);
    pointer-events: none;
  }
  .midnight {
    border-top: 1px dashed var(--dim);
  }
  .hour span {
    position: absolute;
    top: -9px;
    font-size: 0.76rem;
    background: var(--page);
    padding-right: 6px;
  }
  .field {
    position: absolute;
    inset: 0 0 0 48px;
  }
  .block,
  .draft {
    position: absolute;
    border-radius: 6px;
    overflow: hidden;
    background: color-mix(in oklab, var(--c, var(--accent)) 30%, var(--card));
    border-left: 4px solid var(--c, var(--accent));
  }
  .draft {
    left: 52px;
    right: 4px;
    outline: 2px dashed var(--accent);
    background: color-mix(in oklab, var(--accent) 22%, transparent);
    z-index: 2;
  }
  .block button {
    position: absolute;
    inset: 0;
    padding: 1px 8px;
    display: grid;
    align-content: start;
    font-size: 0.86rem;
    line-height: 1.25;
  }
  .block i,
  .draft i {
    position: absolute;
    top: 0;
    left: 30%;
    right: 30%;
    height: 14px;
    cursor: ns-resize;
  }
  .block i::after,
  .draft i::after {
    content: '';
    position: absolute;
    left: calc(50% - 14px);
    top: 3px;
    width: 28px;
    height: 3px;
    border-radius: 2px;
    background: var(--ink);
    opacity: 0.35;
  }
  .block .b,
  .draft .b {
    top: auto;
    bottom: 0;
  }
  .b::after {
    top: 8px !important;
  }
  s {
    position: absolute;
    left: 0;
    right: 0;
    height: 1px;
    background: var(--c);
  }
  .note {
    position: absolute;
    left: 38px;
    width: 20px;
    height: 20px;
    z-index: 1;
  }
  .note::after {
    content: '';
    position: absolute;
    inset: 5px;
    border-radius: 50%;
    background: var(--ink);
    border: 2px solid var(--page);
    box-sizing: content-box;
    margin: -2px;
  }
  .now {
    position: absolute;
    left: 44px;
    right: 0;
    border-top: 2px solid var(--red);
    pointer-events: none;
    z-index: 2;
  }
</style>
