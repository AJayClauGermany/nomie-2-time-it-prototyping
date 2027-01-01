<script lang="ts">
  import { locale } from '../lang/lang'
  import { awards, daysWith, streakOf } from '../core/streaks'
  import { dateOf, dayBegins, daysBetween } from '../core/time'
  import { goals } from '../state/goals'
  import { sourceName, sources } from '../state/sources'
  import { store } from '../state/store.svelte'
  import GoalLine from '../ui/GoalLine.svelte'
  import Off from '../ui/Off.svelte'
  import Sign from '../ui/Sign.svelte'
  /** Days in a row, and awards. Only what was logged counts, so nothing here can be lost or cheated. */
  const ix = $derived(store.ix)
  const all = $derived(streakOf(ix.days, ix.today, ix.away))
  const each = $derived(sources().filter((s) => s.of[0] !== '=' && s.of[0] !== '+').map((s) => ({ ...s, streak: streakOf(daysWith(ix, s.of), ix.today, ix.away) })).filter((s) => s.streak.best > 1).sort((a, b) => b.streak.now - a.streak.now || b.streak.best - a.streak.best))
  const on = $derived(each.filter((s) => s.streak.now > 1))
  let more = $state(false)
  const list = $derived(awards(ix))
  const got = $derived(list.filter((a) => a.day).sort((a, b) => (a.day! < b.day! ? 1 : -1)))
  const next = $derived(list.filter((a) => !a.day))
  const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`
</script>

<h1>Streaks and awards</h1>
{#if !store.settings.streaks}<Off what="streaks" name="Streaks and awards" />
{:else}
  <section class="card stack tight">
    <h2>Noting something</h2>
    <p class="num"><b class="big">{days(all.now)}</b> in a row{#if all.now && !all.today}<span class="dim">, and today is still open</span>{/if}</p>
    <p class="small dim num">The longest was {days(all.best)}{#if all.until && all.until !== ix.today}, until {dateOf(dayBegins(all.until, 12))}{/if}.{#if ix.away.size} Days that you keep apart, such as being ill, do not end it.{/if}</p>
  </section>
  {#if each.length}
    <section class="card stack tight">
      <h2>Going on</h2>
      {#each more ? each : on.slice(0, 6) as s (s.of)}
        <a class="row line" href="#/look/{encodeURIComponent(s.of)}"><Sign of={sourceName(s.of)} size="1.2em" /><span class="grow cut">{sourceName(s.of).label}</span><span class="num"><b>{s.streak.now}</b> <span class="small dim">of {s.streak.best}, the longest</span></span></a>
      {:else}<p class="dim">Nothing right now.</p>{/each}
      {#if more || each.length > Math.min(on.length, 6)}<button type="button" class="button small quiet start" onclick={() => (more = !more)}>{more ? 'Less' : 'All of them'}</button>{/if}
    </section>
  {/if}
  {#if goals().length}<section class="stack tight"><h2>Goals</h2>{#each goals() as g (g.id)}<GoalLine goal={g} />{/each}</section>{/if}
  <section class="stack tight">
    <h2>Awards</h2>
    <ul class="awards">
      {#each got as a (a.id)}<li class="card"><span class="face" aria-hidden="true">{a.emoji}</span><b>{a.name}</b><span class="small dim">{daysBetween(a.day!, ix.today) ? dateOf(dayBegins(a.day!, 12)) : 'Today'}</span></li>{:else}<li class="dim">The first one comes with the first note.</li>{/each}
    </ul>
  </section>
  {#if next.length}
    <section class="card stack tight">
      <h2>Still to come</h2>
      {#each next as a (a.id)}<div><div class="row spread"><span>{a.emoji} {a.name}</span><span class="small dim num">{a.have.toLocaleString(locale())} of {a.need.toLocaleString(locale())}</span></div><progress value={a.have} max={a.need} aria-label={a.name}></progress></div>{/each}
    </section>
  {/if}
{/if}

<style>
  .tight {
    gap: 8px;
  }
  .big {
    font-size: 1.9rem;
  }
  .line {
    min-height: 44px;
    color: inherit;
    text-decoration: none;
  }
  .start {
    justify-self: start;
  }
  .awards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 10px;
  }
  .awards .card {
    display: grid;
    gap: 2px;
    justify-items: center;
    text-align: center;
  }
  .face {
    font-size: 2rem;
  }
  progress {
    width: 100%;
    height: 8px;
    accent-color: var(--accent);
  }
</style>
