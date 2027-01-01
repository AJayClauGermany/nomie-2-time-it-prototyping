<script lang="ts">
  import { locale, t } from '../lang/lang'
  import { untrack } from 'svelte'
  import type { Plan, Role, Seen, Study } from '../core/migrate'
  import { DAY } from '../core/time'
  import { begin } from '../state/trial.svelte'
  import { trying } from '../platform/space'
  import Icon from '../ui/Icon.svelte'

  let { study, before, text, back }: { study: Study; before?: Plan; text: string; back: () => void } = $props()
  const { backup, seen } = untrack(() => study)
  /** The proposal, or what was chosen the last time with the same file. */
  let plan = $state<Plan>(structuredClone(untrack(() => ($state.snapshot(before) as Plan | undefined) ?? study.plan)))

  const n = (x: number) => x.toLocaleString(locale('en'))
  const one = (x: number, [a, b]: string[]) => `${n(x)} ${x === 1 ? a : b}`
  const WORDS = { log: [t('log'), t('logs')], day: [t('day'), t('days')], tracker: [t('tracker'), t('trackers')], time: [t('time'), t('times')] }
  const day = (ms: number) => new Date(ms).toLocaleDateString(locale('en-GB'), { day: 'numeric', month: 'short', year: 'numeric' })
  const first = backup.logs[0].at
  const last = backup.logs.at(-1)!.at
  const list = [...seen.values()].filter((s) => s.n).sort((a, b) => b.n - a.n)
  const inPair = $derived(new Set(plan.pairs.filter((p) => p.on).flatMap((p) => [p.start, p.stop])))
  // What was chosen stays where it is, also if it is changed back to a number.
  let extra = $state<string[]>([])
  const timed = $derived(list.filter((s) => !inPair.has(s.tag) && (s.why || extra.includes(s.tag) || plan.roles[s.tag].as !== 'keep')))
  const rest = $derived(list.filter((s) => !inPair.has(s.tag) && !timed.includes(s)))
  const nights = $derived(list.filter((s) => plan.roles[s.tag].as === 'time' && !inPair.has(s.tag)))
  const slept = $derived(plan.pairs.some((p) => p.on && p.tag === 'sleep'))

  const value = (r: Role) => (r.as === 'time' ? r.unit : r.as)
  function choose(s: Seen, to: string) {
    const old = plan.roles[s.tag]
    plan.roles[s.tag] = to === 'keep' || to === 'next' ? { as: to } : { as: 'time', unit: to as 's', ended: old.as === 'time' ? old.ended : s.alone >= s.n * 0.7 }
    if (plan.sleep === s.tag && plan.roles[s.tag].as !== 'time') plan.sleep = ''
  }
  const label = (tag: string) => `${seen.get(tag)?.emoji ?? '•'} ${seen.get(tag)?.label ?? tag}`
  const side = (key: string) => (key.includes('|') ? `#${key.replace('|', ' ')}` : `#${key}`)
  const typical = (s: Seen) => {
    const r = plan.roles[s.tag]
    if (r.as !== 'time' || !Number.isFinite(s.typical)) return ''
    // Nomie turns 7:45:00 into seconds, whatever the tracker counts.
    const minutes = (s.typical * (s.type === 'timer' || s.units.clock + s.units.h > s.n / 2 ? 1 : { s: 1, m: 60, h: 3600 }[r.unit])) / 60
    return minutes < 1 ? 'under a minute' : minutes < 90 ? `${Math.round(minutes)} min` : `${Math.round(minutes / 6) / 10} h`
  }
  const bad = $derived([[backup.bad.empty, 'without any text'], [backup.bad.undated, 'without a date'], [backup.bad.broken, 'damaged'], [backup.bad.again, 'twice in the file']] as const)
  const ones = (items: string[]) => items.map((t) => seen.get(t)).filter((s) => s && s.type === 'range' && s.ones > 0) as Seen[]

  let busy = $state(false)
  let error = $state('')
  async function go() {
    busy = true
    error = ''
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r)))
    try {
      await begin(study, $state.snapshot(plan) as Plan, text)
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
      busy = false
    }
  }
</script>

{#snippet kind(s: Seen)}
  <select aria-label="What {s.label} is" value={value(plan.roles[s.tag])} onchange={(e) => choose(s, e.currentTarget.value)}>
    <option value="s">Time, in seconds or as 7:45:00</option>
    <option value="m">Time, in minutes</option>
    <option value="h">Time, in hours</option>
    <option value="next">Began then, until the next of these</option>
    <option value="keep">Not time. Keep it as it is</option>
  </select>
{/snippet}

<section class="card stack">
  <h2 class="num">{one(backup.logs.length, WORDS.log)}, {day(first)} to {day(last)}</h2>
  <p class="num">{one(Math.max(1, Math.round((last - first) / DAY)), WORDS.day)}, {one(backup.trackers.size, WORDS.tracker)}. Below is what they look like. Change what is wrong, or just try it and come back.</p>
  {#if backup.form === 'csv'}<p class="small">A table says nothing about trackers, so units and scales are guessed. A backup knows them.</p>{/if}
  {#each bad as [k, why] (why)}{#if k}<p class="small dim num">{one(k, WORDS.log)} {why} {k === 1 ? 'is' : 'are'} left out.</p>{/if}{/each}
  {#if backup.running.length}<p class="small"><b>Still running in Nomie: {backup.running.map((r) => label(r.tag)).join(', ')}.</b> It is only in the backup once it is stopped.</p>{/if}
  {#if backup.other.length}<p class="small dim">Without a place here: {backup.other.map((o) => `${n(o.n)} ${o.what}`).join(', ')}.</p>{/if}
</section>

{#if plan.pairs.length}
  <section class="card stack">
    <h2>One for the beginning, one for the end</h2>
    {#each plan.pairs as p (p.start + p.stop)}
      <label class="row top"><input type="checkbox" bind:checked={p.on} /><span><b>{p.label}</b>, from <code>{side(p.start)}</code> to <code>{side(p.stop)}</code><br /><span class="small dim num">{one(p.found, WORDS.time)}.{p.alone ? ` ${n(p.alone)} without the other half stay as notes.` : ''}{p.clock ? ' Their values are the times of day.' : ''}</span></span></label>
    {/each}
  </section>
{/if}

{#if timed.length}
  <section class="card stack">
    <h2>How long something took</h2>
    <label class="row small top"><input type="checkbox" bind:checked={() => !!plan.rough, (on) => (plan.rough = on || undefined)} /><span>Whatever has no seconds was an estimate. It is marked as “about”, instead of looking as if it had been measured.</span></label>
    {#each timed as s (s.tag)}
      {const r = $derived(plan.roles[s.tag])}
      <div class="tag">
        <p><b>{label(s.tag)}</b> <span class="small dim num">{n(s.n)}×{typical(s) ? `, mostly ${typical(s)}` : ''}</span></p>
        {#if s.why}<p class={['small', { dim: s.sure }]}>{s.sure ? '' : 'A guess. '}{s.why}.</p>{/if}
        {@render kind(s)}
        {#if r.as === 'time'}<label class="row small top"><input type="checkbox" checked={r.ended} onchange={(e) => (plan.roles[s.tag] = { ...r, ended: e.currentTarget.checked })} /><span>Logged when it was over, so it has a place in the day. Otherwise only its length is kept.</span></label>{/if}
      </div>
    {/each}
  </section>
{/if}

{#if nights.length && !slept}
  <section class="card stack">
    <h2>Your nights</h2>
    <label>Which one is your sleep? It separates the days.
      <select bind:value={plan.sleep}>{#each nights as s (s.tag)}<option value={s.tag}>{label(s.tag)}</option>{/each}<option value="">None of these</option></select>
    </label>
  </section>
{/if}

{#if plan.cards.length}
  <section class="card stack">
    <h2>Surveys</h2>
    {#each plan.cards as c (c.tag)}
      <div class="tag">
        <label class="row top"><input type="checkbox" bind:checked={c.on} /><span><b>{c.label}</b> <span class="small dim num">{n(c.times)}×{c.made ? '' : ', always logged together'}</span><br /><span class="small">{c.items.map(label).join('  ')}</span></span></label>
        {#if !c.made && c.on}<input aria-label="Name for these questions" bind:value={c.label} maxlength="40" />{/if}
        {#if c.made && ones(c.items).length}
          <label class="row small top"><input type="checkbox" bind:checked={c.skipOnes} /><span>Leave out every 1. Nomie also saves a 1 for a scale nobody touched: <span class="num">{ones(c.items).slice(0, 4).map((s) => `${s.label} ${n(s.ones)} of ${n(s.asked)}`).join(', ')}</span></span></label>
        {/if}
      </div>
    {/each}
  </section>
{/if}

{#if rest.length}
  <section class="card stack">
    <h2>Everything else stays as it is</h2>
    <details>
      <summary class="num">{one(rest.length, WORDS.tracker)} and tags</summary>
      <p class="small dim">If one of them was about time after all, say so here.</p>
      <ul>
        {#each rest.slice(0, 200) as s (s.tag)}
          <li class="row spread"><span>{label(s.tag)} <span class="small dim num">{n(s.n)}×</span></span><button type="button" class="chip" aria-label="{s.label} is about time" onclick={() => (extra = [...extra, s.tag], choose(s, 'm'))}><Icon name="clock" size={16} /></button></li>
        {/each}
      </ul>
    </details>
  </section>
{/if}

<section class="card stack">
  <h2>Try it</h2>
  <p>{trying ? 'Starts the trial again with these choices. What you added in it goes away.' : 'Opens a copy of your data with all of this in it. Use it for a minute or a week, then keep it or throw it away.'}</p>
  <div class="row"><button type="button" class="button main" disabled={busy} onclick={go}>{busy ? 'Copying…' : trying ? 'Start again' : 'Try it with a copy'}</button><button type="button" class="button quiet" disabled={busy} onclick={back}>Back</button></div>
  {#if error}<p class="warn" role="alert">{error}</p>{/if}
</section>

<style>
  .top {
    align-items: start;
  }
  .tag {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    padding-top: 12px;
    border-top: 1px solid var(--line);
  }
  h2 + .tag {
    padding-top: 0;
    border: 0;
  }
  li {
    padding: 5px 0;
  }
  .warn {
    color: var(--warn);
  }
</style>
