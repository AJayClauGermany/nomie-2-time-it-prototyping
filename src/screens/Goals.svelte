<script lang="ts">
  import { goals } from '../state/goals'
  import { store } from '../state/store.svelte'
  import GoalLine from '../ui/GoalLine.svelte'
  import Icon from '../ui/Icon.svelte'
  import Off from '../ui/Off.svelte'
  import { ui } from '../ui/ui.svelte'
  /** What someone wants to reach. Worked out from what is logged, also for the time before the goal was set. */
  const list = $derived(goals())
  const groups = $derived(([['day', 'Each day'], ['week', 'Each week'], ['month', 'Each month']] as const).map(([per, name]) => ({ name, list: list.filter((g) => g.per === per) })).filter((g) => g.list.length))
</script>

<h1>Goals</h1>
{#if !store.settings.goals}<Off what="goals" name="Goals" />
{:else}
  {#each groups as g (g.name)}
    <section class="stack tight">{#if groups.length > 1}<h2>{g.name}</h2>{/if}{#each g.list as x (x.id)}<GoalLine goal={x} />{/each}</section>
  {:else}<p class="dim">At least seven hours of sleep, in bed before eleven, at most three coffees. What was logged so far counts at once.</p>{/each}
  <button type="button" class="button" onclick={() => ui.show({ kind: 'goal' })}><Icon name="plus" size={18} /> Set a goal</button>
{/if}

<style>
  .tight {
    gap: 8px;
  }
</style>
