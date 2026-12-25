<script lang="ts">
  import type { InputProps } from './shared'
  /** Tap along with a pulse, a metronome or your steps. */
  let { tracker, value, set }: InputProps = $props()
  let taps = $state<number[]>([])
  const tap = () => {
    const now = performance.now()
    taps = [...taps.filter((t) => now - t < 12_000 && now - (taps.at(-1) ?? now) < 2500), now]
    if (taps.length < 4) return
    const gaps = taps.slice(1).map((t, i) => t - taps[i]).sort((a, b) => a - b)
    set(Math.round(60_000 / gaps[gaps.length >> 1]))
  }
</script>

<button type="button" style:--c="var(--{tracker.colour})" onpointerdown={tap} onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && !e.repeat && tap()}>
  <b class="num">{value ?? '–'}</b>
  <span class="small dim">{taps.length < 4 ? `Tap with the beat, ${4 - taps.length} more` : `per minute, from ${taps.length} taps`}</span>
  {#key taps.length}{#if taps.length}<i></i>{/if}{/key}
</button>

<style>
  button {
    position: relative;
    width: 100%;
    min-height: 92px;
    border-radius: 12px;
    background: var(--sunk);
    display: grid;
    place-content: center;
    text-align: center;
    overflow: hidden;
    touch-action: none;
  }
  b {
    font-size: 2rem;
    line-height: 1.1;
  }
  b,
  span {
    position: relative;
    z-index: 1;
  }
  i {
    position: absolute;
    inset: 0;
    margin: auto;
    width: 60px;
    height: 60px;
    border-radius: 50%;
    background: var(--c);
    animation: beat 0.5s ease-out forwards;
  }
  @keyframes beat {
    from {
      opacity: 0.5;
      scale: 0.6;
    }
    to {
      opacity: 0;
      scale: 2.4;
    }
  }
</style>
