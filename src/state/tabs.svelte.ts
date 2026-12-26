import { due, shownTab, type Picked } from '../core/tabs'
import { minuteOf } from '../core/time'
import type { Board } from '../core/types'
import { load, save } from '../platform/local'
import { clock } from './clock.svelte'
import { store } from './store.svelte'

const EMPTY: Board = { id: 'main', name: 'Now', order: 0, tiles: [] }

/** Which tab of Now is open. Each device has its own, since a laptop on a desk and a phone in bed want different ones. */
class Tabs {
  #picked = $state.raw<Picked | null>(load('tab', null))
  readonly #when = $derived([minuteOf(clock.minute), new Date(clock.minute).getDay()] as const)
  /** The one whose time it is. */
  readonly due = $derived(due(store.boards, ...this.#when))
  readonly current: Board = $derived(shownTab(store.boards, this.#picked, ...this.#when, clock.minute) ?? EMPTY)
  pick(id: string) {
    this.#picked = { id, at: clock.now() }
    save('tab', this.#picked)
  }
}
export const tabs = new Tabs()
