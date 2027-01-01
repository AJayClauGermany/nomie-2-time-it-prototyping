<script lang="ts">
  import type { Component } from 'svelte'
  import Devices from '../more/Devices.svelte'
  import Alerts from '../more/Alerts.svelte'
  import Assistants from '../more/Assistants.svelte'
  import Contexts from '../more/Contexts.svelte'
  import Data from '../more/Data.svelte'
  import Nomie from '../more/Nomie.svelte'
  import Nouns from '../more/Nouns.svelte'
  import Permissions from '../more/Permissions.svelte'
  import Plugins from '../more/Plugins.svelte'
  import Settings from '../more/Settings.svelte'
  import Sorting from '../more/Sorting.svelte'
  import Templates from '../more/Templates.svelte'
  import Todos from '../more/Todos.svelte'
  import { store } from '../state/store.svelte'
  import { route } from '../state/route.svelte'
  import Icon, { type IconName } from '../ui/Icon.svelte'
  const parts: { id: string; name: string; about: string; icon: IconName; view: Component }[] = [
    { id: 'devices', name: 'Devices', about: 'Phone and laptop, in step and in private', icon: 'share', view: Devices },
    { id: 'alerts', name: 'Alerts', about: 'When a countdown is up or something runs too long', icon: 'bell', view: Alerts },
    { id: 'sorting', name: 'Just talk', about: 'Speak freely, and it is sorted on this device', icon: 'mic', view: Sorting },
    { id: 'nouns', name: 'People, places, things', about: 'A card for each @ in your notes', icon: 'people', view: Nouns },
    { id: 'contexts', name: 'What is going on', about: 'Travelling, ill, exams: days that belong together', icon: 'days', view: Contexts },
    { id: 'todos', name: 'To do', about: 'Every [ ] in your notes, in one list', icon: 'check', view: Todos },
    { id: 'data', name: 'Your data', about: 'Take it out, bring it in, keep a copy', icon: 'out', view: Data },
    { id: 'nomie', name: 'From Nomie', about: 'Bring your years with you, and try it first', icon: 'clock', view: Nomie },
    { id: 'templates', name: 'Templates', about: 'Share what you track, or begin with what others do', icon: 'plus', view: Templates },
    { id: 'plugins', name: 'Plugins', about: 'Small programs by others, safely locked in', icon: 'plus', view: Plugins },
    { id: 'assistants', name: 'Assistants', about: 'Off. AI that sees only what you allow', icon: 'pen', view: Assistants },
    { id: 'permissions', name: 'Permissions', about: 'Camera, microphone, location: what is allowed, and switches', icon: 'lock', view: Permissions },
    { id: 'settings', name: 'Settings', about: 'Text, units, start of the day, lock', icon: 'gear', view: Settings },
  ]
  /** Each of these is only there for those who turned it on. */
  const extra = $derived(([['goals', 'Goals', 'What you want to reach', 'check'], ['dashboards', 'Dashboards', 'Pages that you put together', 'insights'], ['streaks', 'Streaks and awards', 'Days in a row', 'lap']] as const).filter(([id]) => store.settings[id]))
  const part = $derived(parts.find((p) => p.id === route.parts[1]))
</script>

{#if part}
  {const View = $derived(part.view)}
  <header class="row"><a class="chip" href="#/more" aria-label="Back"><Icon name="left" size={18} /></a><h1>{part.name}</h1></header>
  <View />
{:else}
  <h1>More</h1>
  {#each extra as [id, name, about, icon] (id)}
    <a class="card row item" href="#/{id}"><Icon name={icon} size={24} /><span class="grow"><b>{name}</b><br /><span class="small dim">{about}</span></span><Icon name="right" size={18} /></a>
  {/each}
  {#each parts as p (p.id)}
    <a class="card row item" href="#/more/{p.id}"><Icon name={p.icon} size={24} /><span class="grow"><b>{p.name}</b><br /><span class="small dim">{p.about}</span></span><Icon name="right" size={18} /></a>
  {/each}
  <a class="card row item" href="#/lab"><Icon name="lab" size={24} /><span class="grow"><b>Lab</b><br /><span class="small dim">Compare ideas, travel in time, test this browser</span></span><Icon name="right" size={18} /></a>
{/if}

<style>
  .item {
    color: inherit;
    text-decoration: none;
    gap: 14px;
  }
</style>
