<script lang="ts">
  import { commands, match, withText } from '../state/commands'
  import { store } from '../state/store.svelte'
  import Icon from './Icon.svelte'
  import { ui } from './ui.svelte'
  let text = $state('')
  let at = $state(0)
  const all = $derived(commands())
  /** What is used most here, before anything was typed. */
  const first = $derived(store.trackers.filter((t) => !t.formula).sort((a, b) => store.ix.of(b.tag).length - store.ix.of(a.tag).length).slice(0, 5).map((t) => `do-${t.tag}`))
  const list = $derived(text.trim() ? [...match(all, text).slice(0, 12), ...withText(text.trim())] : all.filter((c) => first.includes(c.id) || ['go-search', 'go-look', 'go-todos', 'go-data', 'go-settings', 'new', 'lock'].includes(c.id)))
  const on = $derived(Math.min(at, list.length - 1))
  function run(i: number) {
    const here = ui.sheet
    list[i]?.run()
    // Unless it opened another one in this place.
    if (ui.sheet === here) ui.close()
  }
  function keys(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') at = (on + 1) % list.length
    else if (e.key === 'ArrowUp') at = (on - 1 + list.length) % list.length
    else if (e.key === 'Enter' && !e.isComposing) run(on)
    else return
    e.preventDefault()
    document.getElementById(`find-${at}`)?.scrollIntoView({ block: 'nearest' })
  }
</script>

<div class="stack">
  <!-- svelte-ignore a11y_autofocus (it was opened to type this) -->
  <input type="search" bind:value={text} autofocus role="combobox" aria-expanded="true" aria-controls="find-list" aria-activedescendant="find-{on}" aria-label="Find or do anything" placeholder="Log mood, start sleep, backup, Sam" autocapitalize="off" autocomplete="off" oninput={() => (at = 0)} onkeydown={keys} />
  <div id="find-list" role="listbox" aria-label="Found">
    {#each list as c, i (c.id)}
      <button type="button" id="find-{i}" role="option" aria-selected={i === on} tabindex="-1" class="row" onclick={() => run(i)}>
        <span class="ic" aria-hidden="true">{#if c.emoji}{c.emoji}{:else if c.icon}<Icon name={c.icon} size={20} />{/if}</span>
        <span class="grow cut"><b>{c.name}</b>{#if c.about}{' '}<span class="small dim">{c.about}</span>{/if}</span>
      </button>
    {/each}
  </div>
</div>

<style>
  [role='listbox'] {
    min-height: 46dvh;
    align-content: start;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  [role='option'] {
    min-height: 46px;
    padding: 4px 10px;
    border-radius: 10px;
    text-align: left;
  }
  [aria-selected='true'] {
    background: var(--sunk);
  }
  .ic {
    width: 26px;
    flex: none;
    text-align: center;
  }
</style>
