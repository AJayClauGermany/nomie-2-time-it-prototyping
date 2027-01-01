<script lang="ts">
  import { onMount } from 'svelte'
  import { human } from '../core/time'
  import { lock } from '../state/lock.svelte'
  import Icon from '../ui/Icon.svelte'
  let pin = $state('')
  let wrong = $state(false)
  let busy = $state(false)
  let wait = $state(lock.wait)
  let field = $state<HTMLInputElement>()
  onMount(() => {
    if (lock.system) void system()
    else field?.focus()
    const t = setInterval(() => (wait = lock.wait), 500)
    return () => clearInterval(t)
  })
  async function system() {
    busy = true
    if (!(await lock.openSystem())) field?.focus()
    busy = false
  }
  async function open(e: SubmitEvent) {
    e.preventDefault()
    const given = pin
    ;[pin, wrong, busy] = ['', false, true]
    wrong = !(await lock.open(given))
    busy = false
    wait = lock.wait
    if (wrong) field?.focus()
  }
</script>

<main>
  <form class="stack" onsubmit={open}>
    <Icon name="lock" size={34} />
    <h1>Time It is locked</h1>
    <label class="small dim">PIN<input bind:this={field} bind:value={pin} type="password" inputmode="numeric" autocomplete="off" maxlength="12" disabled={wait > 0} /></label>
    <p class="small" role="status">{wait ? `Too many wrong ones. Try again in ${human(wait)}` : wrong ? 'That was not it' : ''}</p>
    <button class="button main" disabled={busy || !pin || wait > 0}>Open</button>
    {#if lock.system}<button type="button" class="button" disabled={busy} onclick={system}>Use the lock of this device</button>{/if}
  </form>
</main>

<style>
  main {
    min-height: 100dvh;
    display: grid;
    place-content: center;
    padding: 20px;
  }
  form {
    width: min(300px, 86vw);
    justify-items: center;
    text-align: center;
  }
  label,
  .button {
    width: 100%;
  }
  input {
    text-align: center;
    font-size: 1.5rem;
    letter-spacing: 0.3em;
  }
  p {
    min-height: 1.45em;
  }
</style>
