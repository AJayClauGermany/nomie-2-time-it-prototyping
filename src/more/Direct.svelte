<script lang="ts">
  import { onMount } from 'svelte'
  import type { Progress } from '../core/sync'
  import { answer, offer } from '../platform/rtc'
  import { newSecret, peers, writeCode, type Code } from '../state/peers.svelte'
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
  const role = $derived(from ? 'b' : 'a')

  async function run() {
    error = ''
    mine = ''
    p = null
    try {
      if (from) {
        const a = await answer(from.code)
        cancel = a.cancel
        mine = writeCode({ kind: 'answer', code: a.code })
        await peers.meet(await a.pipe, from.secret, role, (x) => (p = { ...x }))
      } else {
        const secret = newSecret()
        const o = await offer()
        cancel = o.cancel
        mine = writeCode({ kind: 'offer', secret, code: o.code })
        const code = await new Promise<string>((ok) => (take = ok))
        p = { state: 'connecting', sent: 0, received: 0, mediaSent: 0, mediaReceived: 0 }
        await peers.meet(await o.answer(code), secret, role, (x) => (p = { ...x }))
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    }
    // Leaves the other side a moment to read the last message.
    setTimeout(cancel, 1000)
  }
  onMount(() => {
    void run()
    return () => cancel()
  })
  const words = $derived(p && { connecting: 'Connecting…', rows: `Talking to ${p.peer}…`, media: 'Recordings and pictures…', done: `Done. ${p.peer} and this device now have the same.`, failed: '' }[p.state])
</script>

{#if error}
  <p class="warn" role="alert">{error}</p>
  {#if from}<p class="small dim">Start again on the other device to get a new code.</p>{:else}<button type="button" class="button" onclick={run}>Try again</button>{/if}
{:else if p}
  <p class="state" role="status">{#if p.state === 'done'}<Icon name="check" />{/if}{words}</p>
  <p class="small dim num">{p.sent} entries sent, {p.received} received{p.mediaSent + p.mediaReceived ? `, ${p.mediaSent} files sent, ${p.mediaReceived} received` : ''}</p>
{:else if !mine}<p class="dim">Looking around…</p>
{:else if from}
  <p><b>Now show this to the first device.</b> It is waiting with its camera, or for a pasted code.</p>
  <Qr code={mine} label="Answer for the first device" />
{:else}
  <p><b>1.</b> On the other device, open <b>More → Devices → Scan a code</b> and point it here.</p>
  <Qr code={mine} label="Code for the other device" />
  <p><b>2.</b> It then shows a code of its own. Scan that here.</p>
  <Scan kinds={['answer']} found={(c) => c.kind === 'answer' && take?.(c.code)} />
{/if}

<style>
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
