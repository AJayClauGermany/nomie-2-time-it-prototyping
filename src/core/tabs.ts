import { MIN } from './time'
import type { Board } from './types'

/** Whether a tab's time is now. Its days are those on which it begins, so a Friday night lasts into Saturday. */
export function isTime(b: Pick<Board, 'hours'>, minute: number, weekday: number): boolean {
  const h = b.hours
  if (!h || h.from === h.until) return false
  const on = (day: number) => !h.days?.length || h.days.includes((day + 7) % 7)
  if (h.from < h.until) return on(weekday) && minute >= h.from && minute < h.until
  return (minute >= h.from && on(weekday)) || (minute < h.until && on(weekday - 1))
}
const length = (b: Board) => (b.hours!.until - b.hours!.from + 1440) % 1440

/** The tab that wants to be open now. Of several, the one for the shortest time knows best. */
export function due(boards: Board[], minute: number, weekday: number): Board | undefined {
  return boards.filter((b) => b.hours?.open && isTime(b, minute, weekday)).sort((a, b) => length(a) - length(b) || a.order - b.order)[0]
}

/** A tab opened by hand stays until the time of another one begins, today or tomorrow. */
export interface Picked {
  id: string
  /** When, in milliseconds. */
  at: number
}
/** `during` is the tab for what goes on, such as a holiday, and since when. It goes before those for a time of the day. */
export function shownTab(boards: Board[], picked: Picked | null, minute: number, weekday: number, now: number, during?: { id: string; since: number }): Board | undefined {
  const lasting = during && boards.find((b) => b.id === during.id)
  const timely = lasting ?? due(boards, minute, weekday)
  const began = lasting ? during!.since : timely && now - ((minute - timely.hours!.from + 1440) % 1440) * MIN
  const own = picked ? boards.find((b) => b.id === picked.id) : undefined
  // The clock only counts minutes, so one picked in the minute it began counts as later.
  return own && (began === undefined || picked!.at >= began) ? own : (timely ?? own ?? boards[0])
}
