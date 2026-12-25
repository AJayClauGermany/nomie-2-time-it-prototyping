<script lang="ts">
  import { dayName } from '../charts/charts'
  import { insights } from '../core/insights'
  import { toCalendar } from '../core/ics'
  import { newId } from '../core/id'
  import { effect } from '../core/nudges'
  import { addDays, clock as clockText, dayOf, daysBetween, human, MIN } from '../core/time'
  import { cue } from '../inputs/feedback.svelte'
  import { shareFile } from '../platform/device.svelte'
  import type { Nudge, Theme } from '../core/types'
  import { clock } from '../state/clock.svelte'
  import { go } from '../state/route.svelte'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import Icon from '../ui/Icon.svelte'
  import { ui } from '../ui/ui.svelte'

  /**
   * After the Theme System of the Cortex podcast: a direction for a season instead of a goal. A day is marked by how
   * much each ideal showed up. Nothing is counted in a row, and nothing turns red.
   */
  const today = $derived(dayOf(clock.minute, undefined, store.settings.dayStart))
  const themes = $derived(store.all('theme').sort((a, b) => (a.from < b.from ? 1 : -1)))
  const theme = $derived(themes.find((t) => t.from <= today && today <= t.until))
  const nudges = $derived(store.all('nudge').sort((a, b) => b.since - a.since))
  const offers = $derived(insights(store.ix, store.settings.hour12).filter((i) => i.offer && !nudges.some((n) => n.text === i.offer!.text)).slice(0, 3))
  let day = $state('')
  const at = $derived(day || today)
  const marks = $derived(store.get('day', at)?.marks ?? {})
  const days = $derived(theme ? Array.from({ length: 28 }, (_, i) => addDays(today, i - 27)) : [])

  const IDEAS = [
    { name: 'Season of rest', why: 'Enough sleep first, everything else after', ideals: ['Went to bed when tired', 'Left something for tomorrow', 'Did one slow thing'] },
    { name: 'Season of making', why: 'More of the work I am proud of', ideals: ['Made before I consumed', 'Protected a quiet hour', 'Showed something to someone'] },
    { name: 'Season of moving', why: 'My body carries everything else', ideals: ['Moved on purpose', 'Went outside', 'Listened to what hurt'] },
    { name: 'Season of people', why: 'The ones I would miss', ideals: ['Really listened', 'Reached out first', 'Phone stayed away'] },
  ]
  const PROMPTS = ['What gave you energy today?', 'What did you say yes to that you did not want?', 'What would make tomorrow easier?', 'What went better than you thought?', 'What are you putting off, and why?', 'Who did you think about today?', 'What did you notice about your sleep?']
  const prompt = $derived(PROMPTS[(Date.parse(today) / 86_400_000) % PROMPTS.length])

  let name = $state('')
  function begin(t: { name: string; why?: string; ideals?: string[] }) {
    const undo = store.step(() => store.put('theme', newId(clock.now()), { name: t.name, why: t.why ?? '', from: today, until: addDays(today, 90), ideals: (t.ideals ?? []).map((text) => ({ id: newId().slice(-6), text })) }))
    name = ''
    say(`${t.name} begins`, undo)
  }
  const edit = (f: Partial<Theme>) => theme && store.put('theme', theme.id, f)
  function set(id: string) {
    const now = marks[id]
    const next = now === undefined ? 0.5 : now === 0.5 ? 1 : undefined
    const { [id]: _, ...rest } = marks
    store.put('day', at, { marks: next === undefined ? rest : { ...rest, [id]: next } })
    cue('press')
  }
  let editing = $state(false)
  let ideal = $state('')

  const when = (n: Nudge) => (n.when.kind === 'clock' ? `Around ${clockText(n.when.minute, store.settings.hour12)}` : `${n.when.kind === 'after' ? 'After' : 'Before'} ${store.tracker(n.when.tag).label.toLowerCase()}`)
  const measure = (n: Nudge) => (n.watch ? `${n.watch.measure === 'total' ? '' : `the ${n.watch.measure} of `}${store.tracker(n.watch.tag).label.toLowerCase()}` : '')
  const byText = (n: Nudge, by: number) => {
    if (n.watch!.measure !== 'total') return `${human(by * MIN)} ${by < 0 ? 'earlier' : 'later'}`
    return store.ix.isTime(n.watch!.tag) ? `${human(by * MIN)} ${by < 0 ? 'less' : 'more'}` : `${Math.abs(Math.round(by * 10) / 10)} ${by < 0 ? 'lower' : 'higher'}`
  }
  async function calendar() {
    const list = nudges.filter((n) => !n.off && n.when.kind === 'clock')
    const link = `${location.origin}${location.pathname}#/now`
    await shareFile(new File([toCalendar(list, link)], 'time-it.ics', { type: 'text/calendar' }))
  }
</script>

{#if theme}
  <header>
    <div class="row spread"><h1>{theme.name}</h1><button type="button" class="button small quiet" onclick={() => (editing = !editing)}>{editing ? 'Done' : 'Edit'}</button></div>
    {#if theme.why && !editing}<p class="dim">{theme.why}</p>{/if}
    <p class="small dim num">Day {daysBetween(theme.from, today) + 1}, until around {new Date(`${theme.until}T12:00`).toLocaleDateString(undefined, { month: 'long' })}</p>
  </header>
  {#if editing}
    <section class="card stack">
      <label class="small dim">Name<input value={theme.name} onchange={(e) => edit({ name: e.currentTarget.value.trim() || theme.name })} /></label>
      <label class="small dim">Why it matters<input value={theme.why} onchange={(e) => edit({ why: e.currentTarget.value.trim() })} /></label>
      <label class="small dim">Until around<input type="date" value={theme.until} onchange={(e) => e.currentTarget.value && edit({ until: e.currentTarget.value })} /></label>
      <button type="button" class="button small danger" onclick={() => (edit({ until: addDays(today, -1) }), (editing = false))}>End it today</button>
    </section>
  {/if}

  <section class="card stack">
    <div class="row spread"><h2>{at === today ? 'Today' : dayName(at)}, a little or a lot?</h2>{#if at !== today}<button type="button" class="button small quiet" onclick={() => (day = '')}>Back to today</button>{/if}</div>
    {#each theme.ideals as i (i.id)}
      <div class="row">
        <button type="button" class="ideal grow row" onclick={() => set(i.id)} aria-label="{i.text}: {marks[i.id] === 1 ? 'a lot' : marks[i.id] ? 'a little' : 'not marked'}">
          <svg viewBox="0 0 28 28" width="28" aria-hidden="true"><circle cx="14" cy="14" r="12" class="ring" />{#if marks[i.id] === 0.5}<path d="M14 2a12 12 0 0 0 0 24z" class="fill" />{:else if marks[i.id] === 1}<circle cx="14" cy="14" r="12" class="fill" />{/if}</svg>
          <span class="grow">{i.text}</span>
        </button>
        {#if editing}<button type="button" class="chip" aria-label="Remove {i.text}" onclick={() => edit({ ideals: theme.ideals.filter((x) => x.id !== i.id) })}><Icon name="x" size={16} /></button>{/if}
      </div>
    {/each}
    {#if editing || !theme.ideals.length}
      <form class="row" onsubmit={(e) => { e.preventDefault(); if (ideal.trim()) edit({ ideals: [...theme.ideals, { id: newId().slice(-6), text: ideal.trim() }] }); ideal = '' }}>
        <input bind:value={ideal} placeholder="Something that would make a day fit the theme" aria-label="New ideal" /><button class="button">Add</button>
      </form>
    {/if}
    {#if theme.ideals.length}
      <div class="grid" role="group" aria-label="The last four weeks">
        {#each days as d (d)}
          {const m = $derived(store.get('day', d)?.marks ?? {})}
          <button type="button" class={{ on: d === at }} aria-label={dayName(d)} onclick={() => (day = d === today ? '' : d)}>
            {#each theme.ideals.slice(0, 5) as i (i.id)}<i class={{ half: m[i.id] === 0.5, full: m[i.id] === 1 }}></i>{/each}
          </button>
        {/each}
      </div>
      <p class="small dim">Four weeks. Empty days are fine: the pattern is what counts.</p>
    {/if}
  </section>
  <button type="button" class="card prompt" onclick={() => { ui.draft = `**${prompt}** `; go('now') }}><span class="small dim">A question for today</span><br /><b>{prompt}</b></button>
{:else}
  <header><h1>A theme, not a goal</h1><p class="dim">Pick a direction for a season. It cannot be failed, only leaned towards. Ideals say what a day in that direction looks like.</p></header>
  <section class="stack">
    {#each IDEAS as t (t.name)}<button type="button" class="card" onclick={() => begin(t)}><b>{t.name}</b><br /><span class="dim small">{t.why}</span></button>{/each}
    <form class="row" onsubmit={(e) => { e.preventDefault(); if (name.trim()) begin({ name: name.trim() }) }}><input bind:value={name} placeholder="Or your own: Year of …" aria-label="Name of your theme" /><button class="button main" disabled={!name.trim()}>Begin</button></form>
  </section>
{/if}

<section class="stack">
  <div class="row spread"><h2>Small things you are trying</h2><button type="button" class="button small" onclick={() => ui.show({ kind: 'nudge' })}><Icon name="plus" size={16} /> Add</button></div>
  {#each nudges as n (n.id)}
    {const e = $derived(effect(n, store.ix))}
    <article class={['card', 'stack', 'nudge', { off: n.off }]}>
      <button type="button" onclick={() => ui.show({ kind: 'nudge', id: n.id })}><b>{n.text}</b><br /><span class="small dim">{when(n)}{n.off ? ', paused' : ''}{e.offered ? `. Taken up ${e.taken} of ${e.offered} times` : ''}</span></button>
      {#if n.watch}
        {#if e.says === 'too soon'}
          <p class="small dim">Whether it moves {measure(n)} shows after a week or so: {Math.min(e.after, 7)} of 7 days{e.before < 7 ? `, and ${e.before} of 7 from before` : ''}.</p>
        {:else}
          {const span = $derived(Math.max(Math.abs(e.low), Math.abs(e.high)) * 1.25)}
          <p>{#if e.says === 'moved'}Since then, {measure(n)} is <b>{byText(n, e.by)}</b>.{:else}{measure(n).replace(/^./, (c) => c.toUpperCase())} has not clearly moved yet.{/if}</p>
          <svg viewBox="0 0 300 34" role="img" aria-label="Between {byText(n, e.low)} and {byText(n, e.high)}">
            <line x1="150" x2="150" y1="2" y2="22" class="zero" /><line x1={150 + (e.low / span) * 145} x2={150 + (e.high / span) * 145} y1="12" y2="12" class="range" /><circle cx={150 + (e.by / span) * 145} cy="12" r="6" class="dot" />
            <text x="150" y="33" text-anchor="middle">as before</text>
          </svg>
          <p class="small dim">{e.before} days before, {e.after} after. The bar is where the real change probably lies.</p>
        {/if}
      {/if}
    </article>
  {:else}
    <p class="dim">Nothing yet. A nudge shows up on Now at its moment and can always be waved away.</p>
  {/each}
  {#each offers as i (i.id)}
    <button type="button" class="card" onclick={() => ui.show({ kind: 'nudge', from: { ...i.offer } })}><span class="small dim">{i.text}</span><br /><b>Try: {i.offer!.text}</b></button>
  {/each}
  {#if nudges.some((n) => !n.off && n.when.kind === 'clock')}
    <button type="button" class="button" onclick={calendar}><Icon name="days" size={18} /> Remind me through my calendar</button>
    <p class="small dim">A web page cannot remind you while it is closed. Your calendar can, on every device, without a server.</p>
  {/if}
</section>

{#if themes.some((t) => t !== theme)}
  <section class="stack"><h2>Before</h2>{#each themes.filter((t) => t !== theme) as t (t.id)}<p><b>{t.name}</b> <span class="dim small">{dayName(t.from)} – {dayName(t.until)}</span></p>{/each}</section>
{/if}

<style>
  .ideal {
    min-height: 44px;
  }
  .ring {
    fill: none;
    stroke: var(--dim);
    stroke-width: 2;
  }
  .fill {
    fill: var(--accent);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(14, 1fr);
    gap: 4px;
  }
  .grid button {
    display: grid;
    gap: 3px;
    padding: 5px 0;
    justify-items: center;
    border-radius: 6px;
    background: var(--sunk);
    min-height: 30px;
    align-content: center;
  }
  .grid .on {
    outline: 2px solid var(--ink);
  }
  .grid i {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    border: 1.5px solid var(--dim);
    opacity: 0.5;
  }
  .half {
    background: linear-gradient(90deg, var(--accent) 50%, transparent 50%);
  }
  .full {
    background: var(--accent);
  }
  .grid .half,
  .grid .full {
    border-color: var(--accent);
    opacity: 1;
  }
  .prompt,
  .stack > .card {
    text-align: left;
  }
  .nudge {
    gap: 8px;
  }
  .off {
    opacity: 0.6;
  }
  svg text {
    fill: var(--dim);
    font-size: 11px;
  }
  .zero {
    stroke: var(--dim);
  }
  .range {
    stroke: var(--accent);
    stroke-width: 6;
    stroke-linecap: round;
    opacity: 0.35;
  }
  .dot {
    fill: var(--accent);
  }
</style>
