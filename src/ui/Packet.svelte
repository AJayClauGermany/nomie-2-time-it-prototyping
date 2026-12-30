<script lang="ts">
  import { untrack } from 'svelte'
  import { countable, nutrient, packetText, readPacket } from '../core/packet'
  import { labelOf } from '../core/tree'
  import type { Tracker } from '../core/types'
  import { counted, neat } from '../core/units'
  import { unitFor } from '../core/worth'
  import { store } from '../state/store.svelte'
  /** What stands on the packet of something. Typed in one line, or a whole label pasted. */
  let { t }: { t: Tracker } = $props()
  const same = $derived(store.tracker(t.tag).same ?? [])
  const label = (tag: string) => store.byTag.get(tag)?.label ?? nutrient(tag)?.label ?? labelOf(tag)
  let text = $state(untrack(() => packetText(t.same ?? [], label)))
  const found = $derived(text.trim() ? readPacket(text, store.trackers.filter((x) => x.tag !== t.tag), `${t.tag} ${t.label}`) : [])
  const changed = $derived(packetText(found, label) !== packetText(t.same ?? [], label))

  function use(e: SubmitEvent) {
    e.preventDefault()
    store.step(() => {
      for (const s of found) if (s.tag && !store.byTag.has(s.tag)) store.put('tracker', s.tag, nutrient(s.tag) ?? { tag: s.tag, label: labelOf(s.tag), emoji: '•', colour: t.colour, type: 'value', unit: s.unit, min: 0, max: 1000, step: 1, input: 'keypad' })
      store.put('tracker', t.tag, { same: found.length ? found : undefined })
    })
    text = packetText(found, label)
  }
  /** What comes first is what a number alone counts. */
  function count(unit: string) {
    const first = same.find((s) => s.unit === unit && !s.tag)!
    store.put('tracker', t.tag, { same: [first, ...same.filter((s) => s !== first)] })
    text = packetText(t.same ?? [], label)
  }
</script>

<form onsubmit={use}>
  <p class="small dim">All of this is the same amount. Type it, or copy the text of the label out of a photo and paste it here.</p>
  <textarea rows="4" bind:value={text} aria-label="What stands on the packet" placeholder="1 serving = 3 cookies = 34 g = 160 kcal, fat 7 g, sodium 135 mg" autocapitalize="off" autocomplete="off" spellcheck="false"></textarea>
  {#if found.length && changed}
    <div class="row wrap" role="status" aria-label="Understood">{#each found as s, i (i)}<span class="chip small">{s.tag ? `${label(s.tag)} ` : ''}{counted(neat(s.n), s.unit ?? '')}</span>{/each}</div>
  {:else if text.trim() && !found.length}<p class="small warn" role="status">There is no amount in it that can be read</p>{/if}
  {#if changed}<button class="button small" disabled={!!text.trim() && !found.length}>{text.trim() ? 'Use this' : 'Remove it'}</button>{/if}
  {#if !changed && !t.unit && countable(same).length > 1}
    <div class="row wrap" role="radiogroup" aria-label="What a tap counts"><span class="small dim">A tap, and a number alone, is</span>
      {#each countable(same).toSorted((a, b) => (a.unit < b.unit ? -1 : 1)) as s (s.unit)}<button type="button" class="chip" role="radio" aria-checked={unitFor(t) === s.unit} onclick={() => count(s.unit)}>{counted(1, s.unit)}</button>{/each}
    </div>
  {/if}
</form>

<style>
  form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
  }
  .warn {
    color: var(--warn);
  }
</style>
