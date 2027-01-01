<script lang="ts">
  import { wayOf } from '../core/adding'
  import type { Tracker } from '../core/types'
  import { withAdds } from '../state/log'
  import { store } from '../state/store.svelte'
  import { token } from '../core/text'
  /** What happens when it is logged. All of it can be left alone. */
  let { t }: { t: Tracker } = $props()
  const edit = (f: Partial<Tracker>) => store.put('tracker', t.tag, f)
  const asks = $derived(!['timer', 'form', 'tick'].includes(t.type) && !t.formula)
  const number = $derived(t.type === 'value' || t.type === 'range')
  const any = $derived(t.preset !== undefined || t.tap || !!t.adds || t.skipZeros)
  /** One tap has to have something to say. */
  const ready = $derived(t.type === 'value' || t.preset !== undefined)
  function preset(v: string) {
    const n = number ? Number(v.replace(',', '.')) : undefined
    edit({ preset: !v.trim() || (number && !Number.isFinite(n)) ? undefined : (n ?? v.trim()), ...(v.trim() || t.type === 'value' ? {} : { tap: undefined }) })
  }
</script>

{#if !t.formula && t.type !== 'form'}
  <details open={any || undefined}>
    <summary><h3>When you log it</h3></summary>
    <div class="stack tight">
      {#if asks}
        {#if t.type === 'choice'}
          <label class="small dim">Begins with<select value={t.preset ?? ''} onchange={(e) => preset(e.currentTarget.value)}><option value="">nothing</option>{#each (t.picks ?? []).filter((p) => !p.endsWith(':')) as p (p)}<option>{p}</option>{/each}</select></label>
        {:else if t.type === 'yesno'}
          <label class="small dim">Begins with<select value={String(t.preset ?? '')} onchange={(e) => edit({ preset: e.currentTarget.value ? Number(e.currentTarget.value) : undefined })}><option value="">nothing</option><option value="1">Yes</option><option value="0">No</option></select></label>
        {:else}<label class="small dim">Begins with{t.unit ? `, in ${t.unit}` : ''}<input value={t.preset ?? ''} inputmode={number ? 'decimal' : 'text'} placeholder="Nothing. You choose each time" onchange={(e) => preset(e.currentTarget.value)} /></label>{/if}
        <label class="row"><input type="checkbox" checked={!!t.tap && ready} disabled={!ready} onchange={(e) => edit({ tap: e.currentTarget.checked || undefined })} /><span>One tap saves it<br /><span class="small dim">{ready ? 'Without asking. Hold the tile to change the value' : 'Say above what it begins with'}</span></span></label>
      {/if}
      <label class="small dim">Goes along with each one<input value={t.adds ?? ''} placeholder="#water(200ml) or any words" autocapitalize="off" onchange={(e) => edit({ adds: e.currentTarget.value.trim() || undefined })} />
        <span>{#if t.adds}Saves “{withAdds(token(t.tag, t.type === 'tick' || t.type === 'timer' ? undefined : (t.preset ?? 3)), { [t.tag]: t.type === 'timer' ? '25 min' : undefined })}”{:else}<code>{'{value}'}</code> in it becomes what you gave{/if}</span></label>
      {#if number && wayOf(t) === 'mean'}<label class="row"><input type="checkbox" checked={t.skipZeros ?? false} onchange={(e) => edit({ skipZeros: e.currentTarget.checked || undefined })} /><span>A 0 is no answer<br /><span class="small dim">Leave it out of the average</span></span></label>{/if}
    </div>
  </details>
{/if}

<style>
  .tight {
    gap: 10px;
  }
  summary {
    min-height: 40px;
    align-content: center;
    cursor: pointer;
  }
  h3 {
    display: inline;
  }
</style>
