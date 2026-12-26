<script lang="ts">
  import { readStop } from '../core/stops'
  import type { Stop, Tracker } from '../core/types'
  import { store } from '../state/store.svelte'
  import Icon from './Icon.svelte'
  /** Words along a scale. They only say what a number means: nothing that was logged changes. */
  let { t }: { t: Tracker } = $props()
  const edit = (f: Partial<Tracker>) => store.put('tracker', t.tag, f)
  const stops = $derived(t.stops ?? [])
  const written = (s: Stop) => `${s.at}${s.pct ? '%' : ''}`
  let at = $state('')
  let label = $state('')
  const fresh = $derived(readStop(at, label))
  const set = (i: number, s: Stop | undefined) => edit({ stops: s ? stops.map((x, j) => (i === j ? s : x)) : stops.filter((_, j) => i !== j) })
  function add(e: SubmitEvent) {
    e.preventDefault()
    if (!fresh) return
    edit({ stops: [...stops, fresh] })
    at = label = ''
  }
</script>

<section>
  <h3>Words along it</h3>
  <p class="small dim">At a value such as <b>3</b>, or at a share such as <b>50%</b>, which moves along if the ends change. Only words: your numbers stay as they are.</p>
  <div class="two">
    <label class="small dim">Low end<input value={t.minLabel ?? ''} placeholder="Calm" onchange={(e) => edit({ minLabel: e.currentTarget.value.trim() || undefined })} /></label>
    <label class="small dim">High end<input value={t.maxLabel ?? ''} placeholder="Tense" onchange={(e) => edit({ maxLabel: e.currentTarget.value.trim() || undefined })} /></label>
  </div>
  {#each stops as s, i (i)}
    <div class="stop">
      <input class="num" aria-label="Where {s.label} is" value={written(s)} onchange={(e) => { const x = readStop(e.currentTarget.value, s.label); if (x) set(i, x); else e.currentTarget.value = written(s) }} />
      <input aria-label="Word at {written(s)}" value={s.label} maxlength="24" onchange={(e) => set(i, readStop(written(s), e.currentTarget.value))} />
      <button type="button" class="chip" aria-label="Remove {s.label}" onclick={() => set(i, undefined)}><Icon name="x" size={14} /></button>
    </div>
  {/each}
  <form class="stop" onsubmit={add}>
    <input class="num" aria-label="Where" bind:value={at} placeholder="50%" autocomplete="off" />
    <input aria-label="Word there" bind:value={label} placeholder="Half-way there" maxlength="24" autocomplete="off" />
    <button class="button small" disabled={!fresh}>Add</button>
  </form>
</section>

<style>
  section {
    display: grid;
    gap: 6px;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .stop {
    display: grid;
    grid-template-columns: 76px 1fr auto;
    gap: 6px;
    align-items: center;
  }
  .stop .chip {
    padding: 0 10px;
  }
</style>
