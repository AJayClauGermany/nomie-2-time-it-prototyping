<script lang="ts">
  import { untrack } from 'svelte'
  import { insideOf, readValue, token, tokens, toTag } from '../core/text'
  import { arithmetic } from '../core/text'
  import { clock as clockText, minuteOf } from '../core/time'
  import { inline } from '../core/markdown'
  import { isUnder, lineOf } from '../core/tree'
  import { amount, isMeasure, neat } from '../core/units'
  import { controlFor } from '../inputs/registry'
  import type { Answer } from '../inputs/shared'
  import { write } from '../state/actions'
  import { answerOf, withUnit } from '../state/asks.svelte'
  import { slotsOf, split } from '../core/brackets'
  import { world } from '../state/reading'
  import { follow, kindsOf, meaning, open, partsOf, recipe, usedWith } from '../state/log'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import Icon from './Icon.svelte'
  import Kinds from './Kinds.svelte'
  import Parts from './Parts.svelte'
  import { ui, type SheetState } from './ui.svelte'

  /** Logs one thing: which kind, how much, and what is in it. Everything but the last button can be left out. */
  let { log }: { log: Extract<SheetState, { kind: 'log' }> } = $props()
  const top = untrack(() => log.tag)
  const note = untrack(() => (log.note ? store.get('note', log.note) : undefined))
  const old = note && tokens(note.text).find((t) => t.type === 'tracker' && (t.name === top || isUnder(t.name, top)))
  /** People and contexts in the brackets are not asked for here, and are kept as they are. */
  const kept = note && old?.parts ? insideOf(note.text, { ...old, parts: old.parts.filter((p) => p.type !== 'tracker') }) : ''
  const read = (inside: string) => tokens(inside).filter((t) => t.type === 'tracker').map((t) => ({ tag: t.name, text: t.raw ?? '', inside: insideOf(inside, t) }))

  let name = $state(old?.name ?? top)
  let value = $state<Answer>(old ? answerOf(old) : null)
  let parts = $state(old && note ? read(insideOf(note.text, old)) : [])
  let more = $state(untrack(() => log.more ?? note?.more))
  let other = $state('')

  const t = $derived(store.tracker(name))
  // One that was logged with a quick tap can still turn out to be the same as before. Not if others already go on with it.
  const before = note?.more ? store.get('note', note.more) : note && follow(note.id).length ? undefined : open(top, note)
  const last = recipe(top)
  const usual = untrack(() => store.ix.usual(top))
  const has = (tag: string) => parts.some((p) => p.tag === tag)
  const offered = $derived([...new Set([...partsOf(name), ...usedWith(top).slice(0, 10)])])
  const made = $derived(offered.length > 0 || parts.length > 0)
  const names = $derived(store.trackers.filter((x) => !['timer', 'form'].includes(x.type) && x.tag !== top))

  const toggle = (tag: string) => (parts = has(tag) ? parts.filter((p) => p.tag !== tag) : [...parts, { tag, text: '', inside: '' }])
  const amountOf = (tag: string) => {
    const known = last && tokens(last.inside).find((p) => p.name === tag)?.raw
    const unit = store.tracker(tag).unit
    return known ?? (unit ? `18 ${unit}` : '2 slices')
  }
  function addOther(e: SubmitEvent) {
    e.preventDefault()
    const typed = other.trim().toLowerCase()
    const tag = names.find((x) => x.label.toLowerCase() === typed)?.tag ?? typed.split('.').map(toTag).filter(Boolean).join('.')
    if (tag && !has(tag)) toggle(tag)
    other = ''
  }

  /** All of it in one line, for whoever types faster than they tap. */
  let line = $state('')
  let odd = $state('')
  const slots = $derived(slotsOf(t))
  const example = $derived((last ? tokens(last.inside).map((p) => p.raw) : partsOf(name).slice(0, 2).map(amountOf)).filter(Boolean).join(' '))
  function fill() {
    const s = line.trim() ? split(line.trim(), t, world) : undefined
    odd = s?.left.length ? `“${s.left.join(' ')}” fits nowhere in it` : ''
    if (!s || s.left.length) return
    if (s.own !== undefined) value = answerOf(tokens(token(name, s.own))[0])
    const now = new Map(s.parts.map((p) => [p.tag, p.text]))
    parts = [...parts.map((p) => (now.has(p.tag) ? { ...p, text: now.get(p.tag)! } : p)), ...s.parts.filter((p) => !has(p.tag)).map((p) => ({ ...p, inside: '' }))]
  }

  const text = $derived.by(() => {
    const inside = [...parts.map((p) => {
      // A number alone gets its unit, so that it still means the same if the unit is changed one day.
      const v = readValue(p.text)
      return token(p.tag, v.kind === 'number' ? (v.unit ? p.text : (withUnit(store.tracker(p.tag), v.n) as string | number)) : p.text, p.inside)
    }), kept].filter(Boolean).join(' ')
    if (t.type === 'text') return `${value ?? ''} ${token(name, null, inside)}`.trim()
    if (Array.isArray(value)) return value.map((v, i) => token(name, v, i ? '' : inside)).join(' ')
    return token(name, withUnit(t, value) as string | number | null, inside)
  })
  /** What follows from what is in it, such as caffeine. */
  const follows = $derived.by(() => {
    const gives = lineOf(name).map((x) => store.byTag.get(x)?.gives).find(Boolean) ?? []
    const [own] = tokens(text).filter((x) => x.name === name)
    const amounts = own && store.ix.amounts(own)
    return gives.flatMap((g) => {
      const n = amounts ? arithmetic(g.formula, (x) => amounts.get(x) ?? null) : null
      return n === null ? [] : [`about ${amount(neat(n), store.ix.unit(g.tag))} ${store.tracker(g.tag).label.toLowerCase()}`]
    })
  })
  const needs = $derived(!['tick', 'text'].includes(t.type) && !parts.length)

  function save() {
    if (note && old) {
      const undo = store.step(() => store.put('note', note.id, { text: note.text.slice(0, old.from) + text + note.text.slice(old.to), more }))
      say('Changed', undo)
    } else write(text, more ? { more } : {})
    ui.close()
  }
</script>

<div class="stack">
  {#if before}
    <div class="stack tight" role="radiogroup" aria-label="A new one?">
      <button type="button" class="pick" role="radio" aria-checked={!more} onclick={() => (more = undefined)}><b>A new one</b></button>
      <button type="button" class="pick" role="radio" aria-checked={more === before.id} onclick={() => (more = before.id)}>
        <b>The same as at {clockText(minuteOf(before.at, before.off), store.settings.hour12)}</b> <span class="small dim">Not counted again</span><br /><span class="small"><Parts parts={inline(before.text)} links={false} /></span>
      </button>
    </div>
  {/if}

  {#if kindsOf(top).length || name !== top || !made}<Kinds {top} bind:name />{/if}

  {#if t.type !== 'tick' || (!made && !more)}
    {const View = $derived(controlFor(t).view)}
    <View tracker={t} {value} {usual} set={(v) => (value = v)} />
  {/if}

  {#if made}
    <section class="stack tight">
      <div class="row spread"><h3>What is in it</h3>
        {#if last && !parts.length && !more}<button type="button" class="button small" onclick={() => ((parts = read(last.inside)), name === top && (name = last.name))}><Icon name="check" size={16} /> Like last time</button>{/if}
      </div>
      {#if slots.length > 1}<input bind:value={line} oninput={fill} aria-label="All in one line" placeholder="All in one line: {example}" aria-invalid={!!odd} autocapitalize="off" autocomplete="off" />{#if odd}<p class="small warn" role="status">{odd}</p>{/if}{/if}
      <div class="row wrap">{#each offered as p (p)}<button type="button" class="chip" aria-pressed={has(p)} onclick={() => toggle(p)}>{store.tracker(p).emoji} {store.tracker(p).label}</button>{/each}</div>
      {#each parts as p (p.tag)}
        {const x = $derived(store.tracker(p.tag))}
        {const says = $derived(meaning(p.text, x))}
        <div class="part">
          <span class="grow cut">{x.emoji} {x.label}</span>
          <input class="num" bind:value={p.text} aria-label="How much {x.label.toLowerCase()}" placeholder={amountOf(p.tag)} autocapitalize="off" autocomplete="off" />
          <button type="button" class="chip" aria-label="Without {x.label.toLowerCase()}" onclick={() => toggle(p.tag)}><Icon name="x" size={14} /></button>
          {#if says}<span class={['small', 'says', says.ok ? 'dim' : 'warn']} role="status">{says.text}</span>{:else if x.unit && isMeasure(x.unit) && p.text && readValue(p.text).kind === 'number' && !/[a-z]/i.test(p.text)}<span class="small says dim">{x.unit}</span>{/if}
        </div>
      {/each}
      <form class="row" onsubmit={addOther}><input class="grow" bind:value={other} list="things" placeholder="Something else" aria-label="Something else" maxlength="60" autocomplete="off" /><button class="button small" disabled={!other.trim()}>Add</button></form>
      <datalist id="things">{#each names as x (x.tag)}<option value={x.label}></option>{/each}</datalist>
      {#if follows.length}<p class="small" role="status">{follows.join(', ')}</p>{/if}
    </section>
  {/if}

  <div class="row spread">
    <button type="button" class="button small quiet" onclick={() => ui.show({ kind: 'tracker', tag: store.byTag.has(name) ? name : top })}><Icon name="gear" size={16} /> Settings</button>
    <button type="button" class="button main" disabled={needs && value === null && !more} onclick={save}>{note ? 'Save' : more ? 'Went on with it' : 'Log it'}</button>
  </div>
</div>

<style>
  .tight {
    gap: 8px;
  }
  .pick {
    padding: 10px 12px;
    border: 1.5px solid var(--line);
    border-radius: 12px;
  }
  .pick[aria-checked='true'] {
    border-color: var(--ink);
  }
  .part {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
  }
  .part input {
    width: 130px;
  }
  .part .chip {
    padding: 0 10px;
  }
  .says {
    flex-basis: 100%;
    text-align: right;
    padding-right: 48px;
  }
  .warn {
    color: var(--warn);
  }
</style>
