<script lang="ts">
  import { untrack } from 'svelte'
  import Direct from '../more/Direct.svelte'
  import { allow, isAllowed } from '../platform/hosts'
  import { save } from '../platform/local'
  import { trying } from '../platform/space'
  import { isRelay } from '../platform/relay'
  import { canConnect } from '../platform/rtc'
  import { peers, readCode } from '../state/peers.svelte'
  import { go, route } from '../state/route.svelte'
  import { store } from '../state/store.svelte'
  import Icon from '../ui/Icon.svelte'
  /**
   * Where a scanned code leads. A link like this could also come from someone else, and accepting it would hand them
   * everything. So nothing happens before the person has said that the other device is theirs.
   */
  const raw = untrack(() => route.parts[1] ?? '')
  const code = readCode(raw)
  // Remembered over the reload that allowing an address needs. A link cannot set this, so it cannot answer for anyone.
  const agreed = !!raw && sessionStorage.getItem('time-it:agreed') === raw
  sessionStorage.removeItem('time-it:agreed')
  let yes = $state(agreed)
  let error = $state('')
  let room = $state('')
  const peer = $derived(peers.list.find((p) => p.room === room))
  // On an iPhone, a link opens in Safari, where the installed app's data is not.
  const wrongPlace = /iPhone|iPad/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches
  history.replaceState(null, '', '#/pair')

  async function accept() {
    yes = true
    if (code?.kind !== 'relay') return
    if (!isAllowed(code.relay)) {
      allow(code.relay)
      sessionStorage.setItem('time-it:agreed', raw)
      history.replaceState(null, '', `#/pair/${raw}`)
      return location.reload()
    }
    if (!(await isRelay(code.relay))) return void (error = `${code.relay} cannot be reached from here.`)
    save('relay', code.relay)
    room = (await peers.add(code.secret, 'b', { relay: code.relay })).room
  }
  if (agreed && !trying) void accept()
</script>

<h1>Connect a device</h1>
{#if trying}
  <section class="card stack"><p>Not during a trial. First <a href="#/more/nomie">keep it or throw it away</a>, then open this link again.</p></section>
{:else if !code || code.kind === 'answer'}
  <section class="card stack"><p>{code ? 'This code belongs on the device that showed the first one. Scan it there.' : 'This code is incomplete. Show it again on the other device.'}</p><a class="button" href="#/more/devices">Devices</a></section>
{:else if !yes}
  <section class="card stack">
    <p><b>Is the device that shows this code yours?</b></p>
    <p>Everything here will be copied there, and everything there here. If someone sent you this link, close it.</p>
    {#if code.kind === 'relay'}<p class="small dim">They will meet at {code.relay}</p>{/if}
    {#if wrongPlace}<p class="small dim">If Time It is on your Home Screen, open it there and scan the code under More → Devices. Safari keeps separate data.</p>{/if}
    <div class="row"><button type="button" class="button main grow" onclick={accept}>Yes, connect</button><button type="button" class="button" onclick={() => go('now')}>No</button></div>
  </section>
{:else if code.kind === 'offer'}
  <section class="card stack">{#if canConnect()}<Direct from={code} />{:else}<p>This browser cannot talk to devices directly. Send a file instead, or use a relay.</p>{/if}</section>
{:else}
  <section class="card stack">
    {#if error}<p class="warn">{error}</p>
    {:else if peer?.device}<p class="done"><Icon name="check" /> Connected with {peers.nameOf(peer.device)}. {store.size} entries here.</p>
    {:else}<p role="status">Connecting…</p>{/if}
    <a class="button" href="#/now">Done</a>
  </section>
{/if}

<style>
  .done {
    display: flex;
    gap: 8px;
  }
  .warn {
    color: var(--warn);
  }
</style>
