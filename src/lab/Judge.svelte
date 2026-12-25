<script lang="ts">
  import { lab } from './experiments.svelte'
  let { key }: { key: string } = $props()
  const v = $derived(lab.verdicts[key])
</script>

<div class="judge">
  <div class="row" role="radiogroup" aria-label="What do you think?">
    {#each [['works', 'Works'], ['maybe', 'Maybe'], ['doesnt', 'Doesn’t']] as const as [s, n] (s)}<button type="button" class="chip" role="radio" aria-checked={v?.score === s} onclick={() => lab.judge(key, { score: s })}>{n}</button>{/each}
  </div>
  {#if v}{#key key}<textarea rows="1" placeholder="Why?" aria-label="Why" value={v.note} oninput={(e) => lab.judge(key, { note: e.currentTarget.value })}></textarea>{/key}{/if}
</div>

<style>
  .judge {
    display: grid;
    gap: 6px;
  }
</style>
