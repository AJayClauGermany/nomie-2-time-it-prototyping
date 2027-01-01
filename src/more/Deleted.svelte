<script lang="ts">
  import { bundles, wordsOf, type Bundle } from '../core/bin'
  import { inline } from '../core/markdown'
  import { ago, DAY } from '../core/time'
  import type { Kind, Note, Span } from '../core/types'
  import { dayName } from '../charts/charts'
  import { BIN, store, type Deleted } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import Parts from '../ui/Parts.svelte'

  const KINDS: Partial<Record<Kind, string>> = { note: 'Note', span: 'Time', said: 'What you said', tracker: 'Tracker', board: 'Tab', goal: 'Goal', dashboard: 'Dashboard', template: 'Template', nudge: 'Something to try', noun: 'Card', context: 'Card', plugin: 'Plugin', theme: 'Theme' }
  const list = $derived(bundles(store.deleted))
  let most = $state(40)
  let sure = $state('')
  const keyOf = (b: Bundle<Deleted>) => `${b.first.kind}:${b.first.id}`
  const all = (b: Bundle<Deleted>) => [b.first, ...b.with]
  /** By the clock of the device. The time machine in the Lab does not bring anything back. */
  const now = $derived((void store.version, Date.now()))
  const left = (at: number) => Math.max(1, Math.ceil((at + BIN * DAY - now) / DAY))

  function back(b: Bundle<Deleted>) {
    say('It is back', store.restore(all(b)))
  }
  function wipe(b: Bundle<Deleted>) {
    if (sure !== keyOf(b)) return void (sure = keyOf(b))
    sure = ''
    store.wipe(all(b))
    say('Deleted for good')
  }
  function empty() {
    if (sure !== 'all') return void (sure = 'all')
    sure = ''
    // What other devices still have is theirs to delete, one by one.
    store.wipe(list.filter((b) => b.first.hid !== 'kept').flatMap(all))
    say('Deleted for good')
  }
</script>

<div class="stack">
  <p class="dim small">What you delete stays here for {BIN} days, on this device. Then it is gone for good, also its recordings and pictures.</p>
  {#each list.slice(0, most) as b (keyOf(b))}
    {const { first } = $derived(b)}
    {const at = $derived(first.kind === 'span' ? (first.value as Span).start : (first.value as Note).at)}
    <section class="card stack" aria-label={wordsOf(first) || KINDS[first.kind]}>
      <div>
        <span class="small dim">{KINDS[first.kind] ?? first.kind}{at ? `, ${dayName(store.ix.dayOf(at, (first.value as Note).off))}` : ''}</span>
        <p class="what">{#if first.kind === 'span'}{const t = $derived(store.tracker((first.value as Span).tag))}{t.emoji} {t.label}{:else if first.kind === 'note'}<Parts parts={inline(wordsOf(first))} at={at} links={false} />{:else}{wordsOf(first)}{/if}</p>
        <span class="small dim num">Deleted {ago(first.at, now)}, {left(first.at)} {left(first.at) === 1 ? 'day' : 'days'} left.{#if first.hid === 'kept'}{' '}<b>Your other devices still have it.</b>{/if}</span>
      </div>
      <div class="row wrap">
        <button type="button" class="button small" onclick={() => back(b)}>Bring back</button>
        {#if first.hid !== 'kept' || store.way !== 'receive'}<button type="button" class="button small quiet danger" onclick={() => wipe(b)}>{sure === keyOf(b) ? (first.hid === 'kept' ? 'Yes, on every device' : 'Yes, for good') : first.hid === 'kept' ? 'Delete everywhere' : 'Delete for good'}</button>{/if}
      </div>
    </section>
  {:else}<p class="dim">Nothing was deleted lately.</p>{/each}
  {#if list.length > most}<button type="button" class="button" onclick={() => (most += 40)}>Show more</button>{/if}
  {#if list.some((b) => b.first.hid !== 'kept')}<button type="button" class="button quiet danger" onclick={empty}>{sure === 'all' ? 'Yes, all of it for good' : 'Delete all of it for good'}</button>{/if}
</div>

<style>
  .what {
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
  }
</style>
