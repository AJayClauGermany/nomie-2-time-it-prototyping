<script lang="ts">
  import { blocks } from '../core/markdown'
  import Parts from './Parts.svelte'
  let { text, oncheck, links = true, at }: { text: string; at?: number; oncheck?: (line: number, nth: number) => void; links?: boolean } = $props()
</script>

<div class="md">
  {#each blocks(text) as b}
    {#if b.is === 'p'}<p><Parts parts={b.parts} {links} {at} {oncheck} /></p>
    {:else if b.is === 'quote'}<blockquote><Parts parts={b.parts} {links} {at} {oncheck} /></blockquote>
    {:else if b.is === 'h'}<strong class="h{b.level}"><Parts parts={b.parts} {links} {at} {oncheck} /></strong>
    {:else if b.is === 'code'}<pre>{b.text}</pre>
    {:else if b.is === 'rule'}<hr />
    {:else if b.is === 'list'}
      <svelte:element this={b.ordered ? 'ol' : 'ul'} class={{ ordered: b.ordered }}>
        {#each b.items as i}
          <li class={{ box: i.done !== undefined }}>
            {#if i.done !== undefined}<input type="checkbox" checked={i.done} disabled={!oncheck} onclick={(e) => (e.stopPropagation(), oncheck?.(i.line, 0))} aria-label="Done" />{/if}
            <span><Parts parts={i.parts} {links} {at} {oncheck} /></span>
          </li>
        {/each}
      </svelte:element>
    {/if}
  {/each}
</div>

<style>
  .md {
    display: grid;
    gap: 5px;
    line-height: 1.6;
  }
  p {
    white-space: pre-line;
  }
  .h1 {
    font-size: 1.15rem;
  }
  ul,
  ol {
    padding-left: 1.2em;
    list-style: disc;
  }
  ol {
    list-style: decimal;
  }
  .box {
    list-style: none;
    margin-left: -1.2em;
    display: flex;
    gap: 8px;
    align-items: baseline;
  }
  blockquote {
    margin: 0;
    padding-left: 10px;
    border-left: 3px solid var(--line);
    color: var(--dim);
  }
  hr {
    width: 100%;
    border: 0;
    border-top: 1px solid var(--line);
  }
  pre {
    background: var(--sunk);
    border-radius: 8px;
    padding: 8px 10px;
  }
</style>
