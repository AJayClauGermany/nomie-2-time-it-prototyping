<script lang="ts">
  import { feedback } from '../inputs/feedback.svelte'
  import { disallow, hosts } from '../platform/hosts'
  import { canListen, mayStay, where } from '../platform/speech'
  import { store, type Settings } from '../state/store.svelte'
  const s = $derived(store.settings)
  const list = hosts()
  let speech = $state(canListen() ? 'unknown' : 'none')
  $effect(() => {
    if (s.listen) void where().then((w) => (speech = w))
  })
</script>

{#snippet toggle(key: 'hour12' | 'places' | 'listen', name: string, about: string, off = false)}
  <label class="row spread set"><span class="grow"><b>{name}</b><br /><span class="small dim">{about}</span></span><input type="checkbox" switch checked={s[key]} disabled={off} onchange={(e) => store.set(key, e.currentTarget.checked)} /></label>
{/snippet}

<section class="card">
  {@render toggle('hour12', '12-hour clock', '7:05 PM instead of 19:05')}
  <label class="row spread set"><span class="grow"><b>A day starts at</b><br /><span class="small dim">Before that, it still counts as the evening before</span></span>
    <select value={s.dayStart} onchange={(e) => store.set('dayStart', Number(e.currentTarget.value))}>{#each [0, 1, 2, 3, 4, 5, 6] as h (h)}<option value={h}>{h}:00</option>{/each}</select></label>
  <label class="row spread set"><span class="grow"><b>Colours</b></span>
    <select value={s.colours} onchange={(e) => store.set('colours', e.currentTarget.value as Settings['colours'])}><option value="auto">Like the device</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
  <label class="row spread set"><span class="grow"><b>Sound</b><br /><span class="small dim">Soft clicks while setting values</span></span><input type="checkbox" switch bind:checked={feedback.sound} /></label>
</section>
<section class="card">
  {@render toggle('places', 'Remember where', 'Adds the place to new notes, only to about 100 m. Never leaves in anything a plugin or assistant can read')}
  {@render toggle('listen', 'Turn speech into text', speech === 'none' ? 'This browser cannot. The microphone on your keyboard does the same' : speech === 'here' ? 'Happens on this device' : !s.listen && mayStay() ? 'Your browser can do this on the device if it has your language. Otherwise it may send the sound to its maker' : 'Your browser may send the sound to its maker to do this. The recording itself stays here', speech === 'none')}
</section>
{#if list.length}
  <section class="card stack">
    <h2>May talk to</h2>
    <p class="small dim">Besides the place it was loaded from, this app can reach only these. The browser enforces it.</p>
    {#each list as h (h)}<div class="row spread"><span>{h}</span><button type="button" class="button small" onclick={() => (disallow(h), location.reload())}>Remove</button></div>{/each}
  </section>
{/if}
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
  }
  input[type='checkbox'] {
    width: 26px;
    height: 26px;
  }
</style>
