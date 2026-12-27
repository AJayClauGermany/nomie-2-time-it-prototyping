import { entriesOf, isWritten } from '../core/entries'
import { untracked } from '../core/library'
import { newId } from '../core/id'
import { sort, type Hint } from '../core/sort'
import { tokens } from '../core/text'
import { medianMinute, minuteOf, offsetAt } from '../core/time'
import type { Kind, Place, Said, Tracker } from '../core/types'
import { load, save } from '../platform/local'
import { models } from '../platform/models.svelte'
import { soundOf } from '../platform/sound'
import { ui } from '../ui/ui.svelte'
import { rowOf as split, write } from './actions'
import { clock } from './clock.svelte'
import { nouns } from './nouns'
import { store } from './store.svelte'
import { tabs } from './tabs.svelte'
import { say } from './toast.svelte'

/** From what was said to notes, afterwards and by itself. What was said is kept before anything else happens. */
type Row = { kind: Kind; id: string }

class Sorter {
  /** What is being listened to or sorted right now, and how far it is. */
  busy = $state<{ id: string; doing: 'hear' | 'sort'; share: number } | undefined>()
  #queue: Promise<unknown> = Promise.resolve()

  /** What nobody has looked over yet, the latest first. */
  open: Said[] = $derived(store.all('said').filter((s) => !s.seen || !s.made).sort((a, b) => b.at - a.at))
  /** What became of it and is still there. */
  made(s: Said): Row[] {
    return (s.made ?? []).map(split).filter((r) => store.get(r.kind, r.id))
  }
  guesses = (s: Said) => (s.guesses ?? []).filter((g) => { const r = split(g.row); return !!store.get(r.kind, r.id) })

  /** Takes it as it is and lets the person go on. */
  take(text: string, more: { at?: number; media?: string[]; place?: Place } = {}) {
    const { at = clock.now(), ...rest } = more
    const id = newId(at)
    const undo = store.step(() => store.put('said', id, { at, off: offsetAt(at), text: text.trim(), from: store.me.id, ...rest }))
    if (text.trim() && !models.has('meanings') && !models.has('things')) this.#make(id, [])
    else {
      say('Saved. It is sorted in a moment', undo)
      this.work(id)
    }
  }
  /** Whatever was still waiting when the app was closed. */
  resume() {
    for (const s of store.all('said')) if (!s.made && s.from === store.me.id) this.work(s.id)
  }

  work(id: string) {
    this.#queue = this.#queue.then(() => this.#work(id)).finally(() => (this.busy = undefined))
    return this.#queue
  }
  async #work(id: string) {
    let s = store.get('said', id)
    if (!s || s.made) return
    if (!s.text) {
      const sound = s.media?.find((m) => store.get('media', m)?.type.startsWith('audio/'))
      try {
        if (!sound || !models.has('speech')) throw new Error('nothing to listen with')
        this.busy = { id, doing: 'hear', share: 0 }
        const samples = await soundOf(sound)
        const text = samples ? await models.hear(samples, (share) => this.busy && (this.busy.share = share)) : ''
        if (!store.get('said', id)) return
        if (!text) throw new Error('no words in it')
        store.put('said', id, { text })
      } catch (e) {
        // The recording is what counts, and it is still there.
        if (store.get('said', id)) this.#plain(id)
        return say(`Kept the recording as it is: ${e instanceof Error ? e.message : e}`)
      }
      s = store.get('said', id)!
    }
    this.busy = { id, doing: 'sort', share: 0 }
    let hints: Hint[] = []
    try {
      const refused = new Set(load<string[]>('not', []))
      hints = isWritten(s.text) ? [] : (await models.find(s.text, store.trackers)).filter((h) => !refused.has(`${h.tag}:${s!.text.slice(h.from, h.to).toLowerCase()}`))
    } catch (e) {
      // Then it is sorted by words alone, and the page about it says why.
      models.failed = e instanceof Error ? e.message : String(e)
    }
    if (store.get('said', id) && !store.get('said', id)!.made) this.#make(id, hints)
  }

  /** When the person usually gets up, for "slept seven hours". */
  #wakes(): number | undefined {
    const ends = store.ix.finished('sleep').slice(-14).map((s) => minuteOf(s.end!, s.endOff ?? s.off)).filter((m) => m > 180 && m < 780)
    return ends.length > 2 ? medianMinute(ends) : undefined
  }

  #make(id: string, hints: Hint[], again = false) {
    const s = store.get('said', id)!
    // Things that are not tracked yet are looked for too. Otherwise the time of a coffee would go to the sleep before it.
    const sorted = sort(s.text, [...store.trackers, ...untracked(store.trackers)], { now: s.at, hints, wakes: this.#wakes() })
    const refused = new Set(load<string[]>('unwanted', []))
    const offers = [...new Set(sorted.facts.map((f) => f.tag))].filter((t) => !store.byTag.has(t) && !refused.has(t))
    if (isWritten(s.text) || (!sorted.facts.some((f) => store.byTag.has(f.tag)) && !sorted.tasks.length && !offers.length)) {
      // Nothing in it to take apart. It is a note, like any other.
      const undo = this.#plain(id)
      return say(again ? 'Found nothing to track in it' : 'Saved', undo)
    }
    const list = entriesOf(s.text, sorted, { now: s.at, hints, tracker: (t) => store.byTag.get(t), names: nouns().map(({ noun }) => ({ name: noun.name, label: noun.label })) })
    const made: string[] = []
    const guesses: NonNullable<Said['guesses']> = []
    const undo = store.step(() => {
      for (const e of list) {
        const where = { at: e.at, off: offsetAt(e.at) }
        const spans = e.spans.map((x) => {
          // Its stopwatch may have run. Then the words belong to that one, and it is not counted twice.
          const ran = store.ix.of(x.tag).find((o) => o.span && Math.min(o.span.end ?? s.at, x.end) - Math.max(o.span.start, x.start) > (x.end - x.start) / 2)?.span
          if (ran) return ran.id
          const span = newId(x.start)
          store.put('span', span, { tag: x.tag, start: x.start, off: offsetAt(x.start), end: x.end, endOff: offsetAt(x.end), said: id })
          made.push(`span:${span}`)
          return span
        })
        const note = newId(e.at)
        store.put('note', note, { ...where, text: e.text, said: id, ...(spans.length === 1 ? { span: spans[0] } : {}), ...(e.end && spans.length === 1 ? { mark: 'end' as const } : {}), ...(s.place && Math.abs(e.at - s.at) < 60_000 ? { place: s.place } : {}) })
        made.push(`note:${note}`)
        for (const g of e.guesses) {
          const i = e.spans.findIndex((x) => x.tag === g.tag)
          guesses.push({ row: i >= 0 ? `span:${spans[i]}` : `note:${note}`, ...g })
        }
      }
      store.put('said', id, { made, guesses: guesses.length ? guesses : undefined, offers: offers.length ? offers : undefined, seen: undefined })
    })
    const n = list.length
    say(`Sorted into ${n} ${n === 1 ? 'entry' : 'entries'}`, () => { undo(); this.leave(id, true) }, { name: 'Look over', run: () => ui.show({ kind: 'said', id }) })
  }

  #clear(id: string) {
    for (const { kind, id: x } of this.made(store.get('said', id)!)) store.remove(kind, x)
  }
  /** One note with the words as they were. */
  #plain(id: string): () => void {
    const s = store.get('said', id)!
    return store.step(() => {
      this.#clear(id)
      write(s.text, { at: s.at, quiet: true, ...(s.media ? { media: s.media } : {}), ...(s.place ? { place: s.place } : {}) })
      store.remove('said', id)
    })
  }
  leave(id: string, quiet = false) {
    if (!store.get('said', id)) return
    const undo = this.#plain(id)
    if (!quiet) say('Kept as you said it', undo)
  }
  /** After its words were corrected, or it learned what they mean. */
  again(id: string, text?: string) {
    if (!store.get('said', id)) return
    store.step(() => {
      this.#clear(id)
      store.put('said', id, { made: undefined, guesses: undefined, offers: undefined, seen: undefined, ...(text !== undefined ? { text } : {}) })
    })
    return this.work(id)
  }
  /** Looked over. What was offered and not taken is not offered again. */
  done(id: string) {
    const offers = store.get('said', id)?.offers
    if (offers) save('unwanted', [...new Set([...load<string[]>('unwanted', []), ...offers])])
    store.put('said', id, { seen: true, offers: undefined })
  }
  /** Starts tracking something that was only talked about, from this one on. */
  track(id: string, t: Tracker) {
    const { id: _, ...fields } = t
    store.step(() => {
      store.put('tracker', t.tag, fields)
      const b = tabs.current
      if (!b.tiles.some((x) => x.tag === t.tag)) store.put('board', b.id, { tiles: [...b.tiles, { tag: t.tag, size: t.type === 'timer' ? 2 : 1 }] })
    })
    return this.again(id)
  }

  /** From now on these words mean this, and no model has to be asked. */
  teach(tag: string, words: string) {
    const t = store.byTag.get(tag)
    const w = words.trim().toLowerCase()
    if (t && w && !t.words?.includes(w)) store.put('tracker', tag, { words: [...(t.words ?? []), w] })
  }
  settle(id: string, g: NonNullable<Said['guesses']>[number], right: boolean) {
    const s = store.get('said', id)
    if (!s) return
    const { kind, id: row } = split(g.row)
    const undo = store.step(() => {
      if (right) this.teach(g.tag, g.words)
      else if (kind === 'span') {
        // The words stay, only the stretch of time was wrong.
        for (const n of store.ix.bySpan.get(row) ?? []) store.put('note', n.id, { span: undefined, mark: undefined })
        store.remove('span', row)
      } else {
        const n = store.get('note', row)
        const t = n && tokens(n.text).find((x) => x.type === 'tracker' && x.name === g.tag)
        if (n && t) store.put('note', row, { text: (n.text.slice(0, t.from) + n.text.slice(t.to)).replace(/ {2,}/g, ' ').trim() })
      }
      store.put('said', id, { guesses: (s.guesses ?? []).filter((x) => x.row !== g.row || x.tag !== g.tag) })
    })
    if (!right) save('not', [...new Set([...load<string[]>('not', []), `${g.tag}:${g.words.toLowerCase()}`])].slice(-300))
    say(right ? `“${g.words}” means ${store.tracker(g.tag).label} from now on` : 'Taken out', undo)
  }
}
export const sorter = new Sorter()
