<script lang="ts">
  import { route } from '../state/route.svelte'
  import { clock } from '../state/clock.svelte'
  import Icon from '../ui/Icon.svelte'
  import { experiments, lab } from './experiments.svelte'
  import Judge from './Judge.svelte'
  /** Always one tap away: switch how this screen works, and say what you think while you still feel it. */
  const here = $derived(experiments.filter((e) => e.at === `#/${route.screen}`))
  let which = $state('')
  const e = $derived(here.find((x) => x.id === which) ?? here[0])
</script>

{#if route.screen !== 'lab'}
  <div class={['lab', { open: lab.open }]}>
    {#if lab.open}
      <div class="panel card stack">
        <div class="row spread"><b>Try this screen another way</b><button type="button" class="chip" aria-label="Close" onclick={() => (lab.open = false)}><Icon name="x" size={16} /></button></div>
        {#if e}
          {#if here.length > 1}<div class="scroll">{#each here as x (x.id)}<button type="button" class="chip" aria-pressed={x === e} onclick={() => (which = x.id)}>{x.id}</button>{/each}</div>{/if}
          <p>{e.question}</p>
          <div class="stack opts">
            {#each e.options as o (o.id)}
              <button type="button" class={['opt', { on: lab.pick(e.id) === o.id }]} aria-pressed={lab.pick(e.id) === o.id} onclick={() => lab.choose(e.id, o.id)}><b>{o.name}</b><span class="small dim">{o.idea}</span></button>
            {/each}
          </div>
          <Judge key="{e.id}.{lab.pick(e.id)}" />
        {:else}<p class="dim">Nothing to compare on this screen.</p>{/if}
        <a class="small" href="#/lab" onclick={() => (lab.open = false)}>Time machine, made-up data and everything else</a>
      </div>
    {:else}
      <button type="button" class={['fab', { shifted: clock.shifted }]} aria-label="Lab: try this screen another way" onclick={() => (lab.open = true)}><Icon name="lab" /></button>
    {/if}
  </div>
{/if}

<style>
  .lab {
    position: fixed;
    z-index: 6;
    top: calc(8px + var(--safe-t));
    right: 10px;
  }
  .fab {
    width: 44px;
    height: 44px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--ink);
    color: var(--page);
  }
  .shifted {
    background: var(--orange);
    color: #14140f;
  }
  .panel {
    width: min(360px, calc(100vw - 20px));
    max-height: 72dvh;
    overflow: auto;
    box-shadow: 0 10px 40px rgb(0 0 0 / 0.28);
    border: 1px solid var(--line);
    gap: 10px;
  }
  .opts {
    gap: 6px;
  }
  .opt {
    display: grid;
    padding: 8px 12px;
    border-radius: 10px;
    border: 1px solid var(--line);
  }
  .on {
    border: 2px solid var(--ink);
    padding: 7px 11px;
  }
</style>
