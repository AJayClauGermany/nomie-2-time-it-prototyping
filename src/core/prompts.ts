import type { Prompt } from './types'

/** Something to write about. Once someone has questions of their own, only those are asked. */
export type Part = NonNullable<Prompt['at']>
export const PARTS: [Part, string][] = [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening'], ['night', 'Night']]
export const partOf = (minute: number): Part => (minute < 240 || minute >= 1320 ? 'night' : minute < 720 ? 'morning' : minute < 1020 ? 'afternoon' : 'evening')

const OURS: Prompt[] = [
  { text: 'What are you looking forward to today?', at: 'morning' }, { text: 'What would make today a good day?', at: 'morning' }, { text: 'What did you notice about your sleep?', at: 'morning' },
  { text: 'What gave you energy today?', at: 'evening' }, { text: 'What did you say yes to that you did not want?', at: 'evening' }, { text: 'What went better than you thought?', at: 'evening' }, { text: 'What are you grateful for today?', at: 'evening' },
  { text: 'What would make tomorrow easier?', at: 'night' }, { text: 'What can wait until tomorrow?', at: 'night' },
  { text: 'What are you putting off, and why?' }, { text: 'Who did you think about today?' }, { text: 'How does your body feel right now?' }, { text: 'What is taking up most of your head?' },
]
/** Those that fit this time of day. */
export function fitting(own: Prompt[], minute: number): Prompt[] {
  const now = (list: Prompt[]) => list.filter((p) => !p.at || p.at === partOf(minute))
  const mine = now(own)
  return mine.length ? mine : now(OURS)
}
/** The same one all day, unless someone wants another. */
export function promptFor(own: Prompt[], day: string, minute: number, skip = 0): Prompt {
  const list = fitting(own, minute)
  return list[(Math.floor(Date.parse(day) / 86_400_000) + skip) % list.length]
}
