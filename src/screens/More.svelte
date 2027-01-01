<script lang="ts">
  import type { Component } from 'svelte'
  import Devices from '../more/Devices.svelte'
  import Alerts from '../more/Alerts.svelte'
  import Assistants from '../more/Assistants.svelte'
  import Contexts from '../more/Contexts.svelte'
  import Data from '../more/Data.svelte'
  import Deleted from '../more/Deleted.svelte'
  import Nomie from '../more/Nomie.svelte'
  import Nouns from '../more/Nouns.svelte'
  import Permissions from '../more/Permissions.svelte'
  import Plugins from '../more/Plugins.svelte'
  import Settings from '../more/Settings.svelte'
  import Sorting from '../more/Sorting.svelte'
  import Templates from '../more/Templates.svelte'
  import Todos from '../more/Todos.svelte'
  import { extras, PARTS } from '../state/parts'
  import { ui } from '../ui/ui.svelte'
  import { route } from '../state/route.svelte'
  import Icon from '../ui/Icon.svelte'
  const views: Record<string, Component> = { devices: Devices, alerts: Alerts, sorting: Sorting, nouns: Nouns, contexts: Contexts, todos: Todos, data: Data, deleted: Deleted, nomie: Nomie, templates: Templates, plugins: Plugins, assistants: Assistants, permissions: Permissions, settings: Settings }
  const KEY = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'
  const extra = $derived(extras())
  const part = $derived(PARTS.find((p) => p.id === route.parts[1]))
</script>

{#if part}
  {const View = $derived(views[part.id])}
  <header class="row"><a class="chip" href="#/more" aria-label="Back"><Icon name="left" size={18} /></a><h1>{part.name}</h1></header>
  <View />
{:else}
  <h1>More</h1>
  <button type="button" class="card row item" onclick={() => ui.show({ kind: 'find' })}><Icon name="search" size={24} /><span class="grow dim">Find or do anything</span><kbd class="small dim">{KEY} K</kbd></button>
  {#each extra as [id, name, about, icon] (id)}
    <a class="card row item" href="#/{id}"><Icon name={icon} size={24} /><span class="grow"><b>{name}</b><br /><span class="small dim">{about}</span></span><Icon name="right" size={18} /></a>
  {/each}
  {#each PARTS as p (p.id)}
    <a class="card row item" href="#/more/{p.id}"><Icon name={p.icon} size={24} /><span class="grow"><b>{p.name}</b><br /><span class="small dim">{p.about}</span></span><Icon name="right" size={18} /></a>
  {/each}
  <a class="card row item" href="#/lab"><Icon name="lab" size={24} /><span class="grow"><b>Lab</b><br /><span class="small dim">Compare ideas, travel in time, test this browser</span></span><Icon name="right" size={18} /></a>
{/if}

<style>
  kbd {
    font-family: inherit;
  }
  @media (pointer: coarse) {
    kbd {
      display: none;
    }
  }
  .item {
    text-align: left;
    color: inherit;
    text-decoration: none;
    gap: 14px;
  }
</style>
