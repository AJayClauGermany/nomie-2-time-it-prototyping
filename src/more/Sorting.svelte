<script lang="ts">
  import { lab } from '../lab/experiments.svelte'
  import type { Pack } from '../models/packs'
  import { models } from '../platform/models.svelte'
  import { sorter } from '../state/said.svelte'
  import Icon from '../ui/Icon.svelte'
  import { ui } from '../ui/ui.svelte'
  import { go } from '../state/route.svelte'

  const PARTS: { id: Pack; name: string; about: string }[] = [
    { id: 'speech', name: 'Speech', about: 'Turns recordings into text here, in English. Then stopping a recording is all there is to do' },
    { id: 'meanings', name: 'Related words', about: 'Knows that “candy” has to do with Sweets, for trackers you made yourself' },
    { id: 'things', name: 'Words in a sentence', about: 'Finds “beat two levels of Zelda” for Video games. Slower and larger, and best together with related words' },
  ]
  const mb = (n: number) => `${Math.round(n / 1e6)} MB`
  const SAMPLE = 'Slept about seven hours, had a coffee at nine and another one around three. Two hours of deep work and it went really well. Mood is good. I need to call the dentist tomorrow'
  function show() {
    ui.draft = SAMPLE
    go('now')
  }
  const took = $derived(
    [
      models.took.loading ? `${(models.took.loading / 1000).toFixed(1)} s to load` : '',
      models.took.hear !== undefined ? `${(models.took.hear / 1000).toFixed(1)} s to listen` : '',
      models.took.find !== undefined ? `${Math.round(models.took.find)} ms to look for things` : '',
    ].filter(Boolean).join(', '),
  )
</script>

<section class="card stack">
  <p>Say or write what happened, all in one go. Time It keeps your words, takes them apart afterwards, and puts each part where and when it belongs. What you said and what became of it stay side by side, so you can correct either.</p>
  <p class="small dim">All of it happens on this device. Common things, amounts, times, other people and plans are recognised without any model. What it is not sure about, it asks.</p>
  <div class="row wrap"><button type="button" class="button small main" onclick={show}>Try it with an example</button>{#if lab.pick('said') !== 'after'}<button type="button" class="button small" onclick={() => lab.choose('said', 'after')}>Switch it on: now it only suggests while you type</button>{/if}</div>
</section>

<section class="card">
  <h2>Small models</h2>
  <p class="small dim">Optional. They are fetched once, from where this app came from, and then work without a connection. {#if models.some}Best over Wi-Fi.{/if}</p>
  {#if !models.some}<p class="note">This copy of the app was built without them.</p>{/if}
  {#each PARTS as p (p.id)}
    {const here = $derived(models.has(p.id))}
    {const now = $derived(models.getting?.pack === p.id ? models.getting : undefined)}
    <div class="part row" role="group" aria-label={p.name}>
      <span class="grow"><b>{p.name}</b>{#if models.some}{' '}<span class="dim small num">{mb(models.size(p.id))}</span>{/if}<br /><span class="small dim">{p.about}</span>
        {#if now}<br /><progress max={now.of} value={now.done} aria-label="Fetching {p.name}"></progress> <span class="small num dim">{mb(now.done)}</span>{/if}</span>
      {#if now}<button type="button" class="button small" onclick={models.cancel}>Cancel</button>
      {:else if here}<button type="button" class="button small" onclick={() => models.drop(p.id)}><Icon name="trash" size={16} /> Remove</button>
      {:else}<button type="button" class="button small" disabled={!models.some || !!models.getting} onclick={() => models.get(p.id)}>Get</button>{/if}
    </div>
  {/each}
  {#if models.failed}<p class="warn small" role="alert">{models.failed}</p>{/if}
  {#if models.took.find !== undefined || models.took.hear !== undefined}
    <p class="small dim num" role="status">The last time on this device: {took}</p>
  {/if}
</section>
{#if sorter.open.length}<p class="small"><a href="#/now">{sorter.open.length} waiting to be looked over</a></p>{/if}

<style>
  .part {
    padding: 12px 0;
    border-bottom: 1px solid var(--line);
    gap: 12px;
  }
  .part:last-of-type {
    border: 0;
  }
  progress {
    width: min(100%, 180px);
    accent-color: var(--accent);
  }
  .note {
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--sunk);
  }
  .warn {
    color: var(--warn);
  }
</style>
