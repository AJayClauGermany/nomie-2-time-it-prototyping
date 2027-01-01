import { DAY } from '../core/time'
import { load, save } from '../platform/local'
import { trying } from '../platform/space'
import { clock } from './clock.svelte'
import { peers } from './peers.svelte'
import { store } from './store.svelte'

/**
 * Whether there is a copy of all this somewhere else. Browsers can lose what they keep, and nobody else has it. By the
 * clock of the device, since the one in the Lab may be anywhere.
 */
export const EVERY: [number, string][] = [[0, 'Never'], [7, 'After a week'], [30, 'After a month'], [90, 'After 3 months']]
class Copies {
  last = $state<number | undefined>(load('copied', undefined))
  /** Counted from here while there is no copy. */
  #since = load('copied-since', 0)
  #later = $state(load('copied-later', 0))
  start() {
    if (!this.#since) save('copied-since', (this.#since = Date.now()))
  }
  made() {
    save('copied', (this.last = Date.now()))
  }
  later() {
    save('copied-later', (this.#later = Date.now() + 7 * DAY))
  }
  /** Days since the last one, or since there is anything. */
  get days() {
    return Math.floor((Date.now() - (this.last ?? this.#since)) / DAY)
  }
  get due() {
    void clock.minute
    const every = store.settings.remindCopy
    return every > 0 && !trying && !peers.list.length && this.days >= every && Date.now() > this.#later && store.all('note').length + store.all('span').length >= 10
  }
}
export const copies = new Copies()
