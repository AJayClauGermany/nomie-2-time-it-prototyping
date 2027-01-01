<script lang="ts" module>
  import type { Place } from '../core/types'
  export interface Pin {
    id: string
    place: Pick<Place, 'lat' | 'lng'>
    name?: string
    /** One with a name only helps to find one's way. */
    only?: boolean
  }
  let land: Promise<string> | undefined
</script>

<script lang="ts">
  import { untrack } from 'svelte'
  import { cluster, flatten, outline, scaleBar, unflatten, viewOf, type View } from '../core/geo'
  import { streets, tile } from '../platform/tiles'
  import { store } from '../state/store.svelte'
  import { length } from '../state/measures'
  import Icon from '../ui/Icon.svelte'

  /** Where things were. It works without asking anyone, and then shows no streets. */
  let { pins, height = 280, label, onpick, onchoose }: {
    pins: Pin[]
    height?: number
    label: string
    /** One of the dots, with everything in it. */
    onpick?: (ids: string[]) => void
    /** Chooses whatever is in the middle. */
    onchoose?: (place: { lat: number; lng: number }) => void
  } = $props()
  let width = $state(340)
  const points = $derived(pins.map((p) => ({ ...flatten(p.place), pin: p })))
  const fit = $derived(viewOf((points.some((p) => !p.pin.only) ? points.filter((p) => !p.pin.only) : points).map(({ x, y }) => ({ x, y })), width, height))
  let own = $state<View | null>(null)
  const view = $derived(own ?? fit)
  const size = $derived(256 * 2 ** view.zoom)
  const px = (x: number) => (x - view.x) * size + width / 2
  const py = (y: number) => (y - view.y) * size + height / 2
  const dots = $derived(cluster(points.filter((p) => !p.pin.only), view))
  const names = $derived(points.filter((p) => p.pin.name && Math.abs(px(p.x) - width / 2) < width / 2 && Math.abs(py(p.y) - height / 2) < height / 2).slice(0, 12))
  const most = $derived(Math.max(1, ...dots.map((d) => d.of.length)))
  let path = $state('')
  land ??= import('../data/land.json').then((m) => outline(m.default))
  void land.then((d) => (path = d))
  const bar = $derived(scaleBar(view, unflatten(view).lat))

  const zoom = (by: number, at = { x: width / 2, y: height / 2 }) => {
    const v = untrack(() => view)
    const z = Math.max(0, Math.min(17, v.zoom + by))
    const [a, b] = [256 * 2 ** v.zoom, 256 * 2 ** z]
    // What is under the finger stays under it.
    own = { zoom: z, x: v.x + (at.x - width / 2) * (1 / a - 1 / b), y: v.y + (at.y - height / 2) * (1 / a - 1 / b) }
  }
  const shift = (dx: number, dy: number) => (own = { ...view, x: view.x - dx / size, y: Math.max(0, Math.min(1, view.y - dy / size)) })

  const fingers = new Map<number, { x: number; y: number }>()
  let moved = false
  function down(e: PointerEvent) {
    if (!fingers.size) moved = false
    fingers.set(e.pointerId, { x: e.offsetX, y: e.offsetY })
  }
  function move(e: PointerEvent) {
    const old = fingers.get(e.pointerId)
    if (!old) return
    const now = { x: e.offsetX, y: e.offsetY }
    if (!moved && Math.hypot(now.x - old.x, now.y - old.y) < 5) return
    // Only once it is a drag, or a dot could no longer be tapped.
    if (!moved) (e.currentTarget as Element).setPointerCapture(e.pointerId)
    moved = true
    const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1]
    if (other) zoom(Math.log2(Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(old.x - other.x, old.y - other.y))), { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 })
    else shift(now.x - old.x, now.y - old.y)
    fingers.set(e.pointerId, now)
  }
  const up = (e: PointerEvent) => fingers.delete(e.pointerId)
  function keys(e: KeyboardEvent) {
    const by = ({ ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] } as Record<string, [number, number]>)[e.key]
    if (by) shift(...by)
    else if (e.key === '+' || e.key === '=') zoom(1)
    else if (e.key === '-') zoom(-1)
    else return
    e.preventDefault()
  }

  const on = streets.on()
  const tiles = $derived.by(() => {
    if (!on) return []
    const z = Math.round(view.zoom)
    const n = 2 ** z
    const s = size / n
    const out: { key: string; z: number; x: number; y: number; left: number; top: number; s: number }[] = []
    for (let x = Math.floor((view.x - width / 2 / size) * n); x * s < (view.x + width / 2 / size) * size; x++) for (let y = Math.max(0, Math.floor((view.y - height / 2 / size) * n)); y < n && y * s < (view.y + height / 2 / size) * size; y++) out.push({ key: `${z}/${x}/${y}`, z, x: ((x % n) + n) % n, y, left: px(x / n), top: py(y / n), s })
    return out.slice(0, 40)
  })
</script>

<div class="map" style:height="{height}px" bind:clientWidth={width}>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (arrow keys move it, and the list of places says the same) -->
  <svg {width} {height} role="application" aria-label="{label}. Arrow keys move it, plus and minus change its size" tabindex="0" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onpointerleave={up} onkeydown={keys} onwheel={(e) => (e.preventDefault(), zoom(-e.deltaY / 300, { x: e.offsetX, y: e.offsetY }))}>
    {#each [-1, 0, 1] as k (k)}<path d={path} class="land" transform="translate({px(k)} {py(0)}) scale({size / 1000})" />{/each}
    {#each tiles as t (t.key)}{#await tile(t.z, t.x, t.y) then url}<image href={url} x={t.left} y={t.top} width={t.s + 0.5} height={t.s + 0.5} class="street" />{:catch}{''}{/await}{/each}
    {#each dots as d, i (i)}
      {const r = $derived(6 + 10 * Math.sqrt(d.of.length / most))}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the list below says the same) -->
      <g onclick={() => !moved && onpick?.(d.of.map((x) => x.pin.id))}><circle cx={px(d.x)} cy={py(d.y)} r="22" fill="transparent" /><circle cx={px(d.x)} cy={py(d.y)} {r} class="dot" />{#if d.of.length > 1 && r > 9}<text x={px(d.x)} y={py(d.y) + 4} text-anchor="middle" class="n">{d.of.length}</text>{/if}</g>
    {/each}
    {#each names as p (p.pin.id)}{#if p.pin.only}<circle cx={px(p.x)} cy={py(p.y)} r="3" class="known" />{/if}<text x={px(p.x)} y={py(p.y) - (p.pin.only ? 8 : 20)} text-anchor="middle" class="name">{p.pin.name}</text>{/each}
    {#if onchoose}<path d="M{width / 2 - 14} {height / 2}h28M{width / 2} {height / 2 - 14}v28" class="cross" />{/if}
    <g transform="translate(10 {height - 12})"><path d="M0 -5v5h{bar.px}v-5" class="bar" /><text x={bar.px + 6} y="0" class="name left">{length(bar.metres, store.settings.units)}</text></g>
  </svg>
  <div class="tools">
    <button type="button" aria-label="Closer" onclick={() => zoom(1)}><Icon name="plus" size={18} /></button>
    <button type="button" aria-label="Further away" onclick={() => zoom(-1)}>−</button>
    {#if own && pins.length}<button type="button" aria-label="Show all" onclick={() => (own = null)}><Icon name="full" size={18} /></button>{/if}
  </div>
  {#if on}<a class="by small" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>{/if}
</div>
{#if onchoose}<button type="button" class="button" onclick={() => onchoose(unflatten(view))}><Icon name="pin" size={16} /> What is in the middle</button>{/if}
{#if !on}<p class="small dim">No streets, since nobody was asked for them. <button type="button" class="link" onclick={() => (streets.allow(), location.reload())}>Get them from OpenStreetMap</button>, which then sees what part of the world you look at.</p>{/if}

<style>
  .map {
    position: relative;
    border-radius: 12px;
    overflow: hidden;
    background: color-mix(in oklab, var(--blue) 12%, var(--sunk));
  }
  svg {
    touch-action: none;
    cursor: grab;
    user-select: none;
    -webkit-user-select: none;
  }
  .land {
    fill: var(--card);
    stroke: var(--line);
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }
  .street {
    pointer-events: none;
  }
  .dot {
    fill: var(--accent);
    stroke: var(--card);
    stroke-width: 2;
    cursor: pointer;
  }
  .known {
    fill: var(--ink);
  }
  text {
    font-size: 12px;
    pointer-events: none;
  }
  .n {
    fill: var(--on-accent);
    font-weight: 700;
  }
  .name {
    fill: var(--ink);
    paint-order: stroke;
    stroke: var(--card);
    stroke-width: 3px;
    font-weight: 600;
  }
  .cross,
  .bar {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2;
  }
  .tools {
    position: absolute;
    top: 8px;
    right: 8px;
    display: grid;
    gap: 6px;
  }
  .tools button {
    width: 44px;
    height: 44px;
    display: grid;
    place-items: center;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--card);
    font-size: 1.2rem;
  }
  .by {
    position: absolute;
    right: 0;
    bottom: 0;
    padding: 2px 6px;
    background: var(--card);
  }
  .link {
    color: var(--accent);
    text-decoration: underline;
    min-height: 24px;
  }
</style>
