import type { Shared } from '../core/share'
import type { Mark, TrackerType } from '../core/types'

/** The one sheet that can be open. */
export type SheetState =
  | { kind: 'ask'; tags: string[]; title: string; span?: string; mark?: Mark; note?: string; /** The card that asks. */ card?: string }
  | { kind: 'span'; id: string }
  | { kind: 'note'; id: string }
  | { kind: 'tracker'; tag?: string; type?: TrackerType; down?: boolean }
  | { kind: 'log'; tag: string; /** Changes an earlier one instead. */ note?: string; /** Goes on with an earlier one. */ more?: string }
  | { kind: 'noun'; name: string }
  | { kind: 'context'; name?: string }
  | { kind: 'said'; id: string }
  | { kind: 'tabs' }
  | { kind: 'library' }
  | { kind: 'find' }
  | { kind: 'plugin'; id: string }
  | { kind: 'offer'; template: Shared }
  | { kind: 'goal'; id?: string; of?: string }
  | { kind: 'widget'; board: string; id?: string }
  | { kind: 'nudge'; id?: string; from?: Record<string, unknown> }

class Ui {
  sheet = $state.raw<SheetState | null>(null)
  /** Text to put into the composer, from a link or a prompt. */
  draft = $state('')
  /** Which thing Now is scrolled to, after starting it elsewhere. */
  show(sheet: SheetState) {
    this.sheet = sheet
  }
  close() {
    this.sheet = null
  }
}
export const ui = new Ui()
