<script lang="ts">
  import { phrase } from '../core/bundle'
  import { ago } from '../core/time'
  import type { Way } from '../core/ways'
  import { shareFile } from '../platform/device.svelte'
  import { allow, isAllowed } from '../platform/hosts'
  import { load, save } from '../platform/local'
  import { trying } from '../platform/space'
  import { isRelay, ownRelay } from '../platform/relay'
  import { canConnect } from '../platform/rtc'
  import { clock } from '../state/clock.svelte'
  import { newSecret, peers, writeCode, type Peer } from '../state/peers.svelte'
  import { go, route } from '../state/route.svelte'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import Icon from '../ui/Icon.svelte'
  import Direct from './Direct.svelte'
  import Qr from './Qr.svelte'
  import Scan from './Scan.svelte'

  void peers.open()
  type How = '' | 'scan' | 'direct' | 'relay' | 'file' | 'open'
  let way = $state<How>(route.query.has('relay') ? 'relay' : '')
  let error = $state('')
  const WAYS: [Way, string, string][] = [
    ['both', 'Send and receive', 'The same on all of them'],
    ['send', 'Only send', 'For a phone on the go. What you log here goes to the others, and what they log does not come here. Trackers, tabs and cards still do'],
    ['receive', 'Only receive', 'To look things up, or as a copy. Everything comes here, and nothing you do here goes out'],
  ]
  async function turn(way: Way) {
    if (way === store.way) return
    busy = true
    await peers.setWay(way)
    busy = false
  }
  const list = $derived([...peers.list].sort((a, b) => (b.last ?? 0) - (a.last ?? 0)))

  // Relay
  let address = $state(route.query.get('relay') || ownRelay() || load('relay', ''))
  let invite = $state<{ code: string; room: string } | null>(null)
  const joined = $derived(invite && peers.list.find((p) => p.room === invite!.room)?.device)
  async function useRelay(e: SubmitEvent) {
    e.preventDefault()
    error = ''
    let url: URL
    try {
      url = new URL(/^https?:/.test(address) ? address : `https://${address}`)
    } catch {
      return void (error = 'This is not an address.')
    }
    const base = url.href.replace(/\/+$/, '')
    if (!isAllowed(base)) {
      allow(base)
      location.hash = `#/more/devices?relay=${encodeURIComponent(base)}`
      return location.reload()
    }
    if (!(await isRelay(base))) return void (error = location.protocol === 'https:' && url.protocol === 'http:' ? 'A page with https can only talk to a relay with https.' : 'There is no Time It relay at this address.')
    save('relay', base)
    const secret = newSecret()
    const p = await peers.add(secret, 'a', { relay: base })
    invite = { code: writeCode({ kind: 'relay', secret, relay: base }), room: p.room }
  }

  // File
  let to = $state<Peer | null>(null)
  let withMedia = $state(true)
  let words = $state(phrase())
  let busy = $state(false)
  async function send() {
    busy = true
    error = ''
    try {
      const data = await peers.toFile(to ?? words, withMedia)
      const name = `time-it-${new Date(clock.now()).toISOString().slice(0, 10)}`
      const r = await shareFile(new File([data], `${name}.timeit`, { type: 'application/octet-stream' }), new File([data], `${name}.timeit.txt`, { type: 'text/plain' }))
      if (r !== 'stopped') say(r === 'saved' ? 'Saved to your downloads' : 'Sent')
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    }
    busy = false
  }
  let waiting = $state.raw<Uint8Array<ArrayBuffer> | null>(null)
  let pass = $state('')
  async function receive(data: Uint8Array<ArrayBuffer>, passphrase?: string) {
    busy = true
    error = ''
    try {
      const r = await peers.fromFile(data, passphrase)
      if (r) {
        say(`${r.rows ? `${r.rows} entries` : 'Nothing new'}${r.media ? ` and ${r.media} files` : ''} from ${r.from}`)
        waiting = null
        pass = ''
        way = ''
      } else waiting = data
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    }
    busy = false
  }
  const choose = (w: How) => {
    way = w
    error = ''
    invite = null
    to = null
    waiting = null
    words = phrase()
  }
  let name = $state(store.me.name)
</script>

{#if trying}
  <section class="card stack"><h2>Not during a trial</h2><p>What you are trying out stays on this device until you <a href="#/more/nomie">keep it</a>.</p></section>
{:else if way}
  <section class="card stack">
    <div class="row spread"><h2>{{ scan: 'Scan a code', direct: 'Next to each other', relay: 'Over your own relay', file: 'As a file', open: 'Open a file' }[way]}</h2><button type="button" class="chip" aria-label="Close" onclick={() => choose('')}><Icon name="x" size={16} /></button></div>
    {#if way === 'scan'}
      <p class="dim">Of the device you want to connect with.</p>
      <Scan open kinds={['relay', 'offer']} found={(c) => c.kind !== 'answer' && go(`pair/${writeCode(c)}`)} />
    {:else if way === 'direct'}<Direct />
    {:else if way === 'relay'}
      {#if joined}
        <p class="done"><Icon name="check" /> Connected with {peers.nameOf(joined)}. From now on they keep each other up to date by themselves.</p>
      {:else if invite}
        <p>Scan this with the other device, under <b>More → Devices → Scan a code</b>.</p>
        <Qr code={invite.code} label="Code for the other device" />
        <p class="small dim" role="status">Waiting for the other device…</p>
      {:else}
        <form class="stack" onsubmit={useRelay}>
          <p class="dim">A small program on your laptop, home server or a rented one. It holds sealed letters for devices that are asleep, and cannot read them.</p>
          <label class="small dim">Its address<input bind:value={address} required inputmode="url" autocapitalize="off" placeholder="https://time-it.example.net" /></label>
          <p class="small dim">Until you name one here, this app can talk to nobody else.</p>
          <button class="button main">Use this relay</button>
        </form>
        <details class="small"><summary>How to run one</summary><p>In a copy of this project, <code>npm run build</code> and <code>npm run relay</code>. It also serves the app. Phones need it to have a certificate, which <code>tailscale serve 8787</code> or Caddy take care of.</p></details>
      {/if}
    {:else if way === 'file'}
      <p class="dim">One encrypted file with everything. AirDrop, a USB stick or a mail to yourself all work. Opening it twice does no harm.</p>
      {#if list.some((p) => p.device)}
        <div class="row wrap" role="radiogroup" aria-label="For">
          {#each list.filter((p) => p.device) as p (p.room)}<button type="button" class="chip" role="radio" aria-checked={to === p} onclick={() => (to = p)}>{peers.nameOf(p.device!)}</button>{/each}
          <button type="button" class="chip" role="radio" aria-checked={!to} onclick={() => (to = null)}>Any device</button>
        </div>
      {/if}
      {#if to}<p>Only {peers.nameOf(to.device!)} can open it. Nothing to type.</p>
      {:else}<p>To open it, the other device needs these words:</p><p class="words"><output>{words}</output></p>{/if}
      {#if store.all('media').length}<label class="row"><input type="checkbox" bind:checked={withMedia} /> With recordings and pictures</label>{/if}
      <button type="button" class="button main" disabled={busy} onclick={send}><Icon name="share" size={18} /> {busy ? 'Encrypting…' : 'Send'}</button>
    {:else if waiting}
      <form class="stack" onsubmit={(e) => (e.preventDefault(), void receive(waiting!, pass.trim().toLowerCase()))}>
        <label class="small dim">The words the other device shows<input bind:value={pass} required autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="bakul-fonig-hudat" /></label>
        <button class="button main" disabled={busy}>{busy ? 'Opening…' : 'Open'}</button>
      </form>
    {/if}
    {#if error}<p class="warn" role="alert">{error}</p>{/if}
  </section>
{:else}
  {#if list.length}
    <section class="card stack">
      <h2>Connected</h2>
      {#each list as p (p.room)}
        {const s = $derived(peers.state[p.room])}
        <div class="row peer">
          <span class={['dot', { on: s?.open && !s.error }]}></span>
          <span class="grow"><b>{p.device ? peers.nameOf(p.device) : 'Not scanned yet'}</b><br /><span class="small dim">{#if p.device && peers.device(p.device)?.way}{peers.device(p.device)?.way === 'send' ? 'Only sends' : 'Only receives'} · {/if}{p.relay ? (s?.error ?? (s?.open ? 'By itself' : 'Relay not reached')) : 'When you scan or send a file'}{p.last ? `, last ${ago(p.last, Date.now())}` : ''}</span></span>
          <button type="button" class="button small quiet" onclick={() => peers.forget(p.room)}>Forget</button>
        </div>
      {/each}
    </section>
  {/if}
  <section class="card stack">
    <h2>{list.length ? 'Sync again, or with another device' : 'Connect another device'}</h2>
    <p class="dim">No account and nobody in between. Changes on both sides are put together, whoever was offline.</p>
    <button type="button" class="button main" onclick={() => choose('scan')}><Icon name="camera" size={18} /> Scan a code</button>
    <div class="ways">
      {#if canConnect()}<button type="button" class="way" onclick={() => choose('direct')}><b>Next to each other</b><span class="small dim">Show a code, scan a code. Directly over Wi-Fi, nothing to set up</span></button>
      {:else}<div class="way off"><b>Next to each other</b><span class="small dim">This browser cannot talk to devices directly</span></div>{/if}
      {#if store.way !== 'receive'}<button type="button" class="way" onclick={() => choose('file')}><b>As a file</b><span class="small dim">Encrypted, through AirDrop or anything else</span></button>{/if}
      <button type="button" class="way" onclick={() => choose('relay')}><b>Over your own relay</b><span class="small dim">By itself from then on, even if one is asleep</span></button>
    </div>
    <label class="button">Open a file<input class="sr" type="file" onchange={async (e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) { choose('open'); await receive(new Uint8Array(await f.arrayBuffer())) } }} /></label>
  </section>
{/if}
<section class="card stack">
  <h2>This device</h2>
  <label class="small dim">Name<input bind:value={name} maxlength="40" onchange={() => name.trim() && (store.rename(name.trim()), list.length && peers.introduce())} /></label>
  <div role="radiogroup" aria-label="Which way" class="ways">
    {#each WAYS as [id, name, about] (id)}<button type="button" class="way" role="radio" aria-checked={store.way === id} disabled={busy} onclick={() => turn(id)}><b>{name}</b><span class="small dim">{about}</span></button>{/each}
  </div>
  <label class="row spread"><span>Capture only<br /><span class="small dim">Recordings and pictures move to your other devices. They are deleted here once another one has confirmed them; a small preview stays</span></span><input type="checkbox" switch checked={peers.light} onchange={(e) => peers.setLight(e.currentTarget.checked)} /></label>
  {#if store.way === 'both'}<label class="row spread"><span>Deleting here stays here<br /><span class="small dim">What another device already has stays there, and what none has yet is never sent. What they delete goes here as well</span></span><input type="checkbox" switch checked={store.collects} onchange={(e) => store.setCollects(e.currentTarget.checked)} /></label>{:else}<p class="small dim">What you delete here stays on your other devices, if they have it. What they delete goes here as well.</p>{/if}
  {#if store.allBoards.length > 1}
    <div role="group" aria-label="Tabs on this device">
      <p>Tabs on this device<br /><span class="small dim">For a day out, one may be enough. The others stay on your other devices</span></p>
      <div class="row wrap">{#each store.allBoards as b (b.id)}{const on = $derived(store.boards.includes(b))}<button type="button" class="chip" aria-pressed={on} disabled={on && store.boards.length === 1} onclick={() => store.carry(b.id, !on)}>{b.name}</button>{/each}</div>
    </div>
  {/if}
  {#if store.deleted.length}<a class="small" href="#/more/deleted">What was deleted</a>{/if}
</section>

<style>
  .ways {
    display: grid;
    gap: 8px;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  }
  .way {
    display: grid;
    align-content: start;
    gap: 2px;
    padding: 12px 14px;
    border: 1px solid var(--line);
    border-radius: 12px;
    text-align: left;
  }
  .way[aria-checked='true'] {
    border-color: var(--ink);
    box-shadow: inset 0 0 0 1px var(--ink);
  }
  .off {
    opacity: 0.6;
  }
  .words {
    font-size: 1.5rem;
    font-weight: 700;
    text-align: center;
    user-select: all;
  }
  .peer {
    gap: 12px;
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--line);
  }
  .dot.on {
    background: var(--green);
  }
  .done {
    display: flex;
    gap: 8px;
  }
  .warn {
    color: var(--warn);
  }
</style>
