<script lang="ts">
  import { ring, type Sound } from '../platform/ring.svelte'
  import { allow, isAllowed } from '../platform/hosts'
  import { load, save } from '../platform/local'
  import { pocket } from '../platform/pocket.svelte'
  import { isRelay, ownRelay } from '../platform/relay'
  import { trouble, wakes } from '../platform/wake'
  import { alerts, type Prefs } from '../state/alerts.svelte'
  import { route } from '../state/route.svelte'
  import Icon from '../ui/Icon.svelte'

  const p = $derived(alerts.prefs)
  const apple = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  const installed = matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone
  let allowed = $state(alerts.allowed)
  let waiting = $state(0)
  let error = $state('')
  let busy = $state(false)
  let address = $state(route.query.get('relay') || alerts.relay || ownRelay() || load('relay', ''))

  async function show(on: boolean) {
    if (on && allowed === 'default') allowed = await Notification.requestPermission()
    alerts.set({ show: on && allowed === 'granted' })
  }
  async function connect(e: SubmitEvent) {
    e.preventDefault()
    error = ''
    busy = true
    try {
      const base = new URL(/^https?:/.test(address) ? address : `https://${address}`).href.replace(/\/+$/, '')
      if (!isAllowed(base)) {
        allow(base)
        location.hash = `#/more/alerts?relay=${encodeURIComponent(base)}`
        return location.reload()
      }
      if (!(await isRelay(base))) throw new Error('There is no Time It relay at this address.')
      if (!(await wakes(base))) throw new Error('This relay is an older version, which cannot do this yet.')
      await alerts.connect(base)
      save('relay', base)
      allowed = alerts.allowed
    } catch (x) {
      error = x instanceof TypeError ? 'This is not an address.' : x instanceof Error ? x.message : String(x)
    } finally {
      busy = false
    }
  }
  function test() {
    alerts.test(10)
    waiting = 10
    const t = setInterval(() => --waiting <= 0 && clearInterval(t), 1000)
  }
  const sounds: [Sound, string][] = [['none', 'None'], ['chime', 'Once'], ['ring', 'Until I touch it']]
</script>

{#snippet toggle(key: 'aim' | 'long' | 'nudge' | 'lock', name: string, about: string, off = false)}
  <label class="row spread set"><span class="grow"><b>{name}</b><br /><span class="small dim">{about}</span></span><input type="checkbox" switch checked={p[key]} disabled={off} onchange={(e) => alerts.set({ [key]: e.currentTarget.checked } as Partial<Prefs>)} /></label>
{/snippet}

<p class="dim small">Only for this device. Your others can be set differently.</p>
<section class="card">
  <h2>Tell me when</h2>
  {@render toggle('aim', 'Time is up', 'A countdown, or a stopwatch you gave a length')}
  {@render toggle('long', 'Something runs unusually long', 'Compared with how long it usually takes')}
  {@render toggle('nudge', 'It is time for something I want to try', 'What you wrote down under Theme. Never while you sleep')}
</section>
<section class="card">
  <h2>How</h2>
  <div class="set stack">
    <b>Sound</b>
    <div class="row wrap" role="radiogroup" aria-label="Sound">
      {#each sounds as [id, name] (id)}<button type="button" class="chip" role="radio" aria-checked={p.sound === id} onclick={() => (alerts.set({ sound: id }), ring.hush(), id !== 'none' && ring.play('chime'))}>{name}</button>{/each}
    </div>
  </div>
  <label class="row spread set"><span class="grow"><b>Notification</b><br /><span class="small dim">
    {#if allowed === 'none'}{apple && !installed ? 'iPhones allow this only for apps on the Home Screen: Share, then Add to Home Screen' : 'This browser has none'}
    {:else if allowed === 'denied'}Turned off for this site in the settings of your browser
    {:else}When the app is open but not in front{/if}</span></span><input type="checkbox" switch checked={p.show && allowed === 'granted'} disabled={allowed === 'none' || allowed === 'denied'} onchange={(e) => void show(e.currentTarget.checked)} /></label>
</section>
<section class="card stack">
  <h2>When the phone is locked</h2>
  <p class="small dim">Phones stop web apps that are not in front, and no browser lets one set an alarm. These are the ways around it. Each has a price.</p>
  {@render toggle('lock', '1. Hold the lock screen', 'Plays silence until the time is up, then the bell. Shows what is left, with buttons. Stops music from other apps', !pocket.can)}
  <div class="set stack">
    <span><b>2. Through my own relay</b><br /><span class="small dim">A real notification, even if the app is closed. It is sealed on this device. The relay and the maker of your browser, who delivers it, learn when, but not what</span></span>
    {#if alerts.relay}
      <div class="row spread"><span class="row"><Icon name="check" size={18} /> <span class="cut">{alerts.relay.replace(/^https?:\/\//, '')}</span></span><button type="button" class="button small" onclick={() => void alerts.disconnect()}>Stop using it</button></div>
      {#if trouble.last}<p class="small warn">The last time: {trouble.last}</p>{/if}
    {:else if !alerts.canPush}<p class="small dim">{apple && !installed ? 'Needs the app on the Home Screen.' : 'Not possible in this browser.'}</p>
    {:else}
      <form class="row" onsubmit={connect}><input class="grow" aria-label="Address of the relay" bind:value={address} required inputmode="url" autocapitalize="off" placeholder="https://time-it.example.net" /><button class="button small" disabled={busy}>Use</button></form>
    {/if}
    {#if error}<p class="small warn" role="alert">{error}</p>{/if}
  </div>
  {#if apple}<div class="set">
    <b>3. The timer of the iPhone</b><br />
    <span class="small dim">Rings like any other. In the Shortcuts app, make one called <b>Time It</b> with a single step, <b>Start Timer</b>, for <b>Shortcut Input</b> minutes. Then tap a running countdown and choose <b>iPhone timer</b></span>
  </div>{/if}
</section>
<button type="button" class="button main" disabled={waiting > 0} onclick={test}>{waiting > 0 ? `In ${waiting} s. Lock the phone or go elsewhere` : 'Try it in 10 seconds'}</button>

<style>
  .set {
    padding: 10px 0;
    min-height: 56px;
    border-bottom: 1px solid var(--line);
    gap: 8px;
  }
  .set:last-child {
    border: 0;
  }
  .warn {
    color: var(--warn);
  }
</style>
