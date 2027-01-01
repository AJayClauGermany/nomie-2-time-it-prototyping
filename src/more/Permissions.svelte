<script lang="ts">
  import { low } from '../lang/lang'
  import { onMount } from 'svelte'
  import { permissions, type Sense } from '../platform/permissions.svelte'
  import { alerts } from '../state/alerts.svelte'
  import Icon, { type IconName } from '../ui/Icon.svelte'

  const LIST: { id: Sense; name: string; about: string; icon: IconName }[] = [
    { id: 'camera', name: 'Camera', about: 'To scan the code of another device. Pictures for notes come through the phone’s own picker and do not need it', icon: 'camera' },
    { id: 'microphone', name: 'Microphone', about: 'To record a voice note', icon: 'mic' },
    { id: 'location', name: 'Location', about: 'Only if “Remember where” is on under Settings, or when you pin a place. To about 100 m', icon: 'pin' },
    { id: 'notifications', name: 'Notifications', about: 'When a countdown is up and you are elsewhere', icon: 'bell' },
    { id: 'storage', name: 'Protected storage', about: 'So that the browser does not clear your data when space runs low', icon: 'lock' },
    { id: 'network', name: 'Devices nearby', about: 'To sync with a device next to you, or with your own relay at home', icon: 'share' },
  ]
  const WORDS = { granted: 'Allowed', denied: 'Blocked', prompt: 'Not asked yet', insecure: 'Not possible here', missing: 'Not in this browser', unknown: 'Asked when needed' }
  let said = $state<Partial<Record<Sense, string>>>({})
  let busy = $state<Sense | ''>('')
  onMount(() => LIST.forEach((p) => void permissions.look(p.id)))
  async function ask(s: Sense) {
    busy = s
    said[s] = await permissions.ask(s)
    busy = ''
    if (s === 'notifications' && permissions.state[s] === 'granted') alerts.set({ show: true })
  }
  /** The switch in the app. Notifications had theirs before, so it is the same one. */
  const on = (s: Sense) => (s === 'notifications' ? alerts.prefs.show : !permissions.isOff(s))
  function use(s: Sense, yes: boolean) {
    if (s === 'notifications') return alerts.set({ show: yes })
    permissions.use(s, yes)
  }
  const switches = (s: Sense) => s !== 'storage' && s !== 'network'

  const ua = navigator.userAgent
  const phone = /iPhone|iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1)
  const mac = /Mac/.test(ua) && !phone
  const android = /Android/.test(ua)
  const installed = matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone
  const blocked = $derived(LIST.filter((p) => permissions.state[p.id] === 'denied'))
</script>

{#if !isSecureContext}
  <section class="card stack bad" role="alert">
    <h2>Opened over http://</h2>
    <p>Browsers do not give the camera, the microphone or the location to a page like this one, <b>and they do not ask either</b>. Nothing on this device is set wrong.</p>
    <p>It needs an address with https://. For one in your own network, <code>tailscale serve 8787</code> on the computer that runs the relay gives it one that works on every device in your Tailscale network, also when you are away.</p>
    <p class="small dim">Now: {location.origin}</p>
  </section>
{/if}
<p class="dim small">Each is asked for when you first use it. A switch here stops the app from using it on this device; only the browser can take it back completely.</p>
<section class="card">
  {#each LIST as p (p.id)}
    {const state = $derived(permissions.state[p.id])}
    <div class="line" role="group" aria-label={p.name}>
      <Icon name={p.icon} size={22} />
      <div class="grow"><b>{p.name}</b><br /><span class="small dim">{p.about}</span></div>
      {#if switches(p.id) && state !== 'insecure' && state !== 'missing'}<input type="checkbox" switch aria-label="Use {low(p.name)} in this app" checked={on(p.id)} onchange={(e) => use(p.id, e.currentTarget.checked)} />{/if}
      <div class="state row">
        <span class={['small', state]}>{state ? (p.id === 'storage' && state === 'prompt' ? 'Not protected' : WORDS[state]) : '…'}</span>
        {#if p.id !== 'network' && (state === 'prompt' || state === 'unknown')}<button type="button" class="button small" disabled={!!busy} onclick={() => ask(p.id)}>{busy === p.id ? 'Asking…' : p.id === 'storage' ? 'Protect it' : 'Ask me now'}</button>
        {:else if p.id === 'camera' && state === 'granted'}<button type="button" class="button small quiet" disabled={!!busy} onclick={() => ask(p.id)}>Test it</button>{/if}
      </div>
      {#if said[p.id]}<p class="small warn state" role="status">{said[p.id]}</p>{/if}
    </div>
  {/each}
</section>

<section class="card stack">
  <h2>{blocked.length ? `To allow ${blocked.map((p) => low(p.name)).join(' and ')} again` : 'If something was blocked'}</h2>
  <p class="small dim">Once refused, a page may not ask again. It is changed here:</p>
  <ul class="small">
    {#if phone && installed}<li>iPhone, from the Home Screen: Settings → Apps → Safari, then Camera or Microphone → <b>Ask</b>. If it still does not ask, close the app completely and open it again.</li>
    {:else if phone}<li>iPhone, in Safari: tap the button at the side of the address, then the settings for this website → Camera → <b>Ask</b>. For all pages at once: Settings → Apps → Safari → Camera.</li>
    {:else if android}<li>Android: tap the icon left of the address → Permissions. The browser itself also needs it: Settings → Apps → your browser → Permissions.</li>
    {:else}<li>In the browser: click the icon left of the address → site settings. In Safari: Safari → Settings → Websites.</li>{/if}
    {#if mac}
      <li>On a Mac the browser itself needs it too: System Settings → Privacy &amp; Security → Camera, or Microphone.</li>
      <li>For devices nearby: System Settings → Privacy &amp; Security → <b>Local Network</b> → switch on your browser.</li>
    {/if}
    {#if phone}<li>For devices nearby, with a browser other than Safari: Settings → Privacy &amp; Security → Local Network.</li>{/if}
  </ul>
</section>

<style>
  .line {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    align-items: center;
    padding: 12px 0;
    border-bottom: 1px solid var(--line);
  }
  .line:last-child {
    border: 0;
  }
  .state {
    flex-basis: 100%;
    padding-left: 34px;
    min-height: 36px;
    justify-content: space-between;
  }
  .granted {
    font-weight: 650;
  }
  .denied,
  .warn {
    color: var(--warn);
  }
  .denied {
    font-weight: 650;
  }
  .bad {
    border: 1.5px solid var(--warn);
  }
  ul {
    margin: 0;
    padding-left: 18px;
    list-style: disc;
    display: grid;
    gap: 8px;
  }
</style>
