<script lang="ts">
  import { feedback } from '../inputs/feedback.svelte'
  import { disallow, hosts } from '../platform/hosts'
  import { permissions } from '../platform/permissions.svelte'
  import { canListen, mayStay, where } from '../platform/speech'
  import { store, type Settings } from '../state/store.svelte'
  import { LANGS } from '../lang/lang'
  import { load, save } from '../platform/local'
  import { looks, SIZES } from '../state/device.svelte'
  import { places } from '../state/start'
  import { changeSystem, foreign } from '../state/trackers'
  import LockSettings from './LockSettings.svelte'
  import Switch from '../ui/Switch.svelte'
  const s = $derived(store.settings)
  const list = hosts()
  function begin(v: string) {
    store.set('bySleep', v === 'sleep')
    store.set('dayStart', v === 'sleep' ? 4 : Number(v))
  }
  let speech = $state(canListen() ? 'unknown' : 'none')
  $effect(() => {
    if (s.listen) void where().then((w) => (speech = w))
  })
</script>

{#snippet toggle(key: 'hour12' | 'places' | 'listen', name: string, about: string, off = false)}
  <label class="row spread set"><span class="grow"><b>{name}</b><br /><span class="small dim">{about}</span></span><input type="checkbox" switch checked={s[key]} disabled={off} onchange={(e) => (store.set(key, e.currentTarget.checked), key === 'places' && e.currentTarget.checked && permissions.use('location', true))} /></label>
{/snippet}

<section class="card">
  {@render toggle('hour12', '12-hour clock', '7:05 PM instead of 19:05')}
  <label class="row spread set"><span class="grow"><b>A new day begins</b><br /><span class="small dim">{s.bySleep ? `At one in the morning it is still today, until you sleep. Naps do not count. Without a recorded night, at ${s.dayStart}:00` : 'Before that, it still counts as the evening before'}</span></span>
    <select value={s.bySleep ? 'sleep' : String(s.dayStart)} onchange={(e) => begin(e.currentTarget.value)}><option value="sleep">After I sleep</option>{#each [0, 1, 2, 3, 4, 5, 6] as h (h)}<option value={String(h)}>{h === 0 ? 'At midnight' : `At ${h}:00`}</option>{/each}</select></label>
  <label class="row spread set"><span class="grow"><b>Colours</b></span>
    <select value={s.colours} onchange={(e) => store.set('colours', e.currentTarget.value as Settings['colours'])}><option value="auto">Like the device</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
  <label class="row spread set"><span class="grow"><b>Language</b><br /><span class="small dim">Notes can be in any. Only sorting what you say knows English alone</span></span>
    <select value={load('lang', '')} onchange={(e) => (save('lang', e.currentTarget.value || undefined), location.reload())}><option value="">Like the browser</option>{#each Object.entries(LANGS) as [id, name] (id)}<option value={id} lang={id}>{name}</option>{/each}</select></label>
  <label class="row spread set"><span class="grow"><b>Text</b><br /><span class="small dim">Only on this device</span></span>
    <select value={String(looks.size)} onchange={(e) => looks.resize(Number(e.currentTarget.value))}>{#each SIZES as [n, name] (n)}<option value={String(n)}>{name}</option>{/each}</select></label>
  <label class="row spread set"><span class="grow"><b>A week begins</b></span>
    <select value={String(s.weekStart)} onchange={(e) => store.set('weekStart', Number(e.currentTarget.value) as Settings['weekStart'])}><option value="1">On Monday</option><option value="0">On Sunday</option><option value="6">On Saturday</option></select></label>
  <label class="row spread set"><span class="grow"><b>Units</b><br /><span class="small dim">{s.units === 'metric' ? 'kg, km, ml, °C' : 'lb, mi, fl oz, °F'}, for what you add from now on. You can write any unit in a note</span></span>
    <select value={s.units} onchange={(e) => store.set('units', e.currentTarget.value as Settings['units'])}><option value="metric">Metric</option><option value="imperial">Imperial</option></select></label>
  {#if foreign().length}<div class="row spread set"><span class="grow small dim">{foreign().map((t) => t.label).join(', ')} {foreign().length === 1 ? 'is' : 'are'} in the other one. What you wrote stays as it is</span><button type="button" class="button small" onclick={changeSystem}>Change</button></div>{/if}
  <label class="row spread set"><span class="grow"><b>Opens with</b></span>
    <select value={places().some(([id]) => id === s.opens) ? s.opens : 'now'} onchange={(e) => store.set('opens', e.currentTarget.value)}>{#each places() as [id, name] (id)}<option value={id}>{name}</option>{/each}</select></label>
  <label class="row spread set"><span class="grow"><b>Sound</b><br /><span class="small dim">Soft clicks while setting values</span></span><input type="checkbox" switch bind:checked={feedback.sound} /></label>
</section>
<section class="card">
  {@render toggle('places', 'Remember where', 'Adds the place to new notes, only to about 100 m. Never leaves in anything a plugin or assistant can read')}
  {@render toggle('listen', 'Turn speech into text', speech === 'none' ? 'This browser cannot. The microphone on your keyboard does the same' : speech === 'here' ? 'Happens on this device' : !s.listen && mayStay() ? 'Your browser can do this on the device if it has your language. Otherwise it may send the sound to its maker' : 'Your browser may send the sound to its maker to do this. The recording itself stays here', speech === 'none')}
</section>
<section class="card">
  <h2>If you want it</h2>
  <p class="small dim">Off, there is no trace of them anywhere. On, they show what is there already.</p>
  <Switch name="Goals" about="At least seven hours of sleep, in bed before eleven" checked={s.goals} onchange={(v) => store.set('goals', v)} />
  <Switch name="Dashboards" about="Pages of numbers and charts that you put together" checked={s.dashboards} onchange={(v) => store.set('dashboards', v)} />
  <Switch name="Streaks and awards" about="Days in a row, and something for the hundredth hour" checked={s.streaks} onchange={(v) => store.set('streaks', v)} />
</section>
<LockSettings />
{#if list.length}
  <section class="card stack">
    <h2>May talk to</h2>
    <p class="small dim">Besides the place it was loaded from, this app can reach only these. The browser enforces it.</p>
    {#each list as h (h)}<div class="row spread"><span>{h}</span><button type="button" class="button small" onclick={() => (disallow(h), location.reload())}>Remove</button></div>{/each}
  </section>
{/if}
<p class="small"><a href="#/more/permissions">What the browser allows: camera, microphone, location</a></p>
<label class="card small dim">This device is called<input value={store.me.name} maxlength="30" onchange={(e) => e.currentTarget.value.trim() && store.rename(e.currentTarget.value.trim())} /></label>

<style>
  .set {
    padding: 10px 0;
    min-height: 56px;
    border-bottom: 1px solid var(--line);
  }
  .set:last-child {
    border: 0;
  }
  select {
    width: auto;
    max-width: 52%;
  }
</style>
