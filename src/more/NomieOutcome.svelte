<script lang="ts">
  import { locale } from '../lang/lang'
  import { SvelteSet } from 'svelte/reactivity'
  import type { Difference, Reason } from '../core/migrate'
  import { report, type Outcome, type Pattern } from '../core/patterns'
  import { clock, human, minuteOf } from '../core/time'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import { added, keep, throwAway } from '../state/trial.svelte'

  let { done, change, busy }: { done: Outcome; change: () => void; busy: boolean } = $props()
  const n = (x: number) => x.toLocaleString(locale('en'))
  const off = $derived(done.differences.filter((d) => !d.ok))
  const other = $derived(done.differences.filter((d) => d.ok && Object.keys(d.why).length))
  const alike = $derived(done.differences.length - off.length - other.length)
  const mine = $derived(added())

  const WHY: Record<Reason, (k: number) => string> = {
    untouched: (k) => `${n(k)} not answered in a survey, where Nomie saves a 1`,
    bare: (k) => `${n(k)} without a length`,
    joined: (k) => `${n(k)} became a beginning or an end`,
    made: (k) => `${n(k)} put together from a beginning and an end`,
    picks: (k) => `${n(k)} with several choices at once`,
    extra: (k) => `${n(k)} that Nomie overlooked`,
    read: (k) => `${n(k)} where Nomie understood another number than what is written`,
  }
  const why = (d: Difference) => (Object.entries(d.why) as [Reason, { n: number }][]).map(([r, w]) => WHY[r](w.n)).join('. ')
  const amount = (d: Difference, s: { n: number; sum: number }) => `${n(s.n)}×${d.time && s.sum > 60_000 ? `, ${n(Math.round(s.sum / 3_600_000))} h` : ''}`
  const name = (tag: string) => (/^[@+]/.test(tag) ? tag : `${store.tracker(tag).emoji} ${store.tracker(tag).label}`)
  const when = (ms: number, o: number) => `${new Date(ms + o * 60_000).toLocaleDateString(locale('en-GB'), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}, ${clock(minuteOf(ms, o), store.settings.hour12)}`

  const changed = $derived(done.patterns.filter((p) => !p.same))
  const same = $derived(done.patterns.filter((p) => p.same))
  let open = $state(false)
  const wrong = new SvelteSet<string>()
  let shown = $state(12)
  let turn = $state<Record<string, number>>({})
  let names = $state(false)
  const text = $derived(report(done, wrong, names))
  async function copy() {
    await navigator.clipboard.writeText(text)
    say('Report copied')
  }
  let asking = $state<'' | 'throw' | 'change'>('')
  let working = $state(false)
  let error = $state('')
  async function run(what: () => Promise<void>) {
    working = true
    error = ''
    try {
      await what()
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
      working = false
    }
  }
</script>

<section class="card stack">
  <h2>This is a trial</h2>
  <p class="num"><b>{n(done.logs.n)} logs became {n(done.notes)} notes and {n(done.spans)} times.</b> Look around in <a href="#/now">Now</a>, <a href="#/days/{store.ix.days.findLast((d) => d <= store.today)}">Days</a> and <a href="#/insights">Insights</a>. Your own data is untouched, and other devices see nothing of this.</p>
  <div class="row wrap">
    <button type="button" class="button main" disabled={working} onclick={() => run(keep)}>{working ? 'One moment…' : 'Keep it'}</button>
    <button type="button" class="button" disabled={working || busy} onclick={() => (mine ? (asking = 'change') : change())}>{busy ? 'Reading…' : 'Change the choices'}</button>
    <button type="button" class="button danger" disabled={working} onclick={() => (asking = 'throw')}>Throw it away</button>
  </div>
  {#if asking}
    <p class="num">{asking === 'throw' ? 'You are back to how it was before.' : 'The trial starts again.'}{mine ? ` ${mine === 1 ? 'One entry' : `${n(mine)} entries`} you added during the trial will be gone.` : ''}</p>
    <div class="row"><button type="button" class="button danger" disabled={working} onclick={() => (asking === 'throw' ? run(throwAway) : change())}>{asking === 'throw' ? 'Throw it away' : 'Go on'}</button><button type="button" class="button quiet" onclick={() => (asking = '')}>Cancel</button></div>
  {/if}
  {#if error}<p class="warn" role="alert">{error}</p>{/if}
</section>

{#snippet row(d: Difference)}
  <li><div class="row spread"><b>{name(d.tag)}</b><span class="num small">{amount(d, d.nomie)} → {amount(d, d.found)}</span></div>{#if Object.keys(d.why).length}<p class="small dim">{why(d)}.</p>{/if}</li>
{/snippet}
<section class="card stack">
  <h2>Does it add up?</h2>
  <p>Everything was counted as Nomie counts it, and again here.</p>
  {#if off.length}<p class="warn"><b>These do not fit, which is a mistake in Time It:</b></p><ul>{#each off as d (d.tag)}{@render row(d)}{/each}</ul>{/if}
  <p class="num">{off.length ? '' : 'It does. '}{alike} {alike === 1 ? 'is' : 'are'} the same in both{other.length ? `, and ${other.length} ${other.length === 1 ? 'differs' : 'differ'} for a reason:` : '.'}</p>
  {#if other.length}<ul>{#each other.slice(0, 40) as d (d.tag)}{@render row(d)}{/each}</ul>{/if}
  {#if done.lengths}<p class="small dim num">{n(done.lengths)} lengths have no time of day and stay in their notes. They count, but are not drawn on the day.</p>{/if}
  {#if done.renamed.length}<p class="small dim">New names: {done.renamed.slice(0, 30).map(([a, b]) => `#${a} → #${b}`).join(', ')}.</p>{/if}
</section>

{#snippet way(p: Pattern)}
  {const e = $derived(p.examples[(turn[p.shape] ?? 0) % p.examples.length])}
  <article class={{ bad: wrong.has(p.shape) }} aria-label="{p.n} times {p.shape}">
    <p class="small dim num">{n(p.n)}×, here on {when(e.at, e.off)}</p>
    <p class="old">{e.before}</p>
    {#if !p.same}
      <div class="new">
        {#each e.times as t (t.tag + t.start)}<p class="num"><b>{name(t.tag)}</b> {clock(minuteOf(t.start, t.off), store.settings.hour12)} to {clock(minuteOf(t.end, t.endOff), store.settings.hour12)}, {human(t.end - t.start)}</p>{/each}
        {#if e.after === e.before.trim()}<p class="dim">The same</p>{:else if e.after}<p>{e.after}</p>{/if}
      </div>
    {/if}
    <div class="row spread">
      <button type="button" class="chip" aria-pressed={wrong.has(p.shape)} onclick={() => (wrong.has(p.shape) ? wrong.delete(p.shape) : wrong.add(p.shape))}>{wrong.has(p.shape) ? 'Marked as wrong' : 'Not right'}</button>
      {#if p.examples.length > 1}<button type="button" class="button small quiet" onclick={() => (turn[p.shape] = (turn[p.shape] ?? 0) + 1)}>Another one</button>{/if}
    </div>
  </article>
{/snippet}
<section class="card stack">
  <h2>Your ways of writing</h2>
  <p class="num">All {n(done.logs.n)} logs are written in one of {n(done.patterns.length + done.rare)} ways. These {n(changed.length)} look different now, the most frequent first. Above the line is what Nomie had.</p>
  {#each changed.slice(0, shown) as p (p.shape)}{@render way(p)}{/each}
  {#if shown < changed.length}<button type="button" class="button" onclick={() => (shown += 24)}>Show more</button>{/if}
  {#if same.length}
    <details ontoggle={(e) => (open = e.currentTarget.open)}><summary class="num">{n(same.length)} that stay exactly as they were</summary>{#if open}{#each same.slice(0, 60) as p (p.shape)}{@render way(p)}{/each}{/if}</details>
  {/if}
</section>

<section class="card stack">
  <h2>Tell what went wrong</h2>
  <p>This text has counts and shapes, and what you marked above. It has no notes, values, people or dates. Nothing is sent: read it, then paste it wherever you like.</p>
  <label class="row"><input type="checkbox" bind:checked={names} /> With the names of my trackers</label>
  <details><summary>Read it</summary><pre>{text}</pre></details>
  <button type="button" class="button" onclick={copy}>Copy the report</button>
</section>

<style>
  li {
    padding: 8px 0;
    border-top: 1px solid var(--line);
  }
  article {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    padding: 12px 0;
    border-top: 1px solid var(--line);
  }
  .old {
    white-space: pre-wrap;
    max-height: 9em;
    overflow: auto;
  }
  .new {
    padding: 8px 12px;
    border-left: 3px solid var(--accent);
    max-height: 12em;
    overflow: auto;
  }
  .new p {
    white-space: pre-wrap;
  }
  .bad .new {
    border-color: var(--warn);
  }
  pre {
    max-height: 50vh;
    overflow: auto;
    margin-top: 8px;
  }
  .warn {
    color: var(--warn);
  }
</style>
