<script lang="ts">
  import { clock as clockText, hms, human, MIN, minuteOf } from '../core/time'
  import type { Life } from '../core/span'
  import { store } from '../state/store.svelte'
  /** What a running timer shows besides its digits. */
  let { face, life, usual, big = false, aim, up = false }: { face: string; life: Life; usual?: number; big?: boolean; aim?: number; up?: boolean } = $props()

  const left = $derived((aim ?? 0) - life.active)
  const share = $derived(aim ? Math.max(0, Math.min(1, left / aim)) : 0)
  const until = $derived(clockText(minuteOf(life.current.to + left), store.settings.hour12))

  const laps = $derived([...life.laps, life.current])
  const longest = $derived(Math.max(1, ...laps.map((l) => l.active)))
  const part = $derived(usual ? life.active / usual : 0)
  // A ring a minute, then one for every five and every fifteen, so there is always room.
  const every = $derived(life.active < 40 * MIN ? MIN : life.active < 200 * MIN ? 5 * MIN : 15 * MIN)
  const rings = $derived(Math.floor(life.active / every))
  const gap = $derived(Math.min(3.6, 46 / (rings + 1)))
</script>

<div class={['face', face, { big, paused: life.isPaused, over: aim && left <= 0 }]}>
  {#if face === 'rings'}
    <svg class="tree" viewBox="-50 -50 100 100" aria-hidden="true">
      {#each { length: rings } as _, i}<circle r={(i + 1) * gap} class={{ fifth: (i + 1) % 5 === 0 }} />{/each}
      <circle r={(rings + (life.active % every) / every) * gap + 0.6} class="grow" />
      <circle r="1.4" class="core" />
    </svg>
  {/if}
  {#if aim && face === 'disc'}
    <svg class="disc" viewBox="-50 -50 100 100" aria-hidden="true">
      <circle r="48" class="rim" />
      {#if left > 0}<circle r="22.5" class="pie" pathLength="1" stroke-dasharray="{share} 1" />{/if}
    </svg>
  {/if}
  <div class="text">
    <span class="num time" role="timer">{#if aim && !up}{left > 0 ? hms(Math.ceil(left / 1000) * 1000) : `+${hms(-left)}`}{:else}{hms(life.active)}{/if}</span>
    <span class="dim small num">
      {#if life.isPaused}Paused{:else if aim && left > 0}{up ? `of ${human(aim)}, ` : ''}until {until}{:else if aim}{up ? `${human(-left)} over ${human(aim)}` : `over ${human(aim)}`}{:else if laps.length > 1}Lap {laps.length} · {hms(life.current.active)}{:else if usual}usually {human(usual)}{/if}
    </span>
  </div>
  {#if aim && face === 'bar'}
    <div class="bar" role="img" aria-label="{Math.round(share * 100)}% left"><i style:width="{share * 100}%"></i></div>
  {:else if face === 'usual' && usual}
    <div class="bar" role="img" aria-label="{Math.round(part * 100)}% of the usual {human(usual)}">
      <i style:width="{Math.min(100, part > 1 ? 100 / part : part * 100)}%"></i>{#if part > 1}<u style:width="{100 - 100 / part}%"></u>{/if}
    </div>
  {:else if face === 'laps'}
    <div class="laps" aria-hidden="true">
      {#each laps.slice(-14) as l, i (l.from)}<i class={{ now: i === Math.min(laps.length, 14) - 1 }} style:height="{Math.max(6, (l.active / longest) * 100)}%"></i>{/each}
    </div>
  {/if}
</div>

<style>
  .face {
    display: grid;
    gap: 8px;
  }
  .text {
    display: flex;
    align-items: baseline;
    gap: 10px;
    flex-wrap: wrap;
  }
  .time {
    font-size: 2.6rem;
    line-height: 1;
    font-weight: 700;
    letter-spacing: -0.03em;
  }
  .big .time {
    font-size: clamp(3.4rem, 21vw, 5.6rem);
  }
  .paused .time {
    opacity: 0.5;
  }
  .rings,
  .disc.face {
    grid-template-columns: auto 1fr;
    align-items: center;
    gap: 14px;
  }
  .rings.big,
  .disc.face.big {
    grid-template-columns: 1fr;
    justify-items: center;
  }
  .rings.big .text,
  .disc.big .text {
    justify-content: center;
  }
  .tree,
  svg.disc {
    width: 84px;
  }
  svg.disc {
    rotate: -90deg;
  }
  .disc .rim {
    stroke-width: 2;
    opacity: 0.5;
  }
  .disc .pie {
    stroke-width: 45;
    opacity: 1;
    /* Empties clockwise, like the hands of a clock take it away. */
    transform: scaleY(-1);
  }
  .over .rim {
    stroke: var(--ink);
    opacity: 1;
    stroke-width: 4;
  }
  .big .tree,
  .big svg.disc {
    width: min(62vw, 260px);
  }
  circle {
    fill: none;
    stroke: var(--c);
    stroke-width: 0.9;
    opacity: 0.6;
  }
  .fifth {
    stroke-width: 1.7;
    opacity: 1;
  }
  .grow {
    stroke-width: 1.3;
    opacity: 1;
    stroke-dasharray: 2 1.6;
  }
  .core {
    fill: var(--c);
    stroke: none;
    opacity: 1;
  }
  .bar {
    display: flex;
    gap: 2px;
    height: 10px;
    border-radius: 5px;
    overflow: hidden;
    background: color-mix(in oklab, var(--c) 22%, transparent);
  }
  .bar i {
    background: var(--c);
  }
  .bar u {
    background: var(--ink);
  }
  .laps {
    display: flex;
    align-items: flex-end;
    gap: 3px;
    height: 44px;
  }
  .big .laps {
    height: 120px;
  }
  .laps i {
    flex: 1;
    max-width: 26px;
    border-radius: 4px 4px 0 0;
    background: color-mix(in oklab, var(--c) 45%, transparent);
  }
  .laps .now {
    background: var(--c);
  }
</style>
