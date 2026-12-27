/**
 * Open questions with at least two working answers each. The app asks `pick('face')` wherever they differ, so any
 * combination can be tried at any time, and each one records what it was like to use.
 */
export interface Option {
  id: string
  name: string
  /** What speaks for it. */
  idea: string
}
export interface Experiment {
  id: string
  question: string
  /** Where to see it. */
  at: string
  options: Option[]
}

export const experiments: Experiment[] = [
  {
    id: 'board', question: 'How should Now be laid out?', at: '#/now', options: [
      { id: 'grid', name: 'Grid, timers double', idea: 'Everything in reach, time visibly first' },
      { id: 'focus', name: 'One big timer', idea: 'What runs, or usually runs now, fills the top. The rest is a strip' },
      { id: 'list', name: 'Rows', idea: 'Most on a screen, easiest to scan, least to touch' },
    ],
  },
  {
    id: 'face', question: 'What should a running timer show?', at: '#/now', options: [
      { id: 'digits', name: 'Digits', idea: 'Exact, and nothing to learn' },
      { id: 'usual', name: 'Bar against usual', idea: 'How this one compares with how long it usually takes' },
      { id: 'laps', name: 'Lap bars', idea: 'You see this lap catching up with the last' },
      { id: 'rings', name: 'Tree rings', idea: 'A ring a minute. Long sessions build something' },
    ],
  },
  {
    id: 'left', question: 'How should a countdown show what is left?', at: '#/now', options: [
      { id: 'disc', name: 'A disc that empties', idea: 'Seen from across the room, without reading' },
      { id: 'bar', name: 'A bar that shrinks', idea: 'Quiet, takes little room' },
      { id: 'digits', name: 'Digits', idea: 'Exact, and nothing that moves in the corner of your eye' },
    ],
  },
  {
    id: 'lap', question: 'How do you lap without looking?', at: '#/now', options: [
      { id: 'button', name: 'A lap button', idea: 'Clear, and nothing happens by accident' },
      { id: 'tile', name: 'Tap anywhere on the timer', idea: 'Can be hit mid-set, from the corner of your eye' },
    ],
  },
  {
    id: 'stop', question: 'When are the questions at the end asked?', at: '#/now', options: [
      { id: 'sheet', name: 'Right away', idea: 'Answers while it is fresh' },
      { id: 'inline', name: 'In the tile', idea: 'No dialog: the timer turns into its questions, ignore them if you like' },
      { id: 'later', name: 'Whenever', idea: 'Stopping is one tap. Open questions wait on Now' },
    ],
  },
  {
    id: 'form', question: 'How are several questions asked at once?', at: '#/now', options: [
      { id: 'card', name: 'All on one card', idea: 'Seen and set at a glance' },
      { id: 'steps', name: 'One at a time', idea: 'Large targets, no reading ahead' },
      { id: 'sentence', name: 'As a sentence', idea: 'Reads like a diary. Tap a gap to fill it' },
    ],
  },
  {
    id: 'edit', question: 'How do you correct a time?', at: '#/now', options: [
      { id: 'nudge', name: 'Nudge', idea: 'Most corrections are “5 minutes earlier”. No picker opens' },
      { id: 'ring', name: 'Ring', idea: 'Drag either end, or the whole stretch, around a day' },
      { id: 'fields', name: 'Fields', idea: 'The phone’s own pickers. Exact, but several taps' },
    ],
  },
  {
    id: 'said', question: 'When does what you say become numbers?', at: '#/now', options: [
      { id: 'after', name: 'Afterwards', idea: 'Say it all in one go. It is sorted into entries by itself, and you look them over when you like' },
      { id: 'while', name: 'While you type', idea: 'Chips offer what was found, and nothing is added without a tap' },
    ],
  },
  {
    id: 'attach', question: 'How does a note find its timer?', at: '#/now', options: [
      { id: 'auto', name: 'By time', idea: 'Nothing to decide: what you write during sleep belongs to it' },
      { id: 'ask', name: 'By choice', idea: 'A chip says where it goes, so it can go somewhere else' },
    ],
  },
  {
    id: 'day', question: 'How should a day look back?', at: '#/days', options: [
      { id: 'list', name: 'List', idea: 'Reads like a diary, best for words' },
      { id: 'column', name: 'Calendar', idea: 'Lengths and gaps are visible, blocks can be dragged' },
      { id: 'ribbon', name: 'Ribbons', idea: 'Two weeks at once, so rhythm shows' },
    ],
  },
  {
    id: 'insight', question: 'How should insights speak?', at: '#/insights', options: [
      { id: 'both', name: 'Sentence and chart', idea: 'The claim, and the days behind it' },
      { id: 'words', name: 'Sentences only', idea: 'Calm, quick to read. A chart when you ask' },
      { id: 'one', name: 'One a day', idea: 'A single thought, not a dashboard' },
    ],
  },
]
