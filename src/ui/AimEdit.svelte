<script lang="ts">
  import { life as lifeOf, reaches } from '../core/span'
  import { clock as clockText, human, MIN, minuteOf } from '../core/time'
  import type { Span } from '../core/types'
  import { pocket } from '../platform/pocket.svelte'
  import { aimIn } from '../state/actions'
  import { alerts } from '../state/alerts.svelte'
  import { clock } from '../state/clock.svelte'
  import { store } from '../state/store.svelte'
  import Icon from './Icon.svelte'
  /** When something that runs should say so. Works on any stopwatch, and moves the end of a countdown. */
  let { span }: { span: Span } = $props()
  const life = $derived(lifeOf(span, store.ix.bySpan.get(span.id) ?? [], clock.second))
  const at = $derived(reaches(span, life))
  const left = $derived(span.aim ? span.aim - life.active : 0)
  const move = (ms: number) => store.put('span', span.id, { aim: Math.max(MIN, span.aim! + ms) })
  const iPhone = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
</script>

{#if span.aim && left > 0}
  <div class="row wrap">
    <span class="grow"><b>{human(span.aim)}</b>{#if at}<span class="dim num">, until {clockText(minuteOf(at), store.settings.hour12)}</span>{/if}</span>
    <button type="button" class="chip" disabled={left < 5 * MIN} onclick={() => move(-5 * MIN)}>−5 min</button>
    <button type="button" class="chip" onclick={() => move(5 * MIN)}>+5 min</button>
    {#if iPhone}<a class="chip" href="shortcuts://run-shortcut?name=Time%20It&input=text&text={Math.ceil(left / MIN)}">iPhone timer</a>{/if}
    <button type="button" class="chip" aria-label="No end" onclick={() => store.put('span', span.id, { aim: undefined })}><Icon name="x" size={16} /></button>
  </div>
  {#if alerts.prefs.aim && !alerts.relay && !(pocket.rings && pocket.span === span.id)}<p class="small dim">Tells you only while the app is open. <a href="#/more/alerts">Change that</a></p>{/if}
{:else}
  <div class="scroll" role="group" aria-label="Tell me in">
    <span class="small dim say">Tell me in</span>
    {#each [5, 10, 15, 30, 60] as m (m)}<button type="button" class="chip num" onclick={() => (aimIn(span, m * MIN), alerts.arm())}>{human(m * MIN)}</button>{/each}
  </div>
{/if}

<style>
  .say {
    align-self: center;
    white-space: nowrap;
  }
</style>
