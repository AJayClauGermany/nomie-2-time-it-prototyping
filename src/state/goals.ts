import { periodAt, periods, type Period } from '../core/goals'
import type { Goal } from '../core/types'
import { store } from './store.svelte'

/** Those that were set, if someone wants goals at all. */
export const goals = (): Goal[] => (store.settings.goals ? store.all('goal').sort((a, b) => a.order - b.order) : [])
export const last = (g: Goal, n: number): Period[] => periods(store.ix, g, n, store.settings.weekStart)
export const now = (g: Goal): Period => periodAt(store.ix, g, store.today, store.settings.weekStart)
