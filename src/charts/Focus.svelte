<script lang="ts">
  import { rangeOf } from '../core/periods'
  import { FOCUS, focus } from '../core/positivity'
  import { dayRange } from '../core/time'
  import type { Range } from '../core/types'
  import { store } from '../state/store.svelte'
  /** How often something was done for mind, body and spirit. */
  let { range = 'last-7' }: { range?: Range } = $props()
  const list = $derived(focus(store.ix, new Set(dayRange(...rangeOf(range, store.today, store.settings.weekStart)))))
  const most = $derived(Math.max(1, ...list.map((f) => f.n)))
</script>

<ul>
  {#each FOCUS as f, i (f.id)}
    <li><a href="#/look/%3D{f.id}"><span>{f.emoji} {f.name}</span><span class="track"><i style:width="{(list[i].n / most) * 100}%" style:background="var(--{f.colour})"></i></span><span class="num">{list[i].n}×</span></a></li>
  {/each}
</ul>

<style>
  a {
    display: grid;
    grid-template-columns: 84px 1fr 44px;
    gap: 8px;
    align-items: center;
    min-height: 44px;
    color: inherit;
    text-decoration: none;
  }
  .track {
    height: 14px;
  }
  i {
    display: block;
    height: 100%;
    border-radius: 0 4px 4px 0;
  }
  .num {
    text-align: right;
  }
</style>
