<script lang="ts">
  import { about, type About } from '../core/plugin'
  import { samples } from '../core/samples'
  import { install } from '../state/plugins.svelte'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import Asked from './Asked.svelte'
  import Grants from './Grants.svelte'
  import Switch from '../ui/Switch.svelte'
  import PluginCard from './PluginCard.svelte'
  const list = $derived(store.all('plugin').sort((a, b) => a.name.localeCompare(b.name)))
  let code = $state('')
  let error = $state('')
  let reads = $state<string[]>([])
  let writes = $state<string[]>([])
  let words = $state(false)
  let people = $state(false)
  let hears = $state(false)
  let a = $state.raw<About | null>(null)
  function look(text: string) {
    code = text
    a = null
    error = ''
    if (!text.trim()) return
    try {
      a = about(text)
      reads = a.reads
      // Reading is why someone adds a plugin. Writing is asked for separately.
      writes = []
      ;[words, people, hears] = [false, false, a.hears]
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    }
  }
  function add() {
    install(code, { reads, writes, words, people: words && people, hears })
    look('')
  }
  let editing = $state('')
</script>

{#each list as p (p.id)}
  {#if p.on}<PluginCard plugin={p} />{/if}
  <div class="row spread wrap small bar">
    <span class="dim">{p.on ? '' : `${p.name}, off. `}Sees {[...p.reads.map((t) => store.tracker(t).label), ...(p.words ? ['your notes'] : [])].join(', ') || 'nothing'}{p.writes.length ? `. Writes ${p.writes.map((t) => store.tracker(t).label).join(', ')}` : ''}</span>
    <span class="row"><button type="button" class="button small quiet" onclick={() => (editing = editing === p.id ? '' : p.id)}>Change</button></span>
  </div>
  {#if editing === p.id}
    <section class="card stack">
      <Grants bind:tags={() => p.reads, (v) => store.put('plugin', p.id, { reads: v })} only={about(p.code).reads} label="May see" />
      <Grants bind:tags={() => p.writes, (v) => store.put('plugin', p.id, { writes: v })} only={about(p.code).writes} label="May write" />
      {const asks = $derived(about(p.code))}
      {#if asks.notes}<Switch name="May read and search your notes" checked={!!p.words} onchange={(v) => store.put('plugin', p.id, { words: v })} />{/if}
      {#if asks.notes && asks.people && p.words}<Switch name="With names" checked={!!p.people} onchange={(v) => store.put('plugin', p.id, { people: v })} />{/if}
      {#if asks.hears}<Switch name="Is told when you write something" checked={!!p.hears} onchange={(v) => store.put('plugin', p.id, { hears: v })} />{/if}
      <details><summary class="small">Code</summary><pre>{p.code}</pre></details>
      <div class="row"><button type="button" class="button small" onclick={() => store.put('plugin', p.id, { on: !p.on })}>{p.on ? 'Turn off' : 'Turn on'}</button><button type="button" class="button small danger" onclick={() => { const undo = store.step(() => store.remove('plugin', p.id)); say(`${p.name} removed`, undo) }}>Remove</button></div>
    </section>
  {/if}
{/each}

<section class="card stack">
  <h2>Add a plugin</h2>
  <p class="dim">A plugin is a piece of code someone wrote. It cannot reach the internet, your places and pictures, or anything you do not allow here.</p>
  <div class="row wrap">{#each samples as s (s.name)}<button type="button" class="chip" onclick={() => look(s.code)}>{s.name}</button>{/each}</div>
  <div class="row wrap"><label class="button small">Open a file<input class="sr" type="file" accept=".js,text/javascript" onchange={async (e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) look(await f.text()) }} /></label></div>
  <label class="small dim">Or paste it<textarea rows="4" spellcheck="false" autocapitalize="off" value={code} oninput={(e) => look(e.currentTarget.value)}></textarea></label>
  {#if error}<p class="warn small">{error}</p>{/if}
  {#if a}
    <div class="stack ask">
      <h3>{a.name}</h3>
      {#if a.about}<p>{a.about}</p>{/if}
      <Grants bind:tags={reads} only={a.reads} label="Wants to see, as daily totals and clock times" />
      {#if a.writes.length}<Grants bind:tags={writes} only={a.writes} label="Wants to write. Off unless you allow it" />{/if}
      {#if a.notes}<Switch name="May read and search your notes" about="Everything you wrote around the values, without what other trackers say" checked={words} onchange={(v) => (words = v)} />{/if}
      {#if a.notes && a.people && words}<Switch name="With names" about="Otherwise @sam is “person 1”" checked={people} onchange={(v) => (people = v)} />{/if}
      {#if a.hears}<Switch name="Is told when you write something" about="Only what it may see of it, and only while the app is open" checked={hears} onchange={(v) => (hears = v)} />{/if}
      {#if a.menu}<p class="small dim">Stands as “{a.menu}” where you write.</p>{/if}
      {#if a.kind === 'view'}<p class="warn small">Draws itself. Such plugins are harder to keep in: in some browsers they could send out what they see. Only add this one if you trust who made it.</p>{/if}
      <button type="button" class="button main" onclick={add}>Add it</button>
    </div>
  {/if}
</section>
<Asked who="plugin:" />

<style>
  .bar {
    padding: 0 6px;
    margin-top: -6px;
  }
  textarea {
    font: 0.82rem/1.45 ui-monospace, Menlo, monospace;
    max-height: 220px;
  }
  pre {
    max-height: 300px;
    overflow: auto;
  }
  .ask {
    border-top: 1px solid var(--line);
    padding-top: 12px;
  }
  .warn {
    color: var(--warn);
  }
</style>
