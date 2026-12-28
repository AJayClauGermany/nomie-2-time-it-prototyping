<script lang="ts">
  import { clock as clockText, DAY, minuteOf } from '../core/time'
  import type { Said } from '../core/types'
  import { clock } from '../state/clock.svelte'
  import { peers } from '../state/peers.svelte'
  import { sorter } from '../state/said.svelte'
  import { store } from '../state/store.svelte'
  import Icon from '../ui/Icon.svelte'
  import { ui } from '../ui/ui.svelte'

  /** What was said and sorted since, to look over whenever there is time. After two days it goes quietly. */
  const list = $derived(sorter.open.filter((s) => !s.made || (clock.minute - s.at < 2 * DAY && sorter.made(s).length)))
  const done = $derived(list.filter((s) => s.made))
  const lines = (s: Said) => sorter.made(s).filter((r) => r.kind === 'note').length
</script>

{#if list.length}
  <section class="card" aria-label="Sorted for you">
    <div class="row spread"><h2>Sorted for you</h2>{#if done.length > 1}<button type="button" class="button small quiet" onclick={() => done.forEach((s) => sorter.done(s.id))}>All fine</button>{/if}</div>
    {#each list.slice(0, 4) as s (s.id)}
      {const asks = $derived(sorter.guesses(s).length + sorter.goes(s).filter((g) => g.asked).length)}
      <div class="row line">
        <button type="button" class="grow" onclick={() => ui.show({ kind: 'said', id: s.id })}>
          <span class="cut said">{s.text ? `“${s.text}”` : '🎙️ A recording'}</span>
          <span class="dim small">
            {clockText(minuteOf(s.at, s.off), store.settings.hour12)} ·
            {#if sorter.busy?.id === s.id}<span role="status">{sorter.busy.doing === 'hear' ? `Listening${sorter.busy.share ? ` ${Math.round(sorter.busy.share * 100)} %` : '…'}` : 'Sorting…'}</span>
            {:else if !s.made}{s.from === store.me.id ? 'Waiting' : `Waits for ${peers.nameOf(s.from)}`}
            {:else}{lines(s)} {lines(s) === 1 ? 'entry' : 'entries'}{asks ? `, ${asks} to confirm` : ''}{s.offers ? `, ${s.offers.length} not tracked yet` : ''}{/if}
          </span>
        </button>
        {#if s.made}<button type="button" class="chip" aria-label="Fine as it is" onclick={() => sorter.done(s.id)}><Icon name="check" size={16} /></button>{/if}
      </div>
    {/each}
    {#if list.length > 4}<p class="small dim">And {list.length - 4} more</p>{/if}
  </section>
{/if}

<style>
  .line {
    min-height: 52px;
  }
  .line > .grow {
    min-width: 0;
    display: grid;
    padding: 6px 0;
  }
  .said {
    display: block;
  }
</style>
