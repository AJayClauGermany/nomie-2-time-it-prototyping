<script lang="ts">
  import { locale } from '../lang/lang'
  import { clock as clockText, minuteOf } from '../core/time'
  import { allow, isAllowed } from '../platform/hosts'
  import { agents } from '../state/agents.svelte'
  import { clock } from '../state/clock.svelte'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import Icon from '../ui/Icon.svelte'
  import Md from '../ui/Md.svelte'
  import Asked from './Asked.svelte'
  import Grants from './Grants.svelte'
  let days = $state(30)
  let shown = $state('')
  let question = $state('')
  const a = $derived(agents.allowed)
  const over = $derived(a.until !== undefined && clock.minute > a.until)
  const writable = $derived(store.trackers.filter((t) => t.type !== 'form').map((t) => t.tag))
  async function copy() {
    await navigator.clipboard.writeText(shown)
    say('Copied')
    shown = ''
  }
  const ready = $derived.by(() => {
    try {
      return !!agents.endpoint.model.trim() && isAllowed(agents.endpoint.url)
    } catch {
      return false
    }
  })
  function connect(e: SubmitEvent) {
    e.preventDefault()
    if (!isAllowed(agents.endpoint.url)) {
      allow(agents.endpoint.url)
      location.reload()
    }
  }
  async function send(e: SubmitEvent) {
    e.preventDefault()
    const q = question.trim()
    question = ''
    if (q) await agents.ask(q)
  }
</script>

<section class="card stack">
  <label class="row spread"><span><b>Allow assistants</b><br /><span class="small dim">Time It never needs one. Nothing here runs or connects unless you turn it on</span></span><input type="checkbox" switch checked={agents.on} onchange={(e) => agents.setOn(e.currentTarget.checked)} /></label>
</section>

{#if agents.on}
  <section class="card stack">
    <h2>What they may see</h2>
    <Grants bind:tags={() => a.reads, (reads) => agents.allow({ reads })} label="Trackers, as daily values and clock times" />
    <label class="row"><input type="checkbox" checked={a.words} onchange={(e) => agents.allow({ words: e.currentTarget.checked })} /> What I wrote around the values</label>
    {#if a.words}<label class="row"><input type="checkbox" checked={a.people} onchange={(e) => agents.allow({ people: e.currentTarget.checked })} /> With names. Otherwise @sam becomes “person 1”</label>{/if}
    <p class="small dim">Places, pictures and recordings are never included.</p>
    <Grants bind:tags={() => a.writes, (writes) => agents.allow({ writes })} only={writable} label="Trackers they may change. Each time, you are asked first" />
    {#if over}<p class="warn">This permission ran out. <button type="button" class="button small" onclick={() => agents.setOn(true)}>Allow for today</button></p>
    {:else if a.until}<p class="small dim">Ends by itself at {clockText(minuteOf(a.until), store.settings.hour12)}.</p>{/if}
  </section>

  <section class="card stack">
    <h2>Copy for a chat</h2>
    <p class="dim">Works with any assistant, and nothing is connected. You see the exact text before you copy it.</p>
    {#if shown}
      <textarea readonly rows="8" value={shown} aria-label="What will be copied"></textarea>
      <div class="row"><button type="button" class="button main grow" onclick={copy}>Copy {shown.length.toLocaleString(locale())} characters</button><button type="button" class="button" onclick={() => (shown = '')}>Cancel</button></div>
    {:else}
      <div class="row wrap">
        <select bind:value={days} aria-label="How far back" class="days">{#each [7, 14, 30, 90] as d (d)}<option value={d}>{d} days</option>{/each}</select>
        <button type="button" class="button" disabled={over || (!a.reads.length && !a.words)} onclick={() => (shown = agents.text(days))}>Show the text</button>
      </div>
    {/if}
  </section>

  <section class="card stack">
    <h2>A model of your own</h2>
    <p class="dim">One that runs on your computer, such as Ollama or LM Studio. It looks things up through the same gate.</p>
    {#if !ready}
      <form class="stack" onsubmit={connect}>
        <label class="small dim">Address<input value={agents.endpoint.url} required type="url" onchange={(e) => agents.setEndpoint({ url: e.currentTarget.value })} /></label>
        <label class="small dim">Model<input value={agents.endpoint.model} required placeholder="Its name there" autocapitalize="off" oninput={(e) => agents.setEndpoint({ model: e.currentTarget.value })} /></label>
        <label class="small dim">Key, if it needs one. Stays on this device<input value={agents.endpoint.key} type="password" autocomplete="off" onchange={(e) => agents.setEndpoint({ key: e.currentTarget.value })} /></label>
        <button class="button main">Allow this address</button>
      </form>
    {:else}
      {#if !/^https?:\/\/(localhost|127\.|\[::1\])/.test(agents.endpoint.url)}<p class="warn small">{new URL(agents.endpoint.url).host} is not this computer. Whatever you allowed above will be sent there.</p>{/if}
      <div class="talk" aria-live="polite">
        {#each agents.said as s, i (i)}
          {#if s.role === 'tool'}<p class="small dim tool"><code>{s.text}</code></p>
          {:else}<div class={['say', s.role]}><Md text={s.text} links={false} /></div>{/if}
        {/each}
        {#if agents.busy}<p class="dim small">Thinking…</p>{/if}
      </div>
      {#if agents.error}<p class="warn small" role="alert">{agents.error}</p>{/if}
      <form class="row" onsubmit={send}>
        <input bind:value={question} aria-label="Question" placeholder="What shortens my nights?" />
        {#if agents.busy}<button type="button" class="button" onclick={() => agents.stop()}>Stop</button>{:else}<button class="button main" aria-label="Ask" disabled={over || !question.trim()}><Icon name="send" /></button>{/if}
      </form>
      <div class="row"><button type="button" class="button small quiet" onclick={() => agents.forget()}>Start over</button><button type="button" class="button small quiet" onclick={() => agents.setEndpoint({ model: '' })}>Change the model</button></div>
    {/if}
  </section>

  <section class="card">
    <h2>Agents in the browser</h2>
    <p class="dim">{agents.inBrowser() ? 'This browser lets agents use pages. They are offered what you allowed above, and nothing else.' : 'This browser does not offer pages to agents (WebMCP). Nothing to do.'}</p>
  </section>
{/if}
<Asked who="agent:" />

<style>
  .days {
    width: auto;
  }
  textarea {
    font: 0.8rem/1.45 ui-monospace, Menlo, monospace;
    max-height: 40dvh;
  }
  .talk {
    display: grid;
    gap: 8px;
  }
  .say {
    padding: 9px 13px;
    border-radius: 14px;
    background: var(--sunk);
    max-width: 92%;
    overflow-wrap: anywhere;
  }
  .user {
    justify-self: end;
    background: var(--accent);
    color: var(--on-accent);
  }
  .tool {
    overflow-wrap: anywhere;
  }
  .warn {
    color: var(--warn);
  }
</style>
