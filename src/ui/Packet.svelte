<script lang="ts">
  import { untrack } from 'svelte'
  import { countable, nutrient, packetText, readPacket, repack, unpack } from '../core/packet'
  import { labelOf } from '../core/tree'
  import type { Tracker } from '../core/types'
  import { counted, neat, type Same } from '../core/units'
  import { unitFor } from '../core/worth'
  import { clock } from '../state/clock.svelte'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  /** What stands on the packet of something. Typed in one line, or a whole label pasted. */
  let { t }: { t: Tracker } = $props()
  /** With what it has from a more general one, as long as it has none itself. */
  const full = $derived(store.tracker(t.tag))
  const same = $derived(full.same ?? [])
  const label = (tag: string) => store.byTag.get(tag)?.label ?? nutrient(tag)?.label ?? labelOf(tag)
  let text = $state(untrack(() => packetText(t.same ?? [], label)))
  const found = $derived(text.trim() ? readPacket(text, store.trackers.filter((x) => x.tag !== t.tag), `${t.tag} ${t.label}`) : [])
  const changed = $derived(packetText(found, label) !== packetText(t.same ?? [], label))

  /** How often it was logged with what stands there now. Kinds with a packet of their own do not count. */
  const logged = $derived.by(() => {
    if (!same.length) return 0
    const since = full.sameWas?.at(-1)?.until ?? -Infinity
    return new Set(store.ix.of(t.tag).filter((s) => s.note && s.at >= since && store.tracker(s.full ?? s.tag).same === full.same).map((s) => s.note!.id)).size
  })
  /** Waits for an answer to whether what was logged changes too. */
  let waiting = $state.raw<Same[]>()
  const change = (next: Same[]) => (logged ? (waiting = next) : apply(next, true))
  function apply(next: Same[], old: boolean) {
    const undo = store.step(() => {
      for (const s of next) if (s.tag && !store.byTag.has(s.tag)) store.put('tracker', s.tag, nutrient(s.tag) ?? { tag: s.tag, label: labelOf(s.tag), emoji: '•', colour: t.colour, type: 'value', unit: s.unit, min: 0, max: 1000, step: 1, input: 'keypad' })
      store.put('tracker', t.tag, repack(full, next, clock.now(), old))
    })
    waiting = undefined
    text = packetText(next, label)
    say('Changed', () => (undo(), (text = packetText(t.same ?? [], label))))
  }
  function use(e: SubmitEvent) {
    e.preventDefault()
    change(found)
  }
  /** What comes first is what a number alone counts. */
  function count(unit: string) {
    const first = same.find((s) => s.unit === unit && !s.tag)!
    if (first !== countable(same)[0]) change([first, ...same.filter((s) => s !== first)])
  }
  const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
</script>

<form onsubmit={use}>
  <p class="small dim">All of this is the same amount. Type it, or copy the text of the label out of a photo and paste it here.</p>
  <textarea rows="4" bind:value={text} oninput={() => (waiting = undefined)} aria-label="What stands on the packet" placeholder="1 serving = 3 cookies = 34 g = 160 kcal, fat 7 g, sodium 135 mg" autocapitalize="off" autocomplete="off" spellcheck="false"></textarea>
  {#if found.length && changed}
    <div class="row wrap" role="status" aria-label="Understood">{#each found as s, i (i)}<span class="chip small">{s.tag ? `${label(s.tag)} ` : ''}{counted(neat(s.n), s.unit ?? '')}</span>{/each}</div>
  {:else if text.trim() && !found.length}<p class="small warn" role="status">There is no amount in it that can be read</p>{/if}
  {#if waiting}
    <div class="ask" role="group" aria-label="Change what was logged?" {@attach (el) => el.scrollIntoView({ block: 'nearest' })}>
      <p>You logged this {logged === 1 ? 'once' : `${logged} times`} with what stood here before. Change that too?</p>
      <div class="row wrap"><button type="button" class="button small main" onclick={() => apply(waiting!, false)}>No, only from now on</button><button type="button" class="button small quiet" onclick={() => apply(waiting!, true)}>Yes, that too</button></div>
    </div>
  {:else if changed}<button class="button small" disabled={!!text.trim() && !found.length}>{text.trim() ? 'Use this' : 'Remove it'}</button>{/if}
  {#if !changed && !waiting && !t.unit && countable(same).length > 1}
    <div class="row wrap" role="radiogroup" aria-label="What a tap counts"><span class="small dim">A tap, and a number alone, is</span>
      {#each countable(same).toSorted((a, b) => (a.unit < b.unit ? -1 : 1)) as s (s.unit)}<button type="button" class="chip" role="radio" aria-checked={unitFor(full) === s.unit} onclick={() => count(s.unit)}>{counted(1, s.unit)}</button>{/each}
    </div>
  {/if}
  {#each (t.sameWas ?? []).toReversed() as w (w.until)}
    <div class="was small"><span class="dim">Until {day(w.until)}: {packetText(w.same ?? [], label) || 'nothing'}</span>
      <button type="button" class="chip" onclick={() => say('Changed', store.step(() => store.put('tracker', t.tag, unpack(t, w.until))))}>Use the newer one for that too</button></div>
  {/each}
</form>

<style>
  form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
  }
  .ask,
  .was {
    display: grid;
    gap: 8px;
    justify-items: start;
  }
  .ask {
    scroll-margin: 16px;
    padding: 12px;
    border-radius: 12px;
    background: var(--sunk);
  }
  .warn {
    color: var(--warn);
  }
</style>
