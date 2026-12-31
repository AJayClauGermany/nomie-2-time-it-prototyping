<script lang="ts">
  import { givesAt, regive, ungive } from '../core/derive'
  import { arithmetic } from '../core/formula'
  import { toTag } from '../core/text'
  import { HOUR, human, MIN, parseLength } from '../core/time'
  import { lineOf, parentOf } from '../core/tree'
  import type { Give, Tracker } from '../core/types'
  import { amount, counted, densityOf, dimensionOf, isMeasure, neat, unitOf, waysOf } from '../core/units'
  import { clock } from '../state/clock.svelte'
  import { kindsOf } from '../state/log'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import { setUp } from '../state/trackers'
  import Icon from './Icon.svelte'
  import Packet from './Packet.svelte'
  import Past from './Past.svelte'
  import { ui } from './ui.svelte'
  /** The kinds something comes in, what it is made of, and how its units turn into each other. Folded until needed. */
  let { t }: { t: Tracker } = $props()
  const edit = (f: Partial<Tracker>) => store.put('tracker', t.tag, f)
  const kinds = $derived(kindsOf(t.tag))
  const up = $derived(parentOf(t.tag))
  let kind = $state('')
  function addKind(e: SubmitEvent) {
    e.preventDefault()
    const leaf = toTag(kind)
    if (leaf && !store.byTag.has(`${t.tag}.${leaf}`)) setUp(`${t.tag}.${leaf}`, { label: kind.trim() })
    kind = ''
  }

  const others = $derived(store.trackers.filter((x) => x.tag !== t.tag && !['timer', 'form'].includes(x.type)))
  const parts = $derived(t.parts ?? [])
  let all = $state(false)
  const offered = $derived(all || others.length <= 10 ? others : others.filter((x) => parts.includes(x.tag)))
  let part = $state('')
  function addPart(e: SubmitEvent) {
    e.preventDefault()
    const tag = part.split('.').map(toTag).filter(Boolean).join('.')
    if (!tag || tag === t.tag) return
    store.step(() => {
      if (!store.byTag.has(tag)) store.put('tracker', tag, { tag, label: part.trim(), emoji: '•', colour: t.colour, type: 'value', step: 1, min: 0, max: 1000, input: 'keypad' })
      if (!parts.includes(tag)) edit({ parts: [...parts, tag] })
    })
    part = ''
  }
  const toggle = (tag: string) => {
    const now = parts.includes(tag) ? parts.filter((x) => x !== tag) : [...parts, tag]
    edit({ parts: now.length ? now : undefined })
  }
  const every = $derived(t.gives ?? [])
  const gives = $derived(givesAt(every))
  const ok = (formula: string) => arithmetic(formula, (n) => (n === 'n' || store.ix.def(n) ? 1.5 : null)) !== null
  let to = $state('')
  let formula = $state('')
  function addGives(e: SubmitEvent) {
    e.preventDefault()
    if (!to || !ok(formula)) return
    edit({ gives: [...every, { tag: to, formula: formula.trim() }] })
    to = formula = ''
  }
  /** How often it was logged while a formula counted. Kinds with formulas of their own do not go by it. */
  const logged = (g: Give) => new Set(store.ix.of(t.tag).filter((s) => s.note && s.at >= (g.from ?? -Infinity) && lineOf(s.full ?? s.tag).find((x) => store.byTag.get(x)?.gives) === t.tag).map((s) => s.note!.id)).size
  /** Waits for an answer to whether what was logged changes too. Without a formula, it is to be removed. */
  let waiting = $state.raw<{ g: Give; formula?: string }>()
  const change = (g: Give, formula?: string) => {
    waiting = { g, formula }
    if (!logged(g)) answer(true)
  }
  function answer(old: boolean) {
    const { g, formula } = waiting!
    waiting = undefined
    say('Changed', store.step(() => edit({ gives: regive(every, g, formula, clock.now(), old) })))
  }
  const lasts = (text: string) => (/^\s*[\d.]+\s*$/.test(text) ? Number(text) * HOUR : (parseLength(text) ?? 0))

  const d = $derived(t.unit ? dimensionOf(t.unit) : undefined)
  const pours = $derived(d === 'mass' || d === 'volume')
  let size = $state('')
  let is = $state('')
  const read = $derived(/^\s*(\d+(?:[.,]\d+)?)\s*(\S.*)$/.exec(is))
  function addSize(e: SubmitEvent) {
    e.preventDefault()
    if (!size.trim() || !read) return
    edit({ sizes: [...(t.sizes ?? []).filter((s) => unitOf(s.name) !== unitOf(size)), { name: unitOf(size), n: Number(read[1].replace(',', '.')), unit: read[2].trim() }] })
    size = is = ''
  }
</script>

{#if t.unit && t.type !== 'timer' && isMeasure(t.unit)}
  <details>
    <summary><b>Units</b><span class="small dim">{(t.sizes ?? []).map((s) => `1 ${s.name} = ${amount(s.n, s.unit)}`).join(', ') || `Whatever you type becomes ${t.unit}`}</span></summary>
    <div class="in">
      <p class="small dim">Type <code>12oz</code> or <code>340g</code>: it is kept as you wrote it, and counted in {t.unit}. Household sizes can be added here.</p>
      {#each t.sizes ?? [] as s (s.name)}<div class="row spread"><span>1 {s.name} = {amount(s.n, s.unit)}</span><button type="button" class="chip" aria-label="Remove {s.name}" onclick={() => edit({ sizes: t.sizes!.filter((x) => x !== s) })}><Icon name="x" size={14} /></button></div>{/each}
      <form class="size" onsubmit={addSize}><span>1</span><input bind:value={size} aria-label="Name of the size" placeholder="mug" maxlength="20" autocomplete="off" /><span>=</span><input bind:value={is} aria-label="How much it is" placeholder={d === 'volume' ? '350 ml' : `20 ${t.unit}`} maxlength="20" autocomplete="off" /><button class="button small" disabled={!size.trim() || !read}>Add</button></form>
      {#if pours}<label class="small dim">One millilitre of it weighs, in grams<input type="number" min="0" step="any" value={t.density ?? ''} placeholder={densityOf(t.tag) ? `${densityOf(t.tag)}, known for ${t.label.toLowerCase()}` : 'Water is 1, oil 0.92, flour 0.53'} onchange={(e) => edit({ density: Number(e.currentTarget.value) || undefined })} /><span>Needed only to turn weight into volume</span></label>{/if}
    </div>
  </details>
{/if}

<details>
  <summary><b>Kinds</b><span class="small dim">{up ? `A kind of ${store.tracker(up).label.toLowerCase()}. ` : ''}{kinds.length ? kinds.map((k) => store.tracker(k).label).slice(0, 5).join(', ') : up ? '' : 'Such as chips → Lay’s → Cool Ranch'}</span></summary>
  <div class="in">
    <p class="small dim">Each counts for {t.label.toLowerCase()} too. Hold the tile to choose one, as exactly as you like. In a note: <code>#{t.tag}.{kinds[0]?.split('.').at(-1) ?? 'kind'}</code></p>
    <div class="row wrap">
      {#if up}<button type="button" class="chip" onclick={() => ui.show({ kind: 'tracker', tag: up })}><Icon name="up" size={14} /> {store.tracker(up).label}</button>{/if}
      {#each kinds as k (k)}<button type="button" class="chip" onclick={() => ui.show({ kind: 'tracker', tag: k })}>{store.tracker(k).label}</button>{/each}
    </div>
    <form class="row" onsubmit={addKind}><input class="grow" bind:value={kind} aria-label="New kind" placeholder="Another kind" maxlength="40" autocomplete="off" /><button class="button small" disabled={!toTag(kind)}>Add</button></form>
  </div>
</details>

{#if ['tick', 'value'].includes(t.type)}
  <details>
    <summary><b>On the packet</b><span class="small dim">{waysOf(store.tracker(t.tag).same).map((s) => counted(neat(s.n), s.unit)).join(' = ') || 'Its nutrition facts. From the grams follow the calories, and the other way round'}</span></summary>
    <div class="in"><Packet {t} /></div>
  </details>
{/if}

{#if !['timer', 'form', 'text'].includes(t.type)}
  <details>
    <summary><b>Made of</b><span class="small dim">{parts.length ? parts.map((p) => store.tracker(p).label).join(', ') : 'Such as a sandwich: bread, tomato'}</span></summary>
    <div class="in">
      <p class="small dim">Hold the tile to fill these in, each with its own amount{t.type === 'tick' ? '. A quick tap logs it without, and “Add details” is offered afterwards' : ''}. Leave out what you do not know.</p>
      <div class="row wrap">{#each offered as o (o.tag)}<button type="button" class="chip" aria-pressed={parts.includes(o.tag)} onclick={() => toggle(o.tag)}>{o.emoji} {o.label}</button>{/each}{#if offered.length < others.length}<button type="button" class="chip" onclick={() => (all = true)}>{others.length - offered.length} more</button>{/if}</div>
      <form class="row" onsubmit={addPart}><input class="grow" bind:value={part} aria-label="New part" placeholder="Something new" maxlength="40" autocomplete="off" /><button class="button small" disabled={!toTag(part)}>Add</button></form>
      {#if parts.length}
        <label class="row small"><input type="checkbox" checked={t.apart ?? false} onchange={(e) => edit({ apart: e.currentTarget.checked || undefined })} /><span>Keep the parts out of their own totals<br /><span class="dim">Off: water in a {t.label.toLowerCase()} also counts as water</span></span></label>
      {/if}
      <h3>Worked out from it</h3>
      {#each gives as g, i (i)}<div class="row spread"><label class="row grow"><span>{store.tracker(g.tag).label} =</span><input class="grow" value={g.formula} aria-label="How {store.tracker(g.tag).label.toLowerCase()} is worked out" autocapitalize="off" autocomplete="off" oninput={(e) => e.currentTarget.setAttribute('aria-invalid', String(!ok(e.currentTarget.value)))} onchange={(e) => { const next = e.currentTarget.value.trim(); if (next !== g.formula && ok(next)) change(g, next) }} /></label><button type="button" class="chip" aria-label="Remove" onclick={() => change(g)}><Icon name="x" size={14} /></button></div>{/each}
      <Past ask={waiting && `You logged this ${logged(waiting.g) === 1 ? 'once' : `${logged(waiting.g)} times`} with the formula before.`} {answer} kept={every.filter((g) => g.until !== undefined).map((g) => ({ until: g.until!, text: `${store.tracker(g.tag).label} = ${g.formula}`, drop: () => say('Changed', store.step(() => edit({ gives: ungive(every, g) }))) }))} />
      <form class="size gives" onsubmit={addGives}>
        <select bind:value={to} aria-label="What to work out"><option value="">Choose…</option>{#each others as o (o.tag)}<option value={o.tag}>{o.label}</option>{/each}</select><span>=</span>
        <input bind:value={formula} aria-label="How to work it out" placeholder={parts[0] ? `${parts[0]} * 10` : 'n * 80'} aria-invalid={!!formula && !ok(formula)} autocapitalize="off" autocomplete="off" /><button class="button small" disabled={!to || !ok(formula)}>Add</button>
      </form>
      <p class="small dim">Use the names of the parts, or <code>n</code> for how many. It works the other way round too: from {gives[0] ? store.tracker(gives[0].tag).label.toLowerCase() : 'the caffeine'} to what it is worked out from.</p>
    </div>
  </details>
  <details>
    <summary><b>Going on with it</b><span class="small dim">{t.lasts ? `For ${human(t.lasts)}` : 'Off. For a coffee you come back to'}</span></summary>
    <div class="in">
      <label class="row"><input type="checkbox" checked={!!t.lasts} onchange={(e) => edit({ lasts: e.currentTarget.checked ? 4 * HOUR : undefined })} /> A later one can be the same one</label>
      {#if t.lasts}<label class="small dim">Within, in hours<input value={t.lasts % HOUR ? `${Math.round(t.lasts / MIN)}m` : String(t.lasts / HOUR)} onchange={(e) => { const ms = lasts(e.currentTarget.value); if (ms > 0) edit({ lasts: ms }); else e.currentTarget.value = String(t.lasts! / HOUR) }} /><span>Then you are asked “a new one, or the same as at 9:10?”, and the same one is not counted twice</span></label>{/if}
    </div>
  </details>
{/if}

<style>
  details {
    border: 1px solid var(--line);
    border-radius: 12px;
  }
  summary {
    min-height: 52px;
    padding: 8px 14px;
    display: grid;
    align-content: center;
    cursor: pointer;
    list-style: none;
    position: relative;
    padding-right: 34px;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary::after {
    content: '';
    position: absolute;
    right: 18px;
    top: 50%;
    width: 8px;
    height: 8px;
    margin-top: -7px;
    border: solid var(--dim);
    border-width: 0 2px 2px 0;
    rotate: 45deg;
  }
  details[open] summary::after {
    rotate: 225deg;
    margin-top: -2px;
  }
  .in {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    padding: 0 14px 14px;
  }
  .size {
    display: grid;
    grid-template-columns: auto 1fr auto 1fr auto;
    gap: 6px;
    align-items: center;
  }
  .gives {
    grid-template-columns: 1fr auto 1fr auto;
  }
  .in .chip {
    min-width: 36px;
    justify-content: center;
  }
</style>
