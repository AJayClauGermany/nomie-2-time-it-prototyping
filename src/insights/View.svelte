<script lang="ts">
  import Around from '../charts/Around.svelte'
  import During from '../charts/During.svelte'
  import Hours from '../charts/Hours.svelte'
  import Laps from '../charts/Laps.svelte'
  import Length from '../charts/Length.svelte'
  import Nights from '../charts/Nights.svelte'
  import Pair from '../charts/Pair.svelte'
  import Among from '../charts/Among.svelte'
  import Weekday from '../charts/Weekday.svelte'
  import type { Insight } from '../core/insights'
  import { newId } from '../core/id'
  import { clock } from '../state/clock.svelte'
  import { go } from '../state/route.svelte'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import Icon from '../ui/Icon.svelte'

  let { insight: i, chart = true, large = false }: { insight: Insight; chart?: boolean; large?: boolean } = $props()
  let open = $state(false)
  const word = { early: 'First impression', likely: 'Likely', clear: 'Quite sure' }
  const judged = $derived(store.get('setting', `judged-${i.id}`)?.value)
  const tried = $derived(store.all('nudge').some((n) => n.text === i.offer?.text && !n.off))
  const [a, b, lag] = $derived(i.id.startsWith('pair:') ? [i.id.split(':')[1], i.id.split(':')[2], i.lag ?? 0] : ['', '', 0])
  function attempt() {
    if (!i.offer) return
    const undo = store.step(() => store.put('nudge', newId(clock.now()), { ...i.offer!, since: clock.now(), log: {} }))
    say('Added to what you are trying', undo)
  }
</script>

<article class={['card', 'stack', { large }]}>
  <div>
    <p class="say">{i.text}</p>
    <p class="small dim">{word[i.sure]}. {i.basis}.</p>
  </div>
  {#if i.chart && (chart || open)}
    {#if i.chart === 'nights'}<Nights tag={i.tags[0]} />
    {:else if i.chart === 'length'}<Length tag={i.tags[0]} />
    {:else if i.chart === 'weekday'}<Weekday tag={i.tags[0]} />
    {:else if i.chart === 'laps'}<Laps tag={i.tags[0]} />
    {:else if i.chart === 'hours'}<Hours tag={i.tags[0]} />
    {:else if i.chart === 'during'}<During id={i.id.split(':').slice(2).join(':')} context={i.context!} />
    {:else if i.chart === 'among'}<Among kind={i.id.startsWith('place:') ? 'place' : 'person'} ix={store.past} here={i.id.split(':')[1]} id={i.id.split(':').slice(2).join(':')} />
    {:else if i.chart === 'around'}<Around tag={i.tags[0]} rating={i.tags[1]} />
    {:else}<Pair {a} {b} {lag} />{/if}
  {/if}
  {#if i.offer}
    <div>
      {#if tried}<button type="button" class="button small quiet" onclick={() => go('theme')}><Icon name="check" size={16} /> Trying it</button>
      {:else}<button type="button" class="button small" onclick={attempt}>Try: {i.offer.text}</button>{/if}
    </div>
  {/if}
  <div class="row wrap foot">
    {#if i.chart && !chart}<button type="button" class="button small quiet" onclick={() => (open = !open)}>{open ? 'Hide chart' : 'Show me'}</button>{/if}
    <span class="grow"></span>
    <button type="button" class="chip" aria-pressed={judged === 'useful'} onclick={() => store.put('setting', `judged-${i.id}`, { value: judged === 'useful' ? undefined : 'useful' })}>Useful</button>
    <button type="button" class="chip" onclick={() => { const undo = store.step(() => store.put('setting', `judged-${i.id}`, { value: 'no' })); say('Will not come up again', undo) }}>Not for me</button>
  </div>
</article>

<style>
  .say {
    font-size: 1.12rem;
    line-height: 1.35;
    font-weight: 600;
    text-wrap: pretty;
  }
  .large .say {
    font-size: 1.5rem;
  }
  .button {
    white-space: normal;
    text-align: left;
  }
</style>
