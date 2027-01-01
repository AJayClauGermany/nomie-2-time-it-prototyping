<script lang="ts">
  import type { Part } from '../core/plugin'
  import type { PluginRow } from '../core/types'
  import { sandbox, type Sandbox } from '../platform/sandbox'
  import { clock } from '../state/clock.svelte'
  import { gateOf } from '../state/plugins.svelte'
  import { store } from '../state/store.svelte'
  /** Draws what a plugin answered, or gives it a frame if it is one of those that draw themselves. */
  let { plugin }: { plugin: PluginRow } = $props()
  let view = $state.raw<Part[] | null>(null)
  let error = $state('')
  let busy = $state(false)
  let values = $state<Record<string, string>>({})
  let height = $state(60)
  let frame = $state<HTMLIFrameElement>()
  let box: Sandbox | undefined
  let alive = true

  async function run(what: 'view' | 'act', id = '') {
    busy = true
    try {
      box ??= await sandbox(plugin.code, gateOf(plugin, true))
      if (!alive) return box.stop()
      const next = await box.run(what, { id, values })
      // A refresh in the background must not replace what someone is typing. An answer to their button may.
      for (const p of next) if (p.type === 'input' && (what === 'act' || values[p.id] === undefined)) values[p.id] = p.value ?? ''
      view = next
      error = ''
    } catch (e) {
      box?.stop()
      box = undefined
      error = e instanceof Error ? e.message : String(e)
    }
    busy = false
  }
  $effect(() => {
    if (plugin.kind !== 'logic') return
    // Again whenever something was logged, and after midnight.
    void store.version
    void Math.floor(clock.minute / 3_600_000)
    const t = setTimeout(() => void run('view'), view ? 600 : 0)
    return () => clearTimeout(t)
  })
  $effect(() => () => {
    alive = false
    box?.stop()
  })
  function load() {
    const { port1, port2 } = new MessageChannel()
    const gate = gateOf(plugin, true)
    let asked = 0
    port1.onmessage = (e: MessageEvent) => {
      const m = e.data as { ask?: unknown; id?: unknown; args?: object; height?: unknown } | null
      if (typeof m?.height === 'number') height = Math.min(600, Math.max(20, m.height))
      if (typeof m?.ask !== 'string' || ++asked > 300) return
      try {
        port1.postMessage({ answer: m.id, value: gate.call(m.ask, { ...m.args }) })
      } catch (x) {
        port1.postMessage({ answer: m.id, error: x instanceof Error ? x.message : String(x) })
      }
    }
    frame?.contentWindow?.postMessage(plugin.code, '*', [port2])
  }
  const groups = $derived.by(() => {
    // Buttons next to each other share a line.
    const out: Part[][] = []
    for (const p of view ?? []) {
      if (p.type === 'button' && out.at(-1)?.[0].type === 'button') out.at(-1)!.push(p)
      else out.push([p])
    }
    return out
  })
</script>

<section class="card stack" aria-label={plugin.name} aria-busy={busy}>
  <h3>{plugin.name}</h3>
  {#if plugin.kind === 'view'}
    <iframe bind:this={frame} title={plugin.name} src="./plugin.html" sandbox="allow-scripts" referrerpolicy="no-referrer" style:height="{height}px" onload={load}></iframe>
  {:else if error}
    <p class="small dim">{error}</p>
    <button type="button" class="button small" onclick={() => run('view')}>Try again</button>
  {:else if view}
    {#each groups as g, i (i)}
      {const p = $derived(g[0])}
      {#if p.type === 'text'}<p class={{ 'small': p.dim, dim: p.dim }}>{p.text}</p>
      {:else if p.type === 'number'}<p><span class="big num">{p.value}</span> <span class="dim">{p.label}</span></p>
      {:else if p.type === 'bars'}
        {const top = $derived(Math.max(...p.items.map((x) => x.value), 0.0001))}
        <figure>
          <div class="bars" role="img" aria-label="{p.label}: {p.items.map((x) => `${x.label} ${x.value}${p.unit ?? ''}`).join(', ')}">
            {#each p.items as x, k (k)}<div title="{x.label}: {x.value}{p.unit ?? ''}"><i style:height="{Math.max(0, x.value / top) * 100}%"></i><span class="num">{x.label}</span></div>{/each}
          </div>
          <figcaption class="small dim">{p.label}, up to {Math.round(top * 100) / 100}{p.unit ? ` ${p.unit}` : ''}</figcaption>
        </figure>
      {:else if p.type === 'input'}<label class="small dim">{p.label}<input inputmode={p.kind === 'number' ? 'decimal' : 'text'} bind:value={values[p.id]} /></label>
      {:else if p.type === 'button'}<div class="row wrap">{#each g as b (b)}{#if b.type === 'button'}<button type="button" class="button small" disabled={busy} onclick={() => run('act', b.id)}>{b.label}</button>{/if}{/each}</div>{/if}
    {/each}
  {:else}<p class="small dim">…</p>{/if}
</section>

<style>
  iframe {
    border: 0;
    width: 100%;
    border-radius: 10px;
  }
  .big {
    font-size: 1.9rem;
    font-weight: 700;
  }
  figure {
    margin: 0;
  }
  .bars {
    display: flex;
    align-items: stretch;
    gap: 2px;
    height: 110px;
  }
  .bars > div {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    align-items: center;
  }
  .bars i {
    width: min(100%, 24px);
    margin-top: auto;
    border-radius: 4px 4px 0 0;
    background: var(--accent);
  }
  .bars > div > span {
    flex: none;
    font-size: 0.7rem;
    color: var(--dim);
    border-top: 1px solid var(--line);
    width: 100%;
    text-align: center;
    padding-top: 2px;
  }
</style>
