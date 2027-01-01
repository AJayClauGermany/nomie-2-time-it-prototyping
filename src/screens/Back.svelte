<script lang="ts">
  import { locale } from '../lang/lang'
  import { addMonths } from '../core/periods'
  import { onThisDay } from '../core/search'
  import { route } from '../state/route.svelte'
  import { store } from '../state/store.svelte'
  import ContextStrip from '../ui/ContextStrip.svelte'
  import Icon from '../ui/Icon.svelte'
  import Stream from '../ui/Stream.svelte'
  /** The same day, as it was before. */
  const day = $derived(/^\d{4}-\d\d-\d\d$/.test(route.parts[1] ?? '') ? route.parts[1] : store.today)
  const list = $derived(onThisDay(store.ix, day, addMonths))
  const ago = (m: number) => (m === 1 ? 'A month ago' : m < 12 ? `${m} months ago` : m === 12 ? 'A year ago' : `${m / 12} years ago`)
  const full = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
</script>

<header class="row"><a class="chip" href="#/days/{day}" aria-label="Back"><Icon name="left" size={18} /></a><h1>On this day</h1></header>
{#each list as x (x.day)}
  <section class="card stack">
    <div><h2>{ago(x.months)}</h2><a class="small" href="#/days/{x.day}">{full(x.day)}</a></div>
    <ContextStrip day={x.day} />
    <Stream day={x.day} />
  </section>
{:else}<p class="dim">Nothing from a month, half a year or whole years ago. It will come.</p>{/each}
