<script lang="ts">
  import { loosely } from '../core/about'
  import { onDestroy, untrack } from 'svelte'
  import { suggest, type Suggestion } from '../core/suggest'
  import { flat, insideOf, prose, token, tokens, toTag } from '../core/text'
  import { clock as clockText, human, minuteOf, offsetAt } from '../core/time'
  import Amount from '../inputs/Amount.svelte'
  import type { Answer } from '../inputs/shared'
  import { lab } from '../lab/experiments.svelte'
  import { dropBlob } from '../platform/db'
  import { load, save } from '../platform/local'
  import { canRecord, keepPicture, record, rescue, type Kept, type Recording } from '../platform/media'
  import { why } from '../platform/permissions.svelte'
  import { here } from '../platform/place'
  import { canListen, listen } from '../platform/speech'
  import { FACES, guess } from '../core/nouns'
  import { labelOf } from '../core/tree'
  import { write } from '../state/actions'
  import { isWritten } from '../core/entries'
  import { models } from '../platform/models.svelte'
  import { sorter } from '../state/said.svelte'
  import { answerOf, withUnit } from '../state/asks.svelte'
  import { contexts, contextOf, heard, lengths, meetAll, readingOf, signOf, understood } from '../state/contexts'
  import { goingToken, type Going } from '../core/going'
  import { isWhere, mapContexts, timeIn } from '../core/contexts'
  import { kindsOf } from '../state/log'
  import { reading, writing } from '../state/reading'
  import { editNoun, faceOf, nouns } from '../state/nouns'
  import { setUp } from '../state/trackers'
  import { inMenu } from '../state/plugins.svelte'
  import { partOf, promptFor } from '../core/prompts'
  import { clock } from '../state/clock.svelte'
  import { store } from '../state/store.svelte'
  import { say } from '../state/toast.svelte'
  import Icon from '../ui/Icon.svelte'
  import Where from '../ui/Where.svelte'
  import type { Place } from '../core/types'
  import { ui } from '../ui/ui.svelte'

  /** One place for anything: words, #values, a voice, a picture. `span` ties it to a stopwatch. */
  let { span, placeholder = 'What’s going on?', onsaved }: { span?: string; placeholder?: string; onsaved?: () => void } = $props()

  let text = $state('')
  let el = $state<HTMLTextAreaElement>()
  let caret = $state(0)
  let media = $state<Kept[]>([])
  let at = $state('')
  let showTime = $state(false)
  /** Chosen by hand, for what happened somewhere else. */
  let spot = $state<Place | undefined>()
  /** undefined: not chosen, so time decides. null: chosen to stand alone. */
  let chosen = $state<string | null | undefined>()
  let pick = $state(0)
  let rec = $state.raw<Recording | null>(null)
  let level = $state(0)
  let seconds = $state(0)
  let unlisten: (() => void) | undefined
  let refused = $state<string[]>([])

  $effect(() => {
    if (!ui.draft || span) return
    text = ui.draft
    ui.draft = ''
    el?.focus()
  })

  // Phones close apps in the background without asking. What was being written is still there afterwards.
  if (!untrack(() => span)) {
    const old = load<{ text: string; media: Kept[] } | null>('draft', null)
    if (old) {
      text = old.text
      media = old.media
    }
    $effect(() => save('draft', text || media.length ? { text, media } : undefined))
    void rescue().then((k) => {
      if (!k) return
      media.push(k)
      say('Your recording was cut off. This much is left')
    })
  }
  onDestroy(() => {
    unlisten?.()
    rec?.leave()
  })

  const attach = $derived(lab.pick('attach') === 'ask' && !span && store.running.length > 0)
  const target = $derived(span ?? (attach ? (chosen === undefined ? store.running[0]?.id : (chosen ?? undefined)) : undefined))

  const NO_VALUE = new Set(['timer', 'tick', 'text', 'form'])
  // What is being typed right now: `#mo`, `@sa`, `+ho`.
  const typing = $derived(/(?:^|[\s(])([#@+])([\p{L}\p{N}_.]*)$/u.exec(text.slice(0, caret)))
  // The caret is in or right behind a value: show the control for it.
  const under = $derived.by(() => {
    // Of `#coffee(#water(300))`, it is the water that is being filled in.
    const t = flat(tokens(text)).findLast((t) => t.type === 'tracker' && caret > t.from && caret <= t.to && !NO_VALUE.has(store.ix.def(t.name)?.type ?? 'tick'))
    const tr = t && store.ix.def(t.name)
    // Under one tag there is one answer. For another, the tag can be written again.
    return t && tr ? { token: t, tracker: tr.many ? { ...tr, many: false } : tr } : undefined
  })
  /** The caret is in or right behind a context: for how long? */
  let named = $state<string[]>([])
  const lasting = $derived.by(() => {
    const t = flat(tokens(text)).findLast((t) => t.type === 'context' && caret > t.from && caret <= t.to && !t.parts?.some((p) => p.type !== 'person' || caret <= p.to))
    return t && (t.raw || named.includes(t.name) || contexts().some((c) => c.name === t.name)) ? t : undefined
  })
  /** Where to, or with whom? Behind it, as in a sentence. */
  function askWho() {
    if (!lasting) return
    ours = true
    const { to } = lasting
    text = `${text.slice(0, to)} @${text.slice(to)}`
    place(to + 2)
  }
  function setLength(raw: string) {
    if (!lasting) return
    ours = true
    const next = mapContexts(text.slice(lasting.from, lasting.to), () => raw)
    const { from, to } = lasting
    text = text.slice(0, from) + next + text.slice(to)
    caret = from + next.length
  }
  /** What the bracket at the caret is taken for, also for what has no control here. */
  const says = $derived.by(() => {
    const t = writing(text, caret)
    if (t?.type === 'context') return readingOf(t)
    const r = t && reading(t, store.tracker(t.name))
    return r && { ...r, text: `${store.tracker(t.name).label}: ${t.raw} ${r.text}` }
  })
  /** Of someone or somewhere new, going by the sentence it is in. */
  const whatNow = (name: string) => guess(name, [`${text.slice(0, caret - (typing?.[2].length ?? 0))}${name}`])
  const options = $derived.by(() => {
    if (!typing) return []
    const [, sign, word] = typing
    const w = word.toLowerCase()
    // Written out in full: the control for it is more useful than its name.
    if (under && under.token.name === w) return []
    // "I had #chips." ends a sentence. "#chips." may also go on, so the kinds are offered, but nothing new.
    const clean = word.split('.').map(toTag).filter(Boolean).join('.')
    const fresh = clean && !word.endsWith('.')
    if (sign === '#') {
      const all = [...store.trackers, ...(w.includes('.') ? kindsOf(w.slice(0, w.lastIndexOf('.'))).filter((k) => !store.byTag.has(k)).map((k) => store.tracker(k)) : [])]
      const list = all.filter((t) => !w || t.tag.includes(w) || t.label.toLowerCase().includes(w)).sort((a, b) => store.ix.of(b.tag).length - store.ix.of(a.tag).length)
      const out = list.slice(0, 6).map((t) => ({ key: t.tag, name: `${t.emoji} ${t.tag.includes('.') ? `${store.tracker(t.tag.split('.')[0]).label} › ` : ''}${t.label}`, put: t.tag, make: false }))
      if (fresh && !store.byTag.has(clean)) out.push({ key: `+${clean}`, name: `New: ${clean}`, put: clean, make: true })
      return out
    }
    if (sign === '@') {
      const list = nouns().filter((x) => x.noun.name.includes(w) || x.noun.label.toLowerCase().includes(w)).sort((a, b) => b.times - a.times)
      const out = list.slice(0, 6).map((x) => ({ key: x.noun.name, name: `${faceOf(x.noun)} ${x.noun.label}`, put: x.noun.name, make: false }))
      if (fresh && !list.some((x) => x.noun.name === clean)) out.push({ key: `+${clean}`, name: `New: ${FACES[whatNow(clean)]} ${clean}`, put: clean, make: true })
      return out
    }
    if (lasting?.name === w) return []
    const list = contexts().filter((c) => c.name.includes(w) || contextOf(c.name).label.toLowerCase().includes(w))
    const out = list.slice(0, 7).map(({ name }) => ({ key: name, name: `${signOf(contextOf(name))} ${name.includes('.') ? `${contextOf(name.split('.')[0]).label} › ` : ''}${contextOf(name).label}`, put: name, make: false }))
    if (fresh && !list.some((c) => c.name === clean)) out.push({ key: `+${clean}`, name: `New: ${clean}`, put: clean, make: true })
    return out
  })
  let focused = $state(false)
  const menu = $derived(inMenu())
  /** One of their own questions, if they have any for now. */
  const asked = $derived(!span && store.settings.prompts.some((p) => !p.at || p.at === partOf(minuteOf(clock.minute))) ? promptFor(store.settings.prompts, store.today, minuteOf(clock.minute)) : undefined)
  /** Save first, sort later. In the diary of a stopwatch, everything belongs to that one already. */
  const later = $derived(lab.pick('said') === 'after' && !target)
  const found = $derived(!later && text.length > 3 ? suggest(text, store.trackers).filter((s) => !refused.includes(s.tag)) : [])

  const goes = $derived(!later && text.length > 3 ? heard(prose(text), clock.now()) : [])
  function goOn(g: Going) {
    meetAll(g.nouns)
    text = `${text.trimEnd()} ${goingToken(g, store.today)}`
  }

  function put(o: (typeof options)[number]) {
    if (!typing) return
    const from = caret - typing[2].length
    if (o.make && typing[1] === '@') editNoun(o.put, { what: whatNow(o.put) })
    else if (typing[1] === '+') named.push(o.put)
    else if (o.make && store.ix.def(o.put)) setUp(o.put)
    else if (o.make) store.put('tracker', o.put, { tag: o.put, label: labelOf(o.put), emoji: '•', colour: 'blue', type: 'tick' })
    const rest = text.slice(caret)
    text = text.slice(0, from) + o.put + (rest.startsWith(' ') ? '' : ' ') + rest
    place(from + o.put.length)
  }
  function place(n: number) {
    caret = n
    queueMicrotask(() => {
      el?.focus()
      el?.setSelectionRange(n, n)
    })
  }
  /** Browsers jump to the end when text is set by code. Until the person moves the caret again, ours counts. */
  let ours = false
  const moved = (e: { currentTarget: HTMLTextAreaElement }) => {
    if (!ours) caret = e.currentTarget.selectionStart
  }
  function setValue(v: Answer) {
    if (!under || Array.isArray(v)) return
    ours = true
    const { token: t } = under
    const next = token(t.name, withUnit(under.tracker, v) as string | number | null, insideOf(text, t))
    text = text.slice(0, t.from) + next + text.slice(t.to)
    caret = t.from + next.length
  }
  function accept(s: Suggestion) {
    const t = store.tracker(s.tag)
    // A length belongs to a stopwatch, so it becomes a stretch of time that ended just now.
    const add = s.ms && typeof s.give !== 'number' ? token(s.tag, `${s.give ? '~' : ''}${human(s.ms).replace(' h', 'h').replace(' min', 'm')}`) : s.token
    text = `${text.trimEnd()} ${add}`
    if (t.type === 'text') refused.push(s.tag)
  }

  async function send() {
    if (!text.trim() && !media.length) return
    const when = at ? new Date(at).getTime() : undefined
    const body = { text, media: $state.snapshot(media) }
    const place = spot ? $state.snapshot(spot) : store.settings.places ? await here() : null
    for (const m of body.media) store.put('media', m.id, { type: m.type, bytes: m.bytes, ...(m.thumb ? { thumb: m.thumb } : {}), ...(m.seconds ? { seconds: m.seconds } : {}), from: store.me.id, on: [store.me.id] })
    const spoken = !body.text.trim() && models.has('speech') && body.media.some((m) => m.type.startsWith('audio/'))
    if (later && (spoken || body.text.trim()) && !isWritten(body.text)) sorter.take(body.text, { ...(when ? { at: when } : {}), ...(body.media.length ? { media: body.media.map((m) => m.id) } : {}), ...(place ? { place } : {}) })
    else write(body.text, { ...(when ? { at: when } : {}), ...(target ? { span: target } : {}), ...(body.media.length ? { media: body.media.map((m) => m.id) } : {}), ...(place ? { place } : {}) })
    text = ''
    media = []
    at = ''
    spot = undefined
    showTime = false
    chosen = undefined
    refused = []
    lab.finish('write a note')
    onsaved?.()
  }

  function remove(m: Kept) {
    media = media.filter((x) => x !== m)
    // The same picture may already be part of another note.
    if (!store.get('media', m.id)) void dropBlob(m.id)
  }
  async function voice() {
    if (rec) {
      const r = rec
      rec = null
      unlisten?.()
      const kept = await r.stop()
      if (kept) media.push(kept)
      // Nothing left to do: it can be heard and sorted without anyone.
      if (kept && later && !text.trim() && models.has('speech')) return void send()
      el?.focus()
      return
    }
    try {
      const r = await record()
      rec = r
      const before = text
      if (store.settings.listen && canListen()) unlisten = await listen((words) => (text = `${before} ${words}`.trim()))
      const tick = () => {
        if (rec !== r) return
        level = r.level()
        seconds = Math.floor((performance.now() - r.started) / 1000)
        requestAnimationFrame(tick)
      }
      tick()
    } catch (e) {
      say(why(e, 'microphone'))
    }
  }
  async function pictures(files: FileList | null | undefined) {
    for (const f of files ?? []) {
      if (!f.type.startsWith('image/')) continue
      try {
        media.push(await keepPicture(f))
      } catch {
        say(`${f.name} could not be read`)
      }
    }
  }
  const localNow = () => new Date(clock.now() + offsetAt(clock.now()) * 60_000).toISOString().slice(0, 16)

  function keys(e: KeyboardEvent) {
    ours = false
    if (options.length && ['ArrowDown', 'ArrowUp', 'Enter', 'Tab'].includes(e.key) && !(e.key === 'Enter' && (!typing?.[2] || typing[2].endsWith('.')))) {
      e.preventDefault()
      if (e.key === 'ArrowDown') pick = (pick + 1) % options.length
      else if (e.key === 'ArrowUp') pick = (pick - 1 + options.length) % options.length
      else put(options[Math.min(pick, options.length - 1)])
    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      void send()
    }
  }
</script>

<div class="composer">
  {#if says && !under && !options.length}<p class={['small', 'under', { warn: !says.ok }]} role="status">{says.text}</p>{/if}
  {#if options.length}
    <div class="scroll opts" role="listbox" aria-label="Suggestions">
      {#each options as o, i (o.key)}<button type="button" class={['chip', { on: i === Math.min(pick, options.length - 1) && !!typing?.[2] }]} role="option" aria-selected={i === pick} onpointerdown={(e) => e.preventDefault()} onclick={() => put(o)}>{o.name}</button>{/each}
    </div>
  {:else if lasting}
    <div class="scroll opts" role="group" aria-label="How long">
      {#each lengths(lasting.name) as l (l.raw)}<button type="button" class="chip" aria-pressed={(timeIn(lasting) ?? '') === l.raw} onpointerdown={(e) => e.preventDefault()} onclick={() => setLength(l.raw)}>{l.name}</button>{/each}
      <button type="button" class="chip" onpointerdown={(e) => e.preventDefault()} onclick={askWho}>{isWhere(lasting.name) ? '📍 Where?' : '👤 With whom?'}</button>
      <label class="until small">Until <input type="date" min={store.today} onchange={(e) => e.currentTarget.value && setLength('until ' + e.currentTarget.value)} /></label>
    </div>
  {:else if under}
    <div class="under">{#if says}<p class={['small', { warn: !says.ok }]} role="status">{says.text}</p>{/if}{#key under.tracker.tag}<Amount tracker={under.tracker} value={answerOf(under.token)} usual={store.ix.usual(under.tracker.tag)} set={setValue} />{/key}</div>
  {:else if (asked || (!span && menu.length)) && focused && !text}
    <div class="scroll opts">{#if asked}<button type="button" class="chip" onpointerdown={(e) => e.preventDefault()} onclick={() => ((text = `**${asked.text}** `), place(text.length))}><Icon name="pen" size={14} /> {asked.text}</button>{/if}{#if !span}{#each menu as m (m.id)}<button type="button" class="chip" onpointerdown={(e) => e.preventDefault()} onclick={() => ui.show({ kind: 'plugin', id: m.id })}>{m.name}</button>{/each}{/if}</div>
  {:else if found.length || goes.length}
    <div class="scroll opts" aria-label="Found in your words">
      {#each goes as g (g.name)}<button type="button" class="chip found" onpointerdown={(e) => e.preventDefault()} onclick={() => goOn(g)}><Icon name="plus" size={14} /> {understood(goingToken(g, store.today), g.nouns).what}</button>{/each}
      {#each found as s (s.tag)}
        {const t = $derived(store.tracker(s.tag))}
        <button type="button" class="chip found" onpointerdown={(e) => e.preventDefault()} onclick={() => accept(s)}><Icon name="plus" size={14} /> {t.emoji} {t.label} {s.ms ? loosely(human, s.ms, s.give) : t.type === 'yesno' ? (s.value ? 'yes' : 'no') : t.type === 'text' ? '' : s.give ? tokens(s.token)[0].raw : (s.value ?? '')}</button>
      {/each}
    </div>
  {/if}
  {#if attach && (text || media.length || rec)}
    <div class="scroll opts" role="radiogroup" aria-label="Belongs to">
      {#each store.running as s (s.id)}<button type="button" class="chip" role="radio" aria-checked={target === s.id} onclick={() => (chosen = s.id)}>{store.tracker(s.tag).emoji} {store.tracker(s.tag).label}</button>{/each}
      <button type="button" class="chip" role="radio" aria-checked={!target} onclick={() => (chosen = null)}>On its own</button>
    </div>
  {/if}
  {#if media.length}
    <div class="scroll opts">
      {#each media as m (m.id)}
        <button type="button" class="att" onclick={() => remove(m)} aria-label="Remove attachment">{#if m.thumb}<img src={m.thumb} alt="" />{:else}🎙️ {m.seconds} s{/if}<Icon name="x" size={14} /></button>
      {/each}
    </div>
  {/if}
  {#if showTime}
    <input type="datetime-local" aria-label="When" bind:value={at} max={localNow()} />
    <Where value={spot} set={(p) => (spot = p)} />
  {/if}
  <div class="row line">
    <label class="ic"><span class="sr">Add a picture</span><Icon name="camera" /><input class="sr" type="file" accept="image/*" multiple onchange={(e) => (void pictures(e.currentTarget.files), (e.currentTarget.value = ''))} /></label>
    {#if canRecord()}
      <button type="button" class={['ic', { rec: !!rec }]} style:--level={level} aria-label={rec ? 'Stop recording' : 'Record'} aria-pressed={!!rec} onclick={voice}><Icon name={rec ? 'stop' : 'mic'} /></button>
    {/if}
    <textarea
      rows="1" bind:this={el} bind:value={text} {placeholder} aria-label="Note" enterkeyhint="enter" autocapitalize="sentences"
      onfocus={() => ((focused = true), !text && lab.begin('write a note'))} onblur={() => (focused = false)} onselectionchange={moved} oninput={(e) => ((ours = false), moved(e), (pick = 0))} onkeyup={moved} onpointerdown={() => (ours = false)} onclick={moved}
      onkeydown={keys} onpaste={(e) => e.clipboardData?.files.length && (e.preventDefault(), void pictures(e.clipboardData.files))}
    ></textarea>
    {#if rec}<span class="num small">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
    {:else if text.trim() || media.length}
      <button type="button" class={['ic', { set: at || spot }]} aria-label="When and where{at ? `, now ${clockText(minuteOf(new Date(at).getTime()))}` : ''}" aria-expanded={showTime} onclick={() => ((showTime = !showTime), (at = showTime ? localNow() : ''), showTime || (spot = undefined))}><Icon name="clock" /></button>
      <button type="button" class="ic go" aria-label="Save" onclick={send}><Icon name="send" /></button>
    {/if}
  </div>
</div>

<style>
  .composer {
    display: grid;
    /* The field grows with its text. A long word, such as an address, must not make the page wider. */
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    min-width: 0;
  }
  .line {
    gap: 2px;
    align-items: flex-end;
    border: 1px solid var(--line);
    border-radius: 24px;
    background: var(--card);
    padding: 1px 3px;
  }
  .line:focus-within {
    border-color: var(--accent);
  }
  textarea {
    min-width: 0;
    border: 0;
    background: none;
    outline: 0;
    max-height: 34dvh;
    padding: 9px 6px;
  }
  .ic {
    flex: none;
    width: 42px;
    height: 44px;
    display: grid;
    place-items: center;
    color: var(--dim);
    cursor: pointer;
    border-radius: 21px;
    position: relative;
  }
  .ic:focus-within {
    outline: 2px solid var(--accent);
  }
  .go {
    height: 40px;
    width: 40px;
    margin: 2px 0;
    background: var(--accent);
    color: var(--on-accent);
  }
  .set {
    color: var(--accent);
  }
  .rec {
    color: #fff;
    background: #d3302f;
    box-shadow: 0 0 0 calc(var(--level) * 16px) rgb(211 48 47 / 0.3);
    z-index: 1;
  }
  .opts {
    margin: 0 -2px;
    padding: 2px;
  }
  .found {
    background: color-mix(in oklab, var(--accent) 14%, var(--card));
  }
  .until {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 6px;
  }
  .until input {
    min-height: 36px;
    padding: 4px 8px;
    width: auto;
  }
  .warn {
    color: var(--warn);
  }
  .under {
    padding: 12px;
    border-radius: 12px;
    border: 1px solid var(--line);
    background: var(--card);
  }
  .att {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 4px 10px 4px 4px;
    border-radius: 10px;
    background: var(--sunk);
  }
  .att img {
    height: 44px;
    border-radius: 7px;
  }
  span.small {
    align-self: center;
    padding: 0 12px;
  }
</style>
