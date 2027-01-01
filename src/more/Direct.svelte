<script lang="ts">
  import { onMount } from 'svelte'
  import type { Progress } from '../core/sync'
  import { load, save } from '../platform/local'
  import { why } from '../platform/permissions.svelte'
  import { answer, isAddress, offer, Unreached, type Reach } from '../platform/rtc'
  import { newSecret, peers, writeCode, type Code } from '../state/peers.svelte'
  import { store } from '../state/store.svelte'
  import Icon from '../ui/Icon.svelte'
  import Qr from './Qr.svelte'
  import Scan from './Scan.svelte'
  /** Both devices next to each other: one code each way, then they talk directly. `from` is set on the second one. */
  let { from }: { from?: Extract<Code, { kind: 'offer' }> } = $props()
  let mine = $state('')
  let error = $state('')
  let p = $state.raw<Progress | null>(null)
  let take: ((code: string) => void) | undefined
  let cancel = () => {}
  let hidden = $state(true)
  /** Another network: a VPN, or two parts of a house that do not see each other. */
  let far = $state(false)
  let unreached = $state(false)
  let typed = $state(load<string>('address', ''))
  let reach: Reach = {}
  const role = $derived(from ? 'b' : 'a')

  /** Makes a new code, with the real addresses of this device in it. */
  async function again(open: boolean) {
    const also = isAddress(typed.trim()) ? [typed.trim()] : []
    save('address', also[0])
    reach = { ...(open ? { open } : {}), also }
    cancel()
    await run()
  }
  let turn = 0
  async function run() {
    const mineTurn = ++turn
    unreached = false
    error = ''
    mine = ''
    p = null
    try {
      if (from) {
        const a = await answer(from.code, reach)
        cancel = a.cancel
        hidden = a.hidden
        mine = writeCode({ kind: 'answer', code: a.code })
        await peers.meet(await a.pipe, from.secret, role, (x) => (p = { ...x }))
      } else {
        const secret = newSecret()
        const o = await offer(reach)
        cancel = o.cancel
        hidden = o.hidden
        mine = writeCode({ kind: 'offer', secret, code: o.code })
        const code = await new Promise<string>((ok) => (take = ok))
        p = { state: 'connecting', sent: 0, received: 0, mediaSent: 0, mediaReceived: 0 }
        await peers.meet(await o.answer(code), secret, role, (x) => (p = { ...x }))
      }
    } catch (e) {
      // A new code was asked for in the meantime. What became of the old one does not matter.
      if (mineTurn !== turn) return
      unreached = e instanceof Unreached
      error = e instanceof Unreached ? e.message : reach.open && !mine ? why(e, 'camera') : e instanceof Error ? e.message : String(e)
      if (unreached) far = true
      if (!mine) reach = {}
    }
    // Leaves the other side a moment to read the last message.
    const close = cancel
    setTimeout(close, 1000)
  }
  onMount(() => {
    void run()
    return () => cancel()
  })
  const words = $derived(p && { connecting: 'Connecting…', rows: `Talking to ${p.peer}…`, media: 'Recordings and pictures…', done: store.way === 'both' ? `Done. ${p.peer} and this device now have the same.` : store.way === 'send' ? `Done. ${p.peer} has everything from here.` : `Done. Everything from ${p.peer} is here.`, failed: '' }[p.state])
</script>

{#snippet further()}
  <details class="far" bind:open={far}>
    <summary>On a VPN, or in different networks?</summary>
    <div class="stack">
      <p class="small">{#if hidden}So far this code only says where the device is <b>within one Wi-Fi</b>. Browsers keep the real address to themselves until the camera is allowed.{:else}This code has the real address of this device in it.{/if} It is enough if one of the two does this.</p>
      {#if hidden}<button type="button" class="button small" onclick={() => again(true)}><Icon name="camera" size={16} /> Allow the camera, then make a new code</button>{/if}
      <form class="row" onsubmit={(e) => (e.preventDefault(), void again(!hidden && !!reach.open))}><label class="small dim grow">Or type the address of this device, as your VPN shows it<input bind:value={typed} autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="100.101.102.103" /></label><button class="button small" disabled={!isAddress(typed.trim())}>New code</button></form>
      <p class="small dim">No browser lets a web page search the network for devices, so the code has to say it. On a Mac, also check System Settings → Privacy &amp; Security → Local Network. To stay in step from anywhere without scanning, use <b>Over your own relay</b> under Devices. <b>As a file</b> always works.</p>
    </div>
  </details>
{/snippet}

{#if error}
  <p class="warn" role="alert">{error}</p>
  {#if unreached}{@render further()}{/if}
  {#if from}<p class="small dim">Start again on the other device to get a new code.</p>{:else}<button type="button" class="button" onclick={run}>Try again</button>{/if}
{:else if p}
  <p class="state" role="status">{#if p.state === 'done'}<Icon name="check" />{/if}{words}</p>
  <p class="small dim num">{p.sent} entries sent, {p.received} received{p.mediaSent + p.mediaReceived ? `, ${p.mediaSent} files sent, ${p.mediaReceived} received` : ''}</p>
{:else if !mine}<p class="dim">Looking around…</p>
{:else if from}
  <p><b>Now show this to the first device.</b> It is waiting with its camera, or for a pasted code.</p>
  <Qr code={mine} label="Answer for the first device" />
  {@render further()}
{:else}
  <p><b>1.</b> On the other device, open <b>More → Devices → Scan a code</b> and point it here.</p>
  <Qr code={mine} label="Code for the other device" />
  <p><b>2.</b> It then shows a code of its own. Scan that here.</p>
  <Scan kinds={['answer']} found={(c) => c.kind === 'answer' && take?.(c.code)} />
  {@render further()}
{/if}

<style>
  .far {
    border-top: 1px solid var(--line);
    padding-top: 4px;
  }
  summary {
    min-height: 44px;
    align-content: center;
    cursor: pointer;
    font-weight: 600;
  }
  form {
    align-items: flex-end;
  }
  .state {
    display: flex;
    gap: 8px;
    align-items: center;
    font-weight: 600;
  }
  .warn {
    color: var(--warn);
  }
</style>
