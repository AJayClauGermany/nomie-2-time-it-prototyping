<script lang="ts">
  import { onMount } from 'svelte'
  import { erase } from '../platform/db'
  import { exportMarkdown, exportPlain, importMarkdown, importPlain } from '../platform/files'
  import { PlainError } from '../core/plain'
  import { copies, EVERY } from '../state/copies.svelte'
  import { peers } from '../state/peers.svelte'
  import { store } from '../state/store.svelte'
  import { readFile } from '../state/templates'
  import Csv from './Csv.svelte'
  import Tables from './Tables.svelte'
  import { say } from '../state/toast.svelte'
  import { ui } from '../ui/ui.svelte'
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

  let tables = $state(false)
  let table = $state<File | undefined>()
  let error = $state('')
  async function bringIn(files: FileList | null) {
    error = ''
    try {
      const plain = [...(files ?? [])].filter((f) => /\.(json|zip)$/i.test(f.name))
      for (const f of plain) {
        const t = f.size < 5e6 && f.name.endsWith('.json') ? await readFile(f) : undefined
        if (t) {
          ui.show({ kind: 'offer', template: t })
          continue
        }
        const r = await importPlain(f)
        const more = [r.media && `${r.media} ${r.media === 1 ? 'recording or picture' : 'recordings and pictures'}`, r.deleted && `${r.deleted} stay deleted, as they are here`, r.bad && `${r.bad} could not be read`].filter(Boolean)
        say([r.rows ? `${r.rows} added or changed` : 'Nothing new in it', ...more].join('. '))
      }
      if (plain.length) return
      const list = await Promise.all([...(files ?? [])].map(async (f) => ({ name: f.name, text: await f.text() })))
      const md = list.filter((f) => /\.(md|markdown|txt)$/i.test(f.name))
      if (md.length) {
        const r = importMarkdown(md)
        await store.saved()
        say(`${r.text} added`, r.undo)
      }
      else error = 'This is neither a Time It file nor Markdown.'
    } catch (e) {
      error = e instanceof PlainError ? e.message : 'This file could not be read.'
    }
  }
  async function takeOut() {
    const { missing } = await exportPlain()
    if (missing) say(missing === 1 ? 'One recording or picture is only on another device, and not in it' : `${missing} recordings and pictures are only on another device, and not in it`)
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
  <div class="row wrap"><button type="button" class="button main" onclick={takeOut}>Everything (JSON)</button><button type="button" class="button" onclick={exportMarkdown}>Markdown, one part a day</button><button type="button" class="button" aria-expanded={tables} onclick={() => (tables = !tables)}>Table (CSV)</button></div>
  {#if tables}<Tables />{/if}
  <p class="small dim">All of them can be read without this app. JSON has everything, with recordings and pictures next to it in a zip, and can be brought back in. So can Markdown, to the minute and without places. None is encrypted: for that, use <a href="#/more/devices">Devices → As a file</a>.</p>
</section>
<section class="card stack">
  <h2>A copy, in case</h2>
  <p>{copies.last ? `The last one was ${copies.days ? `${copies.days} ${copies.days === 1 ? 'day' : 'days'} ago` : 'today'}.` : 'There is none yet.'} {peers.list.length ? 'Another device has it as well, so nobody reminds you.' : ''}</p>
  <label class="row spread"><span class="grow"><b>Remind me when it gets old</b></span><select value={String(store.settings.remindCopy)} onchange={(e) => store.set('remindCopy', Number(e.currentTarget.value))}>{#each EVERY as [n, name] (n)}<option value={String(n)}>{name}</option>{/each}</select></label>
</section>
<section class="card stack">
  <h2>Bring something in</h2>
  <div class="row wrap">
    <a class="button" href="#/more/nomie">From Nomie</a>
    <label class="button">Time It file<input class="sr" type="file" accept=".json,.zip,application/json,application/zip" onchange={(e) => (void bringIn(e.currentTarget.files), (e.currentTarget.value = ''))} /></label>
    <label class="button">Markdown<input class="sr" type="file" accept=".md,.markdown,.txt,text/markdown" multiple onchange={(e) => (void bringIn(e.currentTarget.files), (e.currentTarget.value = ''))} /></label>
    <label class="button">Any table (CSV)<input class="sr" type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values" onchange={(e) => ((table = e.currentTarget.files?.[0]), (e.currentTarget.value = ''))} /></label>
  </div>
  {#if table}{#key table}<Csv file={table} done={() => (table = undefined)} />{/key}{/if}
  {#if error}<p class="warn">{error}</p>{/if}
</section>
{#if !trying}<section class="card stack">
  <h2>Delete everything</h2>
  <label class="small dim">Type “delete” to remove all of it from this device<input bind:value={sure} autocapitalize="off" /></label>
  <button type="button" class="button danger" disabled={sure.trim().toLowerCase() !== 'delete'} onclick={wipe}>Delete everything here</button>
</section>{/if}

<style>
  select {
    width: auto;
  }
  .warn {
    color: var(--warn);
  }
</style>
