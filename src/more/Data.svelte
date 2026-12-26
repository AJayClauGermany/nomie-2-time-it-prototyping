<script lang="ts">
  import { onMount } from 'svelte'
  import { erase } from '../platform/db'
  import { exportCsv, exportMarkdown, importMarkdown } from '../platform/files'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import { newId } from '../core/id'
  import { save } from '../platform/local'
  import { trying } from '../platform/space'

  let room = $state<{ used: number; safe: boolean | null } | null>(null)
  async function look() {
    const e = await navigator.storage?.estimate?.().catch(() => undefined)
    room = { used: e?.usage ?? 0, safe: navigator.storage?.persisted ? await navigator.storage.persisted() : null }
  }
  onMount(look)
  async function protect() {
    const ok = await navigator.storage.persist()
    await look()
    say(ok ? 'The browser will keep it' : 'The browser said no. Adding the app to the Home Screen has the same effect.')
  }

  let error = $state('')
  async function bringIn(files: FileList | null) {
    error = ''
    try {
      const list = await Promise.all([...(files ?? [])].map(async (f) => ({ name: f.name, text: await f.text() })))
      const md = list.filter((f) => /\.(md|markdown|txt)$/i.test(f.name))
      if (md.length) {
        const r = importMarkdown(md)
        await store.saved()
        say(`${r.text} added`, r.undo)
      }
      else error = 'This is not Markdown.'
    } catch {
      error = 'This file could not be read.'
    }
  }
  let sure = $state('')
  async function wipe() {
    await store.saved()
    await erase()
    save('me', { ...store.me, epoch: newId() })
    location.hash = '#/now'
    location.reload()
  }
</script>

<section class="card stack">
  <h2>Where it is</h2>
  <p>On this device, in this browser. Nothing has been sent anywhere, and there is no account.</p>
  {#if room}
    <p class="small dim num">{store.all('note').length} notes, {store.all('span').length} timers{room.used ? `, ${(room.used / 1e6).toFixed(1)} MB` : ''}. {room.safe === true ? 'The browser has promised to keep it.' : room.safe === false ? 'The browser may clear it when space runs out, and Safari after 7 days without a visit.' : ''}</p>
    {#if room.safe === false}<button type="button" class="button small" onclick={protect}>Ask the browser to keep it</button>{/if}
  {/if}
</section>
<section class="card stack">
  <h2>Take it with you</h2>
  <div class="row wrap"><button type="button" class="button" onclick={exportMarkdown}>Markdown, one part a day</button><button type="button" class="button" onclick={exportCsv}>Table (CSV)</button></div>
  <p class="small dim">Both can be read without this app. Markdown can also be brought back in.</p>
</section>
<section class="card stack">
  <h2>Bring something in</h2>
  <div class="row wrap">
    <a class="button" href="#/more/nomie">From Nomie</a>
    <label class="button">Markdown<input class="sr" type="file" accept=".md,.markdown,.txt,text/markdown" multiple onchange={(e) => (void bringIn(e.currentTarget.files), (e.currentTarget.value = ''))} /></label>
  </div>
  {#if error}<p class="warn">{error}</p>{/if}
</section>
{#if !trying}<section class="card stack">
  <h2>Delete everything</h2>
  <label class="small dim">Type “delete” to remove all of it from this device<input bind:value={sure} autocapitalize="off" /></label>
  <button type="button" class="button danger" disabled={sure.trim().toLowerCase() !== 'delete'} onclick={wipe}>Delete everything here</button>
</section>{/if}

<style>
  .warn {
    color: var(--warn);
  }
</style>
