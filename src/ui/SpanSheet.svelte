<script lang="ts">
  import { closeness, life as lifeOf } from '../core/span'
  import { hms, human } from '../core/time'
  import Composer from '../now/Composer.svelte'
  import Face from '../now/Face.svelte'
  import { lab } from '../lab/experiments.svelte'
  import { forget } from '../state/actions'
  import { finish, textToAnswers } from '../state/asks.svelte'
  import { clock } from '../state/clock.svelte'
  import { store } from '../state/store.svelte'
  import AimEdit from './AimEdit.svelte'
  import Icon from './Icon.svelte'
  import NoteLine from './NoteLine.svelte'
  import Parts from './Parts.svelte'
  import { inline } from '../core/markdown'
  import Reach from './Reach.svelte'
  import TimeEdit from './TimeEdit.svelte'
  import Give from './Give.svelte'
  import Trace from './Trace.svelte'
  import { ui } from './ui.svelte'

  let { id }: { id: string } = $props()
  const span = $derived(store.get('span', id))
  const tracker = $derived(span && store.tracker(span.tag))
  const notes = $derived(store.ix.bySpan.get(id) ?? [])
  const life = $derived(span && lifeOf(span, notes, Math.max(clock.second, notes.at(-1)?.at ?? 0)))
  const around = $derived(span ? store.ix.notes.filter((n) => n.span !== id && closeness(n, span)) : [])
  const parallel = $derived(span ? store.ix.spans.filter((s) => s.id !== id && s.start < (span.end ?? clock.minute) && (s.end ?? clock.minute) > span.start) : [])
  let del = $state(false)
</script>

{#if span && tracker && life}
  <div class="stack" style:--c="var(--{tracker.colour})">
    {#if span.end === undefined}
      <Face face={lab.pick(span.aim && tracker.aim ? 'left' : 'face')} {life} usual={store.ix.usual(span.tag)} aim={span.aim} up={!tracker.aim || tracker.aim.up} />
      <div class="row"><button type="button" class="button main grow" onclick={() => (ui.close(), finish(span))}><Icon name="stop" size={18} /> Stop</button>
        <a class="button" href="#/zen/{span.tag}"><Icon name="full" size={18} /> Zen</a></div>
      <AimEdit {span} />
      <Reach {span} {tracker} />
    {/if}
    <TimeEdit {span} />
    {#if life.paused > 0}<p class="small dim">Paused for {human(life.paused)}, so {human(life.active)} count.</p>{/if}
    {#if span.end !== undefined && life.active}<Give {span} {tracker} active={life.active} />{/if}

    {#if life.laps.length}
      <table>
        <thead><tr><th>Lap</th><th>Time</th><th></th></tr></thead>
        <tbody>
          {#each [...life.laps, ...(life.current.active > 1000 ? [life.current] : [])] as l, i (l.from)}
            <tr><td class="num">{i + 1}</td><td class="num">{hms(l.active)}</td><td>{#if l.note?.text}<Parts parts={inline(l.note.text)} at={l.note.at} />{:else if !l.note}<span class="dim small">since the last lap</span>{/if}</td></tr>
          {/each}
        </tbody>
      </table>
    {/if}

    {#if tracker.ask}
      <div class="row wrap">
        {#each ['start', 'end'] as const as m (m)}
          {const tags = $derived((tracker.ask?.[m] ?? []).filter((t) => store.byTag.has(t)))}
          {const old = $derived(notes.find((n) => n.mark === m))}
          {#if tags.length && (m === 'start' || span.end !== undefined)}
            <button type="button" class="chip" onclick={() => ui.show({ kind: 'ask', tags, title: m === 'start' ? 'Before' : 'After', span: id, mark: m, note: old?.id })}><Icon name="pen" size={14} /> {m === 'start' ? 'Before' : 'After'}{old && Object.keys(textToAnswers(old.text)).length ? '' : ': not answered'}</button>
          {/if}
        {/each}
      </div>
    {/if}

    {const inside = $derived(notes.filter((n) => n.mark !== 'lap' && n.mark !== 'pause' && n.mark !== 'resume' && (n.text || n.media)))}
    {#if inside.length}<section><h3>In it</h3>{#each inside as n (n.id)}<NoteLine note={n} />{/each}</section>{/if}
    {#if around.length || parallel.length}
      <section>
        <h3>Around this time</h3>
        {#each around as n (n.id)}<NoteLine note={n} />{/each}
        {#each parallel as s (s.id)}<button type="button" class="chip" onclick={() => ui.show({ kind: 'span', id: s.id })}>{store.tracker(s.tag).emoji} {store.tracker(s.tag).label}</button>{/each}
      </section>
    {/if}
    <Composer span={id} placeholder="Add to this" />
    <Trace kind="span" {id} />
    <div class="row spread">
      <button type="button" class="button small quiet" onclick={() => ui.show({ kind: 'tracker', tag: span.tag })}><Icon name="gear" size={16} /> {tracker.label} settings</button>
      <button type="button" class="button small danger" onclick={() => (del ? (ui.close(), forget('span', id)) : (del = true))}><Icon name="trash" size={16} /> {del ? 'Really delete' : 'Delete'}</button>
    </div>
  </div>
{/if}

<style>
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th,
  td {
    text-align: left;
    padding: 6px 8px 6px 0;
    border-bottom: 1px solid var(--line);
    vertical-align: baseline;
    font-weight: 400;
  }
  th {
    color: var(--dim);
    font-size: 0.86rem;
  }
  tr :nth-child(2) {
    white-space: nowrap;
    width: 1%;
    padding-right: 18px;
  }
  section {
    display: grid;
    gap: 2px;
    justify-items: start;
  }
</style>
