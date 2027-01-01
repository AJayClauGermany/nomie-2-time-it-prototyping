<script lang="ts">
  import type { Inline } from '../core/markdown'
  import { wordFor } from '../core/stops'
  import type { Token } from '../core/text'
  import { clock as clockText, human } from '../core/time'
  import { lineOf } from '../core/tree'
  import { amount, neat, unitOf } from '../core/units'
  import { asOf, giveOf, lengthOf, worth, yesNo } from '../core/worth'
  import { loosely } from '../core/about'
  import { COMMON, timeIn } from '../core/contexts'
  import { titleOf, whenWords } from '../state/contexts'
  import { faceOf, nounText } from '../state/nouns'
  import { store } from '../state/store.svelte'
  import { ui } from './ui.svelte'
  /** Without `links`, an address is only text: words from a model could otherwise carry something out with one tap. */
  let { parts, links = true, at = Infinity, oncheck }: { parts: Inline[]; /** Ticks something to do, by its line and its place on it. */ oncheck?: (line: number, nth: number) => void; links?: boolean; /** When it was written, since packets change. */ at?: number } = $props()

  const shown = (t: Token): { text: string; also?: string; odd?: boolean } => {
    const tr = store.ix.def(t.name, at)
    const v = t.value
    // "Chips › Lays": each with the name it was given, if it was.
    const path = lineOf(t.name).toReversed().map((x) => store.byTag.get(x)?.label ?? (x.includes('.') ? store.tracker(x).label : tr ? store.tracker(x).label : x.replaceAll('_', ' '))).join(' › ')
    const label = tr ? `${tr.emoji} ${path}` : path
    if (v.kind === 'none') return { text: label }
    if (v.kind === 'clock') return { text: `${label} at ${clockText(v.minute, store.settings.hour12)}` }
    if (tr?.type === 'timer' && v.kind === 'number') {
      const ms = lengthOf(v)
      return ms === null ? { text: `${label} ${t.raw}`, odd: true } : { text: `${label} ${loosely(human, ms, v.about && (v.by === undefined || giveOf(v, t.raw, tr)))}` }
    }
    if (v.kind === 'length') {
      const n = tr?.unit && tr.type !== 'timer' ? worth(v, t.raw, tr) : null
      if (n !== null && n !== v.ms) return { text: `${label} ${loosely((x) => amount(neat(x), tr!.unit), n, v.about && (v.by === undefined || giveOf(v, t.raw, tr)))}` }
      return { text: `${label} ${loosely(human, v.ms, v.about && (v.by ?? true))}` }
    }
    if (v.kind === 'word') {
      const yes = tr?.type === 'yesno' ? yesNo(v.word) : undefined
      return yes !== undefined ? { text: `${label}: ${yes ? 'yes' : 'no'}` } : { text: `${label}: ${v.word}`, odd: !!tr && worth(v, t.raw, tr) === null }
    }
    if (v.kind === 'between') return { text: `${label} ${t.raw}` }
    if (tr?.type === 'yesno') return { text: `${label}: ${v.n ? 'yes' : 'no'}` }
    const unit = store.ix.unit(t.name)
    const word = tr?.stops && wordFor({ ...tr, minLabel: undefined, maxLabel: undefined }, v.n)
    // What is only roughly so, or so many times something, reads better the way it was written.
    if ((v.about || v.times) && t.raw) {
      const n = worth(v, t.raw, tr && { ...tr, unit })
      return { text: `${label} ${t.raw}${v.unit || !unit || v.times ? '' : ` ${unit}`}`, ...(v.times && n !== null ? { also: amount(neat(n), unit) } : {}), odd: n === null }
    }
    const text = `${label} ${amount(v.n, v.unit ?? unit)}${word ? ` · ${word}` : ''}`
    if (!v.unit || !unit || unitOf(v.unit) === unitOf(unit)) return { text }
    const n = worth(v, t.raw, { ...asOf(store.tracker(t.name), at), unit })
    return n === null ? { text, odd: true } : { text, also: n === v.n ? undefined : amount(neat(n), unit) }
  }
</script>

{#snippet noun(t: Token, text: string)}
  {const card = $derived(store.get('noun', t.name))}
  {#if links}<button type="button" class="tok person" onclick={() => ui.show({ kind: 'noun', name: t.name })}>{card ? `${faceOf(card)} ${card.label}` : text}</button>{:else}<span class="tok person">{text}</span>{/if}
{/snippet}

{#snippet context(t: Token)}
  {const plain = $derived(!store.get('context', t.name) && !COMMON.some((c) => c.name === t.name))}
  {const says = $derived(`${plain ? `+${t.name}` : titleOf(t.name)}${timeIn(t) ? ` · ${whenWords(timeIn(t))}` : ''}`)}
  {#if links}<button type="button" class="tok context" onclick={() => ui.show({ kind: 'context', name: t.name })}>{says}</button>{:else}<span class="tok context">{says}</span>{/if}{#each t.parts as p}{' · '}{@render token(p, p.type === 'person' ? nounText(p.name) : `+${p.name}`)}{/each}
{/snippet}

{#snippet token(t: Token, text: string)}
  {#if t.type === 'person'}{@render noun(t, text)}
  {:else if t.type === 'context'}{@render context(t)}
  {:else}
    {const s = $derived(shown(t))}
    <span class={['tok', { made: t.parts, odd: s.odd }]} style:--c="var(--{store.ix.def(t.name)?.colour ?? 'blue'})" title={s.odd ? 'Cannot be read as an amount, so it is not added up' : undefined}>{s.text}{#if s.also}{' '}<span class="also">({s.also})</span>{/if}{#if s.odd}{' '}<span aria-hidden="true">⚠</span><span class="sr">, not added up</span>{/if}{#if t.parts}<span class="in">{#each t.parts as p}{@render token(p, `${p.type === 'person' ? '@' : '+'}${p.name}`)}{/each}</span>{/if}</span>
  {/if}
{/snippet}

{#each parts as p}{#if p.is === 'text'}{p.text}{:else if p.is === 'b'}<b>{p.text}</b>{:else if p.is === 'i'}<em>{p.text}</em>{:else if p.is === 's'}<s>{p.text}</s>{:else if p.is === 'code'}<code>{p.text}</code>{:else if p.is === 'link' && !links}{p.text} ({new URL(p.href).host}){:else if p.is === 'link'}<a href={p.href} target="_blank" rel="noopener noreferrer">{p.text}</a>{:else if p.is === 'token'}{@render token(p.token, p.text)}{:else if p.is === 'box'}<input type="checkbox" class="box" checked={p.done} disabled={!oncheck} onclick={(e) => (e.stopPropagation(), oncheck?.(p.line, p.nth))} aria-label="Done" />{/if}{/each}

<style>
  .tok {
    white-space: nowrap;
    border-radius: 7px;
    padding: 1px 6px;
    background: color-mix(in oklab, var(--c) 18%, transparent);
  }
  .person,
  .context {
    background: none;
    padding: 0;
    font-weight: 600;
  }
  /* With its dates, it can be longer than a phone is wide. */
  .context {
    white-space: normal;
    text-align: left;
  }
  button.context,
  button.person {
    text-decoration: underline dotted;
    text-underline-offset: 3px;
  }
  .box {
    vertical-align: -5px;
  }
  .made {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 5px;
    white-space: normal;
  }
  .in {
    display: contents;
    font-size: 0.92em;
  }
  .in .tok {
    background: color-mix(in oklab, var(--card) 65%, transparent);
  }
  .also {
    opacity: 0.75;
  }
  .odd {
    outline: 1px dashed var(--warn);
  }
  code {
    background: var(--sunk);
    border-radius: 5px;
    padding: 1px 4px;
  }
</style>
