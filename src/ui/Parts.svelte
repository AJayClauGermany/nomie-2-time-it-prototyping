<script lang="ts">
  import type { Inline } from '../core/markdown'
  import { store } from '../state/store.svelte'
  import { human } from '../core/time'
  /** Without `links`, an address is only text: words from a model could otherwise carry something out with one tap. */
  let { parts, links = true }: { parts: Inline[]; links?: boolean } = $props()
  const shown = (p: Extract<Inline, { is: 'token' }>) => {
    const { token: t } = p
    if (t.type !== 'tracker') return p.text
    const tr = store.byTag.get(t.name)
    const v = t.value
    const label = tr ? `${tr.emoji} ${tr.label}` : t.name.replaceAll('_', ' ')
    if (v.kind === 'none') return label
    if (v.kind === 'length') return `${label} ${human(v.ms)}`
    if (v.kind === 'word') return `${label}: ${v.word}`
    if (v.kind === 'between') return p.text
    return tr?.type === 'yesno' ? `${label}: ${v.n ? 'yes' : 'no'}` : `${label} ${v.n}${v.unit ?? (tr?.unit ? ` ${tr.unit}` : '')}`
  }
</script>

{#each parts as p}{#if p.is === 'text'}{p.text}{:else if p.is === 'b'}<b>{p.text}</b>{:else if p.is === 'i'}<em>{p.text}</em>{:else if p.is === 's'}<s>{p.text}</s>{:else if p.is === 'code'}<code>{p.text}</code>{:else if p.is === 'link' && !links}{p.text} ({new URL(p.href).host}){:else if p.is === 'link'}<a href={p.href} target="_blank" rel="noopener noreferrer">{p.text}</a>{:else if p.is === 'token'}<span class={['tok', p.token.type]} style:--c="var(--{store.byTag.get(p.token.name)?.colour ?? 'blue'})">{shown(p)}</span>{/if}{/each}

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
  code {
    background: var(--sunk);
    border-radius: 5px;
    padding: 1px 4px;
  }
</style>
