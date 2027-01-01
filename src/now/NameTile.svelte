<script lang="ts">
  import { ago } from '../core/time'
  import { cue } from '../inputs/feedback.svelte'
  import { longPress } from '../inputs/gestures'
  import { write } from '../state/actions'
  import { contextOf, goingOf, note, signOf, usualDays, where } from '../state/contexts'
  import { faceOf, nounOf } from '../state/nouns'
  import { store } from '../state/store.svelte'
  import Sign from '../ui/Sign.svelte'
  import { ui } from '../ui/ui.svelte'

  /** Someone, somewhere or something that goes on, beside the trackers. One tap notes it. */
  let { tag, size = 1, row = false, small = false }: { tag: string; size?: 1 | 2; row?: boolean; small?: boolean } = $props()
  const name = $derived(tag.slice(1))
  const person = $derived(tag[0] === '@')
  const noun = $derived(person ? nounOf(name) : undefined)
  const context = $derived(person ? undefined : contextOf(name))
  const on = $derived(person ? undefined : goingOf(name))
  const label = $derived((noun ?? context)!.label)
  const emoji = $derived(noun ? faceOf(noun) : signOf(context!))
  const last = $derived((person ? store.ix.people : store.ix.contexts).get(name))
  const today = $derived((last ?? []).filter((s) => s.day === store.today).length)
  const says = $derived(on ? where(on) : today && person ? `${today} today` : last?.length ? ago(last.at(-1)!.at, store.ix.now) : '')
  const card = () => ui.show(person ? { kind: 'noun', name } : { kind: 'context', name })
  function tap() {
    cue('up')
    if (person) write(tag, { details: (id) => ui.show({ kind: 'note', id }) })
    // Saying it twice would mean nothing. What someone may want now is to end it.
    else if (on) card()
    else note(name, usualDays(name))
  }
</script>

<div class={['tile', { wide: size === 2 && !small, row, small: small && !row, on }]}>
  <button type="button" class="main" {@attach longPress(() => (cue('press'), card()))} onclick={tap}>
    <span class="emoji"><Sign of={(noun ?? context)!} {emoji} size="1.2em" /></span>
    <b class="cut">{label}</b>
    <small class="dim num cut">{says || ' '}</small>
  </button>
  {#if !small || row}<button type="button" class="edit" aria-label="{label}, details" onclick={card}><i></i><i></i><i></i></button>{/if}
</div>

<style>
  .tile {
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    position: relative;
    overflow: hidden;
    border-radius: 24px;
    background: var(--card);
    min-width: 0;
  }
  .on {
    box-shadow: inset 0 0 0 2px var(--accent);
  }
  .wide {
    grid-column: span 2;
  }
  .main {
    width: 100%;
    min-height: 96px;
    height: 100%;
    padding: 12px 12px 10px 16px;
    display: grid;
    align-content: space-between;
    text-align: left;
  }
  .main:active {
    background: var(--sunk);
  }
  .emoji {
    font-size: 1.6rem;
    line-height: 1.2;
  }
  small {
    font-size: 0.86rem;
  }
  .edit {
    position: absolute;
    top: 0;
    right: 0;
    width: 44px;
    height: 40px;
    display: flex;
    gap: 3px;
    align-items: center;
    justify-content: center;
  }
  .edit i {
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: var(--dim);
  }
  .small .main {
    min-height: 84px;
    padding: 8px 6px 6px;
    justify-items: center;
    text-align: center;
  }
  .small b,
  .small small {
    max-width: 100%;
    font-size: 0.8rem;
    line-height: 1.3;
  }
  .row .main {
    min-height: 52px;
    grid-template-columns: 38px 1fr auto;
    align-items: center;
    padding-right: 48px;
  }
  .row .edit {
    height: 52px;
  }
  .tile.row {
    display: block;
    grid-column: 1 / -1;
    border-radius: 26px;
  }
</style>
