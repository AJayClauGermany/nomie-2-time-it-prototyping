<script lang="ts">
  import { locale } from '../lang/lang'
  import { study, type Plan, type Study } from '../core/migrate'
  import { ImportError, readNomie } from '../core/nomie'
  import type { Outcome } from '../core/patterns'
  import { trying } from '../platform/space'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import { shareFile } from '../platform/device.svelte'
  import { file, forgetOriginal, original, outcome, readOriginal, type Original } from '../state/trial.svelte'
  import NomieChoices from './NomieChoices.svelte'
  import NomieOutcome from './NomieOutcome.svelte'

  let text = $state.raw('')
  let found = $state.raw<{ study: Study; plan?: Plan } | null>(null)
  let done = $state.raw<Outcome | undefined>()
  let busy = $state(false)
  let error = $state('')
  void outcome().then((o) => (done = o))

  /** Lets the browser draw what is happening before the work begins. */
  const painted = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)))
  async function read(get: () => Promise<string | undefined>, plan?: Plan) {
    busy = true
    error = ''
    await painted()
    try {
      text = (await get()) ?? ''
      const backup = readNomie(text)
      if (!backup.logs.length) throw new ImportError('There are no logs in this file.')
      found = { study: study(backup), plan }
      scrollTo(0, 0)
    } catch (e) {
      error = e instanceof ImportError ? e.message : 'This file could not be read.'
      if (!(e instanceof ImportError)) console.error(e)
    }
    busy = false
  }

  const from = $derived([...store.all('note').filter((n) => n.by === 'nomie').map(({ id }) => ({ kind: 'note' as const, id })), ...store.all('span').filter((s) => s.by === 'nomie').map(({ id }) => ({ kind: 'span' as const, id }))])
  let was = $state.raw<Original | undefined>()
  void original().then((o) => (was = o))
  const saveOriginal = async () => was && shareFile(new File([await readOriginal(was)], `nomie-${new Date(was.at).toISOString().slice(0, 10)}.json`, { type: 'application/json' }))
  let sure = $state(false)
  function remove() {
    sure = false
    say('Everything from Nomie is gone', store.drop(from))
  }
</script>

{#if found}
  <NomieChoices study={found.study} before={found.plan} {text} back={() => (found = null)} />
{:else if trying}
  {#if done}<NomieOutcome {done} change={() => read(file, done!.plan)} {busy} />{/if}
{:else}
  <section class="card stack">
    <h2>1. Save a backup in Nomie</h2>
    <p>In Nomie, open <b>More → My Data → Backup Now</b>. It saves a file called <code>n6.1-2026-….json</code> with everything in it. Nothing changes in Nomie.</p>
    <h2>2. Choose it here</h2>
    <label class={['button', 'main', { busy }]}>{busy ? 'Reading…' : 'Choose the file'}<input class="sr" type="file" disabled={busy} accept=".json,.csv,.txt,application/json,text/csv" onchange={(e) => { const f = e.currentTarget.files?.[0]; if (f) void read(() => f.text()); e.currentTarget.value = '' }} /></label>
    {#if error}<p class="warn" role="alert">{error}</p>{/if}
    <p class="small dim">It is read on this device and sent nowhere. You see what was found first, then try it with a copy of your data. What you have here stays as it is until you say so.</p>
    <details class="small"><summary>Other files that work</summary><p>Backups of Nomie 4 and 5, and “Note View” under More → Download CSV. The table has no trackers in it, so the backup is better.</p></details>
  </section>
  {#if was}
    <section class="card stack">
      <h2>Your backup, as it was</h2>
      <p class="num">Kept on this device since {new Date(was.at).toLocaleDateString(locale('en-GB'), { day: 'numeric', month: 'long', year: 'numeric' })}, {(was.bytes / 1e6).toLocaleString(locale('en'), { maximumFractionDigits: 1 })} MB. When Time It learns something new from Nomie, read it again: only what is missing is added.</p>
      <div class="row wrap"><button type="button" class="button small" disabled={busy} onclick={() => read(() => readOriginal(was!))}>Read it again</button><button type="button" class="button small" onclick={saveOriginal}>Save it as a file</button><button type="button" class="button small quiet" onclick={() => void forgetOriginal().then(() => (was = undefined))}>Let go of it</button></div>
    </section>
  {/if}
  {#if from.length}
    <section class="card stack">
      <h2>From Nomie already</h2>
      <p class="num">{from.length.toLocaleString(locale('en'))} notes and times. Bringing in a newer backup only adds what is new. What you changed or deleted here stays that way.</p>
      {#if sure}
        <p>This removes all of them. What you added here stays, and so do the trackers.</p>
        <div class="row"><button type="button" class="button danger" onclick={remove}>Remove them</button><button type="button" class="button quiet" onclick={() => (sure = false)}>Cancel</button></div>
      {:else}<button type="button" class="button small" onclick={() => (sure = true)}>Remove everything from Nomie</button>{/if}
    </section>
  {/if}
{/if}

<style>
  .warn {
    color: var(--warn);
  }
  .busy {
    opacity: 0.6;
  }
</style>
