<script lang="ts">
  import { arithmetic } from '../core/formula'
  import { show } from '../core/insights'
  import type { Tracker } from '../core/types'
  import { clock } from '../state/clock.svelte'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import Past from './Past.svelte'
  /** Worked out from the other numbers of a day. */
  let { t }: { t: Tracker } = $props()
  const can = (formula: string) => arithmetic(formula, (n) => (store.byTag.has(n) ? 1.5 : null)) !== null
  const was = $derived(t.formulaWas ?? [])
  let waiting = $state<string>()
  let bad = $state('')
  const put = (f: Partial<Tracker>) => say('Changed', store.step(() => store.put('tracker', t.tag, f)))
  /** The days that would come out differently. Today always goes by the new one. */
  const days = $derived.by(() => {
    const since = was.length ? store.ix.dayOf(was.at(-1)!.until) : ''
    return t.formula && can(t.formula) ? [...store.ix.daily(t.tag).keys()].filter((d) => d >= since && d < store.today).length : 0
  })
  function change(text: string) {
    waiting = undefined
    bad = text && !can(text) ? text : ''
    if (bad || text === (t.formula ?? '')) return
    // Without one it is asked for again, and has nothing left to work out.
    if (!text) put({ formula: undefined, formulaWas: undefined })
    else if (days) waiting = text
    else put({ formula: text })
  }
  function answer(old: boolean) {
    // Both together, so that two devices never mix them up.
    put({ formula: waiting, formulaWas: old ? t.formulaWas : [...was, { until: clock.now(), formula: t.formula }] })
    waiting = undefined
  }
  const drop = (until: number) => {
    const left = was.filter((w) => w.until !== until)
    put({ formula: t.formula, formulaWas: left.length ? left : undefined })
  }
</script>

<label class="small dim">Worked out from others, instead of asked
  <input value={t.formula ?? ''} placeholder="8 - sleep" onchange={(e) => change(e.currentTarget.value.trim())} aria-invalid={!!bad || (!!t.formula && !can(t.formula))} />
  {#if bad || (t.formula && !can(t.formula))}<span class="warn">This cannot be worked out. Use tags, numbers and + − * / ( )</span>{:else if t.formula}<span>Latest: {[...store.ix.daily(t.tag).values()].slice(-1).map((v) => show(store.ix, t.tag, v))[0] ?? 'no day with all of them yet'}</span>{/if}
</label>
<Past ask={waiting && `${days === 1 ? 'One earlier day was' : `${days} earlier days were`} worked out with the one before.`} {answer} kept={was.map((w) => ({ until: w.until, text: w.formula ?? 'nothing', drop: () => drop(w.until) }))} />

<style>
  .warn {
    color: var(--warn);
  }
</style>
