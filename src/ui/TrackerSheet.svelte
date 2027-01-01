<script lang="ts">
  import { untrack } from 'svelte'
  import { wayOf, type Way } from '../core/adding'
  import { toTag } from '../core/text'
  import { MIN, parseLength } from '../core/time'
  import type { Aim, Colour, Tracker, TrackerType } from '../core/types'
  import { controlFor, fitting } from '../inputs/registry'
  import type { Exact } from '../inputs/shared'
  import { contextOf, editContext, going, titleOf } from '../state/contexts'
  import { store } from '../state/store.svelte'
  import { changeUnit, duplicate, place, removeTracker } from '../state/trackers'
  import { setUp } from '../state/trackers'
  import { ofTracker, sendFile, sendLink } from '../state/templates'
  import { asksMore } from '../state/log'
  import Formula from './Formula.svelte'
  import Icon from './Icon.svelte'
  import MadeOf from './MadeOf.svelte'
  import Logging from './Logging.svelte'
  import Picture from './Picture.svelte'
  import Worth from './Worth.svelte'
  import ScaleWords from './ScaleWords.svelte'
  import Spark from './Spark.svelte'
  import { ui } from './ui.svelte'

  /** Everything about one thing that is tracked. Changes apply at once and can be tried right here. */
  let { tag, type, down = false }: { tag?: string; type?: TrackerType; down?: boolean } = $props()

  const COLOURS: Colour[] = ['blue', 'orange', 'aqua', 'yellow', 'magenta', 'green', 'violet', 'red']
  const EMOJI: Record<TrackerType, string> = { timer: '⏱️', tick: '👆', range: '🎚️', value: '🔢', choice: '🔘', yesno: '✅', text: '✍️', form: '📝' }
  let name = $state('')
  let made = $state(untrack(() => tag))
  const t = $derived(made ? store.byTag.get(made) : undefined)
  let trial = $state<Exact>(null)
  const edit = (f: Partial<Tracker>) => made && store.put('tracker', made, f)

  const SIZES: [0 | 1 | 2, string, string][] = [[0, 'Not shown', 'Still there in notes and under Add'], [1, 'Small', 'One column. Tap to log, hold for details'], [2, 'Wide', 'Two columns, set it without opening anything']]
  const WAYS: [Way, string, string][] = [
    ['sum', 'All of them added up', 'Glasses of water, money spent. A day without any is a 0'],
    ['mean', 'Their average', 'A mood, blood pressure'],
    ['last', 'The last one', 'Body weight, a balance'],
    ['max', 'The highest', 'The heaviest lift, a fever'],
    ['min', 'The lowest', 'A resting pulse'],
    ['rise', 'How far it went up since last time', 'An odometer, a power meter, a page number. Log what it shows'],
  ]
  const START: Record<TrackerType, Partial<Tracker>> = {
    timer: { ask: {} }, tick: {}, range: { min: 1, max: 5, step: 1 }, value: { min: 0, max: 100, step: 1 }, choice: { picks: ['one', 'two'] }, yesno: {}, text: {}, form: { items: [] },
  }
  function create(e: SubmitEvent) {
    e.preventDefault()
    let base = toTag(name)
    if (!base || !type) return
    while (store.byTag.has(base)) base += '_2'
    const used = new Map(COLOURS.map((c) => [c, store.trackers.filter((x) => x.colour === c).length]))
    const colour = COLOURS.toSorted((a, b) => used.get(a)! - used.get(b)!)[0]
    const count = down ? { emoji: '⏳', aim: { ms: lengths(first) ?? [5 * MIN], then: 'on' as const } } : {}
    store.put('tracker', base, { tag: base, label: name.trim(), emoji: EMOJI[type], colour, type, ...START[type], ...count })
    place(base, type === 'timer' ? 2 : 1)
    made = base
  }
  let first = $state('5')
  const aim = $derived(t?.aim)
  const setAim = (f: Partial<Aim>) => aim && edit({ aim: { ...aim, ...f } })
  /** "25, 45, 1h 30m". Undefined if a part of it is no length. */
  function lengths(text: string): number[] | undefined {
    const list = text.split(',').filter((x) => x.trim()).map((x) => (/^\s*[\d.]+\s*$/.test(x) ? Number(x) * MIN : parseLength(x)))
    return list.length && list.every((x): x is number => !!x && x > 0) ? [...new Set(list)] : undefined
  }
  const written = (ms: number) => (ms % MIN ? `${ms >= MIN ? `${Math.floor(ms / MIN)}m ` : ''}${Math.round((ms % MIN) / 1000)}s` : String(ms / MIN))
  const timers = $derived(store.trackers.filter((x) => x.type === 'timer' && x.tag !== made))
  // A card can also ask how long something took. A timer that ends knows that already.
  const others = $derived(store.trackers.filter((x) => x.tag !== made && (x.type !== 'timer' || t?.type === 'form') && x.type !== 'form' && !x.formula))
  const toggle = (list: string[] | undefined, x: string) => (list?.includes(x) ? list.filter((y) => y !== x) : [...(list ?? []), x])
  const number = (e: Event) => {
    const n = Number((e.currentTarget as HTMLInputElement).value)
    return Number.isFinite(n) ? n : undefined
  }
</script>

{#if !made}
  <form class="stack" onsubmit={create}>
    <!-- svelte-ignore a11y_autofocus (the sheet was opened to type this) -->
    <label>What is it called?<input bind:value={name} autofocus required maxlength="40" placeholder={down ? 'Tea' : type === 'timer' ? 'Reading' : type === 'tick' ? 'Coffee' : type === 'range' ? 'Pain' : 'Name'} /></label>
    {#if down}<label>How many minutes?<input bind:value={first} inputmode="text" aria-invalid={!lengths(first)} placeholder="25" /><span class="small dim">Several are fine: 5, 10, 45s</span></label>{/if}
    <button class="button main" disabled={!toTag(name) || (down && !lengths(first))}>Add {name.trim()}</button>
  </form>
{:else if t}
  <div class="stack" style:--c="var(--{t.colour})">
    <div class="row">
      <Picture emoji={t.emoji} picture={t.picture} set={(f) => edit('emoji' in f ? { emoji: f.emoji ?? '•' } : f)} />
      <input class="grow" aria-label="Name" value={t.label} maxlength="40" onchange={(e) => e.currentTarget.value.trim() && edit({ label: e.currentTarget.value.trim() })} />
    </div>
    <div class="row colours" role="radiogroup" aria-label="Colour">
      {#each COLOURS as c (c)}<button type="button" role="radio" aria-checked={t.colour === c} aria-label={c} style:--x="var(--{c})" onclick={() => edit({ colour: c })}></button>{/each}
    </div>
    <Spark tag={t.tag} />
    {#if store.ix.of(t.tag).length || t.formula}<a class="button small quiet start" href="#/look/{encodeURIComponent(t.tag)}"><Icon name="insights" size={16} /> Look back on it</a>{/if}
    {#if store.settings.goals && !['form', 'text'].includes(t.type)}<button type="button" class="button small quiet start" onclick={() => ui.show({ kind: 'goal', of: t.tag })}><Icon name="check" size={16} /> Set a goal</button>{/if}

    {#if !t.formula && !['timer', 'form', 'tick'].includes(t.type)}
      <section>
        <h3>How it asks</h3>
        <p class="small dim">The data stays the same, so try them.</p>
        <div class="gallery">
          {#each fitting(t) as c (c.id)}
            {const View = $derived(c.view)}
            {const on = $derived(controlFor(t).id === c.id)}
            <div class={['opt', { on }]}>
              <button type="button" class="row spread" aria-pressed={on} onclick={() => edit({ input: c.id })}><b>{c.name}</b>{#if on}<Icon name="check" size={18} />{:else}<span class="small dim">Use</span>{/if}</button>
              <p class="small dim">{c.idea}</p>
              <View tracker={t} value={trial} usual={store.ix.usual(t.tag)} set={(v) => (trial = v)} />
            </div>
          {/each}
        </div>
      </section>
    {/if}

    {#if t.type === 'range' || t.type === 'value'}
      <div class="four">
        <label class="small dim">From<input type="number" value={t.min ?? 0} step="any" onchange={(e) => edit({ min: number(e) })} /></label>
        <label class="small dim">To<input type="number" value={t.max ?? 100} step="any" onchange={(e) => edit({ max: number(e) })} /></label>
        <label class="small dim">Steps of<input type="number" value={t.step ?? 1} min="0" step="any" onchange={(e) => edit({ step: number(e) || 1 })} /></label>
        <label class="small dim">Unit<input value={t.unit ?? ''} list="units" autocapitalize="off" onchange={(e) => changeUnit(t, e.currentTarget.value.trim() || undefined)} /></label>
      </div>
      <datalist id="units">{#each ['g', 'oz', 'ml', 'fl oz', 'cups', 'kg', 'lb', 'km', 'mi', 'min', 'kcal', '°C', '°F', '%'] as u (u)}<option value={u}></option>{/each}</datalist>
      {#if t.type === 'range'}<ScaleWords {t} />{/if}
    {/if}
    {#if t.type === 'value' || t.type === 'range'}
      <label class="small dim">What counts for a day
        <select value={wayOf(t)} onchange={(e) => edit({ math: e.currentTarget.value as Way })}>{#each WAYS as [id, title] (id)}{#if id !== 'rise' || t.type === 'value'}<option value={id}>{title}</option>{/if}{/each}</select>
        <span>{WAYS.find(([id]) => id === wayOf(t))![2]}</span>
      </label>
    {/if}
    {#if t.type === 'choice'}
      <label class="small dim">Choices, one a line. With a colon at its end, a line is a heading. <code>#run</code> or <code>@sam</code> is logged itself<textarea rows="3" value={(t.picks ?? []).join('\n')} onchange={(e) => edit({ picks: [...new Set(e.currentTarget.value.split('\n').map((x) => x.replace(/[()]/g, '').trim()).filter(Boolean))] })}></textarea></label>
      <label class="row"><input type="checkbox" checked={t.many ?? false} onchange={(e) => edit({ many: e.currentTarget.checked || undefined })} /> Several can be chosen at once</label>
    {/if}

    {#if t.type === 'form'}
      <section>
        <h3>Asked together</h3>
        <div class="row wrap">{#each others as o (o.tag)}<button type="button" class="chip" aria-pressed={t.items?.includes(o.tag) ?? false} onclick={() => edit({ items: toggle(t.items, o.tag) })}>{o.emoji} {o.label}</button>{/each}</div>
        {#if !others.length}<p class="dim small">Add something to ask about first.</p>{/if}
      </section>
    {/if}
    {#if t.type === 'timer'}
      <section>
        <div class="row spread"><h3>Counts</h3>
          <span class="row" role="radiogroup" aria-label="Counts">
            <button type="button" class="chip" role="radio" aria-checked={!aim} onclick={() => edit({ aim: undefined })}>up</button>
            <button type="button" class="chip" role="radio" aria-checked={!!aim} onclick={() => !aim && edit({ aim: { ms: [25 * MIN], then: 'on' } })}>down</button>
          </span>
        </div>
        {#if aim}
          <label class="small dim">From, in minutes. The first is what Start uses<input value={aim.ms.map(written).join(', ')} onchange={(e) => { const ms = lengths(e.currentTarget.value); if (ms) setAim({ ms }); else e.currentTarget.value = aim.ms.map(written).join(', ') }} /></label>
          <div class="two">
            <label class="small dim">At zero<select value={aim.then} onchange={(e) => setAim({ then: e.currentTarget.value as Aim['then'], ...(e.currentTarget.value === 'next' && !aim.next ? { next: timers[0]?.tag } : {}) })}><option value="on">goes on counting</option><option value="stop">stops by itself</option>{#if timers.length}<option value="next">starts another</option>{/if}</select></label>
            <label class="small dim">{aim.then === 'next' ? 'Starts' : 'Offers'}<select value={aim.next ?? ''} disabled={aim.then === 'stop'} onchange={(e) => setAim({ next: e.currentTarget.value || undefined })}>{#if aim.then !== 'next'}<option value="">nothing</option>{/if}{#each timers as x (x.tag)}<option value={x.tag}>{x.label}</option>{/each}</select></label>
          </div>
          <div class="two">
            <label class="small dim">Every … time a day is longer<input type="number" min="0" max="20" value={aim.long?.every ?? ''} placeholder="never" onchange={(e) => { const every = number(e); setAim({ long: every && every > 1 ? { every, ms: aim.long?.ms ?? 3 * aim.ms[0] } : undefined }) }} /></label>
            {#if aim.long}<label class="small dim">Then, in minutes<input value={written(aim.long.ms)} onchange={(e) => { const ms = lengths(e.currentTarget.value)?.[0]; if (ms) setAim({ long: { ...aim.long!, ms } }) }} /></label>{/if}
          </div>
          <label class="row small"><input type="checkbox" checked={aim.up ?? false} onchange={(e) => setAim({ up: e.currentTarget.checked || undefined })} /> Show the time that has passed instead</label>
        {/if}
      </section>
      {#each [['start', 'Ask when it starts', 'A plan, a warm-up, how you feel'], ['lap', 'Laps', 'Sets, chapters, rounds'], ['end', 'Ask when it ends', 'How it went, to compare with before']] as const as [m, title, about] (m)}
        <section>
          <div class="row spread">
            <h3>{title}</h3>
            {#if m === 'lap'}<label class="row small"><input type="checkbox" checked={t.ask?.lap !== undefined} onchange={(e) => edit({ ask: { ...t.ask, lap: e.currentTarget.checked ? [] : undefined } })} /> Lap button</label>{/if}
          </div>
          <p class="small dim">{about}</p>
          {#if m !== 'lap' || t.ask?.lap}
            <div class="row wrap">{#each others as o (o.tag)}<button type="button" class="chip" aria-pressed={t.ask?.[m]?.includes(o.tag) ?? false} onclick={() => edit({ ask: { ...t.ask, [m]: toggle(t.ask?.[m], o.tag) } })}>{o.emoji} {o.label}</button>{/each}</div>
          {/if}
        </section>
      {/each}
      <a class="row zen" href="#/zen/{t.tag}"><Icon name="full" /><span class="grow"><b>Zen view</b><br /><span class="small dim">Only the time, as large as it gets. The gear in it chooses what else is there{t.zen?.open ? '. Opens when it starts' : ''}</span></span><Icon name="right" size={18} /></a>
      <label class="small dim">Takes turns with others in
        <input value={t.lane ?? ''} placeholder="Nothing: runs beside everything" list="lanes" onchange={(e) => edit({ lane: e.currentTarget.value.trim() || undefined })} />
        <datalist id="lanes">{#each new Set(store.trackers.map((x) => x.lane).filter(Boolean)) as l (l)}<option value={l}></option>{/each}</datalist>
      </label>
    {/if}
    {#if t.type === 'value' || t.type === 'tick'}
      <Formula {t} />
    {/if}
    {#if t.type !== 'text' && t.type !== 'form' && t.type !== 'choice'}
      <div class="row spread small"><span class="dim">For you, better is</span>
        <span class="row">{#each [['up', 'more'], ['down', 'less'], [undefined, 'neither']] as const as [g, n] (n)}<button type="button" class="chip" aria-pressed={t.good === g} onclick={() => edit({ good: g })}>{n}</button>{/each}</span>
      </div>
    {/if}
    <Logging {t} />
    <Worth {t} />
    {#if !t.formula}<MadeOf {t} />{/if}
    <section>
      <h3>Share</h3>
      <p class="small dim">How it is set up, with what it asks for. Nothing you logged.</p>
      <div class="row wrap"><button type="button" class="button small" onclick={() => sendLink(ofTracker(t))}><Icon name="share" size={16} /> As a link</button><button type="button" class="button small" onclick={() => sendFile(ofTracker(t))}>As a file</button></div>
    </section>
    <section>
      <div class="row spread"><h3>On Now</h3><button type="button" class="button small quiet" onclick={() => ui.show({ kind: 'tabs' })}>Arrange…</button></div>
      {#each store.boards.filter((b) => !b.all) as b (b.id)}
        {const size = $derived(b.tiles.find((x) => x.tag === t.tag)?.size ?? 0)}
        {#if store.boards.length > 1}<span class="small dim">{b.name}</span>{/if}
        <div class={['sizes', { timer: t.type === 'timer' }]} role="radiogroup" aria-label={store.boards.length > 1 ? `On ${b.name}` : 'On Now'}>
          {#each SIZES as [n, title, about] (n)}
            {#if !(n === 1 && t.type === 'timer')}
              <button type="button" role="radio" aria-checked={size === n} onclick={() => place(t.tag, n, b.id)}>
                <span class="look" aria-hidden="true">{#each [0, 1] as c (c)}<i class={{ on: n === 2 || (n === 1 && c === 0), wide: n === 2 && c === 0, gone: n === 2 && c === 1 }}></i>{/each}</span>
                <b>{t.type === 'timer' && n === 2 ? 'Shown' : title}</b><small class="dim">{t.type === 'timer' && n === 2 ? 'With its buttons. Holding it starts and stops it' : n === 2 && (['tick', 'text', 'form'].includes(t.type) || asksMore(t) || t.formula) ? 'Two columns, easier to hit' : about}</small>
              </button>
            {/if}
          {/each}
        </div>
      {/each}
    </section>
    {#each new Set(going().map((e) => e.name)) as name (name)}
      <label class="row"><input type="checkbox" checked={contextOf(name).hides?.includes(t.tag) ?? false} onchange={() => { const now = contextOf(name).hides ?? []; const next = toggle(now, t.tag); editContext(name, { hides: next.length ? next : undefined }) }} /> Put away while this goes on: {titleOf(name)}</label>
    {/each}
    <div class="row spread wrap">
      <button type="button" class="button small danger" onclick={() => (ui.close(), removeTracker(t))}><Icon name="trash" size={16} /> Remove</button>
      <button type="button" class="button small quiet" onclick={() => ui.show({ kind: 'tracker', tag: duplicate(t) })}>Make another like it</button>
      <span class="small dim">Written as <code>#{t.tag}</code></span>
    </div>
  </div>
{:else}
  <div class="stack">
    <p>#{made} was only ever typed. Give it a name to choose how it looks and asks.</p>
    <button type="button" class="button main" onclick={() => setUp(made!)}>Set it up</button>
  </div>
{/if}

<style>
  .start {
    justify-self: start;
  }
  .colours {
    justify-content: space-between;
  }
  .colours button {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--x);
  }
  .colours [aria-checked='true'] {
    outline: 3px solid var(--ink);
    outline-offset: 2px;
  }
  .gallery,
  .opt {
    /* A ruler from 0 to 300 kg is longer than a phone is wide, and scrolls by itself. */
    grid-template-columns: minmax(0, 1fr);
  }
  .gallery {
    display: grid;
    gap: 10px;
    margin-top: 8px;
  }
  .opt {
    padding: 4px 12px 12px;
    border-radius: 12px;
    border: 1px solid var(--line);
    display: grid;
    gap: 6px;
  }
  .opt.on {
    border: 2px solid var(--ink);
  }
  .opt > button {
    min-height: 40px;
  }
  .sizes {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }
  .sizes.timer {
    grid-template-columns: 1fr 1fr;
  }
  .sizes button {
    display: grid;
    align-content: start;
    gap: 3px;
    padding: 10px;
    border-radius: 12px;
    border: 1px solid var(--line);
  }
  .sizes [aria-checked='true'] {
    border: 2px solid var(--ink);
    padding: 9px;
  }
  .sizes small {
    font-size: 0.8rem;
    line-height: 1.3;
  }
  .look {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 3px;
    height: 20px;
    margin-bottom: 4px;
  }
  .look i {
    border-radius: 4px;
    border: 1.5px dashed var(--line);
  }
  .look .on {
    border: 0;
    background: var(--c);
  }
  .look .wide {
    grid-column: span 2;
  }
  .look .gone {
    display: none;
  }
  .zen {
    gap: 12px;
    color: inherit;
    text-decoration: none;
    padding: 10px 14px;
    border: 1px solid var(--line);
    border-radius: 12px;
  }
  .four {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  section {
    display: grid;
    gap: 6px;
  }
</style>
