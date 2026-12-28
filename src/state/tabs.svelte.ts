import { due, shownTab, type Picked } from '../core/tabs'
import { isOf, isOn } from '../core/contexts'
import { minuteOf } from '../core/time'
import { lineOf } from '../core/tree'
import type { Board } from '../core/types'
import { load, save } from '../platform/local'
import { clock } from './clock.svelte'
import { store } from './store.svelte'

const EMPTY: Board = { id: 'main', name: 'Now', order: 0, tiles: [] }

/** Which tab of Now is open. Each device has its own, since a laptop on a desk and a phone in bed want different ones. */
class Tabs {
  #picked = $state.raw<Picked | null>(load('tab', null))
  readonly #when = $derived([minuteOf(clock.minute), new Date(clock.minute).getDay()] as const)
  /** What goes on, with the cards behind it, and since when that was known. */
  readonly #going = $derived(store.ix.episodes.filter((e) => isOn(e, store.ix.now)).map((e) => ({ since: Math.max(e.from, e.notes[0].at), cards: lineOf(e.name).flatMap((n) => store.get('context', n) ?? []) })))
  readonly #during = $derived.by(() => {
    const list = this.#going.flatMap(({ since, cards }) => {
      const id = cards.find((c) => c.opens && store.boards.some((b) => b.id === c.opens))?.opens
      return id ? [{ id, since }] : []
    })
    return list.sort((a, b) => b.since - a.since)[0]
  })
  /** Tabs put away for as long as something goes on. One opened by hand since then is not. */
  readonly #away = $derived(new Set(this.#going.flatMap(({ since, cards }) => cards.flatMap((c) => c.hidesTabs ?? []).filter((id) => id !== this.#during?.id && !(this.#picked?.id === id && this.#picked.at >= since)))))
  /** The tab for a holiday that was open when it ended has had its time. */
  readonly #hand = $derived.by(() => {
    const picked = this.#picked
    if (!picked || this.#during?.id === picked.id) return picked
    const names = store.contexts.filter((c) => c.opens === picked.id).map((c) => c.name)
    return store.ix.episodes.some((e) => names.some((n) => isOf(e, n)) && e.to !== undefined && e.to > picked.at && e.to <= store.ix.now) ? null : picked
  })
  readonly list: Board[] = $derived.by(() => {
    const list = store.boards.filter((b) => !this.#away.has(b.id))
    return list.length ? list : store.boards
  })
  readonly away: Board[] = $derived(store.boards.filter((b) => !this.list.includes(b)))
  /** Trackers that are put away. */
  readonly hidden: Set<string> = $derived(new Set(this.#going.flatMap(({ cards }) => cards.flatMap((c) => c.hides ?? []))))
  /** The one whose time it is. */
  readonly due = $derived(due(this.list, ...this.#when))
  readonly current: Board = $derived(shownTab(this.list, this.#hand, ...this.#when, clock.minute, this.#during) ?? EMPTY)
  pick(id: string) {
    this.#picked = { id, at: clock.now() }
    save('tab', this.#picked)
  }
}
export const tabs = new Tabs()
