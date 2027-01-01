<script lang="ts">
  import { canUseSystem } from '../platform/passkey'
  import { AFTER, lock } from '../state/lock.svelte'
  import { say } from '../state/toast.svelte'
  /** A PIN, and the lock of the system beside it. */
  let system = $state(false)
  void canUseSystem().then((v) => (system = v))
  let pin = $state('')
  let again = $state('')
  let asks = $state<'' | 'set' | 'off'>('')
  let wrong = $state('')
  const good = $derived(/^\d{4,12}$/.test(pin))
  async function set(e: SubmitEvent) {
    e.preventDefault()
    if (pin !== again) return (wrong = 'These two are not the same')
    await lock.set(pin)
    say('Locked from now on')
    done()
  }
  async function off(e: SubmitEvent) {
    e.preventDefault()
    if (!(await lock.check(pin))) return (wrong = lock.wait ? 'Too many wrong ones. Try again later' : 'That was not it')
    lock.off()
    say('No longer locked')
    done()
  }
  function done() {
    ;[pin, again, asks, wrong] = ['', '', '', '']
  }
</script>

<section class="card stack">
  <h2>Lock</h2>
  <p class="small dim">For when someone else holds your phone. It is a door, not a safe: your notes are not encrypted by it, and whoever knows their way around computers could still read them. Nobody can reset a forgotten PIN.</p>
  {#if asks}
    <form class="stack" onsubmit={asks === 'set' ? set : off}>
      <label class="small dim">{asks === 'set' ? 'PIN, 4 to 12 digits' : 'Your PIN'}<input type="password" inputmode="numeric" autocomplete="off" maxlength="12" bind:value={pin} /></label>
      {#if asks === 'set'}<label class="small dim">And once more<input type="password" inputmode="numeric" autocomplete="off" maxlength="12" bind:value={again} /></label>{/if}
      {#if wrong}<p class="small warn" role="alert">{wrong}</p>{/if}
      <div class="row"><button class="button small main" disabled={!good}>{asks === 'set' ? 'Lock with it' : 'Turn off'}</button><button type="button" class="button small" onclick={done}>Cancel</button></div>
    </form>
  {:else if lock.on}
    <label class="row spread"><span class="grow"><b>Ask again</b><br /><span class="small dim">When it was in the background, and always when it starts</span></span><select value={String(lock.after)} onchange={(e) => lock.setAfter(Number(e.currentTarget.value))}>{#each AFTER as [n, name] (n)}<option value={String(n)}>{name}</option>{/each}</select></label>
    {#if system || lock.system}<label class="row spread"><span class="grow"><b>Also with a face, a finger or the code of this device</b></span><input type="checkbox" switch checked={lock.system} onchange={async (e) => { const el = e.currentTarget; if (!el.checked) lock.dropSystem(); else if (!(await lock.addSystem())) { el.checked = false; say('The system did not agree') } }} /></label>{/if}
    <div class="row wrap"><button type="button" class="button small" onclick={() => lock.now()}>Lock now</button><button type="button" class="button small danger" onclick={() => (asks = 'off')}>Turn off the lock</button></div>
  {:else}<div><button type="button" class="button small" onclick={() => (asks = 'set')}>Set a PIN</button></div>{/if}
</section>

<style>
  select {
    width: auto;
  }
</style>
