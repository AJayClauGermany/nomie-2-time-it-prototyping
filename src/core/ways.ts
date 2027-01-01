import { stubOf } from './compare'
import { latest, type Row } from './rows'
import type { Kind } from './types'

/**
 * Which way things go between this device and the others, as Syncthing has it for folders. Each device decides for
 * itself, and the others need not know: what does not come is received, and only its stub is kept.
 */
export type Way = 'both' | 'send' | 'receive'

/** What people log, and what only makes sense with all of it there. How they track always comes, since it is little and says what a tag means. */
const ENTRIES = new Set<Kind>(['note', 'span', 'said', 'media', 'goal', 'dashboard', 'nudge', 'template'])

/** Whether a row from elsewhere is kept on a device that only sends. `has`: what is here already. */
export function comes(row: Row, has: (id: string) => boolean): boolean {
  // What became of things that are here counts here as well: changed, paused, deleted.
  return !ENTRIES.has(row.kind) || !!row.del || has(row.id) || (typeof row.f.span === 'string' && has(`span:${row.f.span}`))
}
/** The stub to keep of it, unless there is a newer one. */
export function stubFor(row: Row, old: Row | undefined): Row | undefined {
  const stub = stubOf(row)
  return !old?.stub || (latest(stub) >= latest(old) && String(stub.stub) !== String(old.stub)) ? stub : undefined
}
/** What a device that only receives says all the same: what it is called, and which pictures it holds. */
export const isAbout = (row: Row, device: string) => row.kind === 'media' || row.id === `setting:device:${device}`
