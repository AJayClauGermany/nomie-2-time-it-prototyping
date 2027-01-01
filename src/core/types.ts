import type { Same, Size } from './units'

/**
 * What Time It stores. Three ideas carry everything:
 *
 * - a **span** is a stretch of time with a start and, once stopped, an end. A running stopwatch is a span without one.
 * - a **note** is a moment: text at a point in time. Laps, pauses and answers to questions are notes that
 *   belong to a span.
 * - a **tracker** says what a `#tag` in that text means and how to ask for it.
 *
 * Values live in the text (`#mood(4)`), as they did in Nomie, so the data stays readable without the app.
 */
export type Kind = 'note' | 'span' | 'tracker' | 'board' | 'theme' | 'day' | 'nudge' | 'plugin' | 'media' | 'setting' | 'noun' | 'said' | 'context' | 'goal' | 'dashboard' | 'template'

/** What a note does to its span. Without a mark it is simply something that happened during it. */
export type Mark = 'start' | 'lap' | 'pause' | 'resume' | 'end'

export interface Note {
  id: string
  /** Milliseconds since 1970. */
  at: number
  /** Minutes east of UTC where it was written, so 7:00 stays 7:00 after travelling. */
  off: number
  text: string
  span?: string
  mark?: Mark
  /** The same one, some time later: the rest of a coffee that was poured in an earlier note. It is not counted again. */
  more?: string
  /** Hashes of attached recordings and pictures. */
  media?: string[]
  place?: Place
  /** What wrote it, if not the person: `plugin:…`, `agent`, `nomie`. */
  by?: string
  /** Which `said` it was made from. */
  said?: string
  /** Stands at the top of its day. */
  pinned?: boolean
  /** How good it was, from -2 to 2, where someone said so. Otherwise it is worked out, see `positivity.ts`. */
  score?: number
}

export interface Place {
  lat: number
  lng: number
  /** Metres. */
  acc?: number
  name?: string
}

export interface Span {
  id: string
  tag: string
  start: number
  off: number
  end?: number
  endOff?: number
  /** How long it is meant to take, in milliseconds without pauses. It says so when it gets there. */
  aim?: number
  /** Its length is not exact: by so many milliseconds either way, or `true` for roughly. The middle is what `start` and `end` say. */
  about?: true | number
  by?: string
  said?: string
}

/**
 * Something said or written in one go, exactly as it was, before it became notes and stretches of time. Those count,
 * this does not. It is kept to look back at, to correct, and to sort again, and goes when the last of them goes.
 */
export interface Said {
  id: string
  at: number
  off: number
  /** Empty until a recording was turned into text. */
  text: string
  media?: string[]
  place?: Place
  /** The device it was said to. Only that one sorts it by itself, so that two do not both do it. */
  from: string
  /** What it became, `note:…` or `span:…`. Missing while it waits. */
  made?: string[]
  /** What a model found and nobody has confirmed. */
  guesses?: { row: string; tag: string; words: string }[]
  /** Common things it was about that are not tracked yet. */
  offers?: string[]
  /** What goes on for days that was in it, as it stands in the note. With `asked`, it only will after a Yes. */
  goes?: { token: string; words: string; note?: string; nouns: { name: string; label: string; what: Noun['what'] }[]; asked?: true }[]
  /** Someone looked it over. */
  seen?: boolean
}

/** Makes a timer count down. */
export interface Aim {
  /** Lengths to choose from, in milliseconds. The first is what Start uses. */
  ms: number[]
  /** At zero it goes on counting, stops by itself, or hands over to `next`. */
  then: 'on' | 'stop' | 'next'
  /** Offered at zero, or started then. */
  next?: string
  /** Shows the time that has passed instead of what is left. */
  up?: boolean
  /** Every so many times a day it is longer, like the long break of a Pomodoro. */
  long?: { every: number; ms: number }
}

/** A word somewhere along a scale, at a value or at a share of it. */
export interface Stop {
  at: number
  pct?: boolean
  label: string
}

/** What a stopwatch shows when it has the screen to itself. */
export interface Zen {
  show: ZenPart[]
  /** What a tap on the time does. */
  tap?: 'lap' | 'pause'
  look?: 'dark' | 'colour'
  /** Opens by itself when the timer starts. */
  open?: boolean
}
export type ZenPart = 'name' | 'laps' | 'length' | 'clock' | 'stop' | 'lap' | 'pause'

export type TrackerType = 'timer' | 'tick' | 'value' | 'range' | 'choice' | 'yesno' | 'text' | 'form'
export type Colour = 'blue' | 'orange' | 'aqua' | 'yellow' | 'magenta' | 'green' | 'violet' | 'red'

export interface Give {
  tag: string
  formula: string
  from?: number
  until?: number
}
export interface Tracker {
  id: string
  tag: string
  label: string
  emoji: string
  colour: Colour
  type: TrackerType
  /** How several values in a day become one, see `adding.ts`. */
  math?: 'sum' | 'mean' | 'last' | 'max' | 'min' | 'rise'
  unit?: string
  min?: number
  max?: number
  step?: number
  minLabel?: string
  maxLabel?: string
  picks?: string[]
  /** Several of them can be true at once. */
  many?: boolean
  /** Which control asks for the value. Any control that fits the type works; the data is the same. */
  input?: string
  /** For a form: the tags it asks for together. */
  items?: string[]
  /** For a timer: the tags it asks for at each point. */
  ask?: { start?: string[]; lap?: string[]; end?: string[] }
  aim?: Aim
  /** Timers in the same lane replace each other. Timers without one run side by side. */
  lane?: string
  /** Computed instead of asked for, for example `8h - sleep`. */
  formula?: string
  /** The formulas before it, for the days up to a moment. */
  formulaWas?: { until: number; formula?: string }[]
  /** Which direction the person considers good. Insights stay neutral without it. */
  good?: 'up' | 'down'
  /** Words people say for it, to recognise it in speech. */
  words?: string[]
  /** Words along the scale, between its two ends. */
  stops?: Stop[]
  /** What one of something is, such as a slice or a mug, to work with its unit. */
  sizes?: Size[]
  /** Grams in a millilitre, to pour what is weighed. Many are known by name. */
  density?: number
  /** The unit that numbers without one had, up to a moment. */
  was?: { until: number; unit: string }[]
  /** What it is made of: tags to put in its brackets, `#coffee(#grounds(18g) #water(300g))`. */
  parts?: string[]
  /** What is in its brackets counts only here, and not for the day's total of each part. */
  apart?: boolean
  /** Worked out from what is in it, each time: caffeine from the grounds. Also the other way round, see `derive.ts`. One that was changed stays, for what was logged until then. */
  gives?: Give[]
  /**
   * What stands on its packet: 1 serving, 3 cookies, 34 g, 160 kcal and 7 g of fat are all the same amount of it. From
   * any one of them follow the others. The first that is no measure is what a number alone counts, and a tap.
   */
  same?: Same[]
  /** What stood on it before, up to a moment. Packets change, and what was eaten from the old one does not. In order. */
  sameWas?: { until: number; same?: Same[] }[]
  /** For how long after it was logged one can go on with the same one, in milliseconds. */
  lasts?: number
  zen?: Zen
  /** What a control begins with, and what one tap saves. */
  preset?: number | string
  /** One tap saves it, with the preset, instead of asking. */
  tap?: boolean
  /** Text that goes along with every one that is logged. `{value}` stands for what was given. */
  adds?: string
  /** A 0 was nobody's answer, so it does not count when they are averaged. */
  skipZeros?: boolean
  /** A small picture as a data URL, instead of the emoji. */
  picture?: string
  /** How good it is that this happened. The first that fits counts. */
  scores?: Score[]
  focus?: Focus[]
}

export type Compare = 'lt' | 'lte' | 'eq' | 'gte' | 'gt'
/** From -2, awful, to 2, great. */
export interface Score {
  score: number
  /** Only then: what was given, the hour, or the day of the month. Without it, always. */
  if?: 'value' | 'hour' | 'day'
  is?: Compare
  than?: number
}
/** What something is for, in Nomie's three. */
export type Focus = 'mind' | 'body' | 'spirit'

/**
 * Something to reach, or to stay under. Whether it was reached is always worked out from what was logged, so it is right
 * for the days before it was set, too, and after something was corrected.
 */
export interface Goal {
  id: string
  /** A tag, or a name with its `@` or `+`. */
  of: string
  /** The amount, how often, or the time of day it first began or last ended. */
  what: 'total' | 'times' | 'start' | 'end'
  is: Compare
  /** In the unit of the tracker, milliseconds for time, or minutes after midnight. */
  target: number
  per: 'day' | 'week' | 'month'
  order: number
  /** In words of one's own. */
  name?: string
}

export type Range = 'today' | 'yesterday' | 'last-7' | 'last-30' | 'last-90' | 'last-365' | 'this-week' | 'last-week' | 'this-month' | 'last-month' | 'this-year'
export type WidgetType = 'value' | 'note' | 'bar' | 'line' | 'minmax' | 'map' | 'todos' | 'focus' | 'positivity' | 'last' | 'text' | 'plugin' | 'goals' | 'day'
export interface Widget {
  id: string
  type: WidgetType
  /** A tag, or a name with its `@` or `+`. */
  of?: string
  range?: Range
  /** Across the whole width. */
  wide?: boolean
  /** Its heading, or for `text` what it says, in Markdown. */
  text?: string
  /** Another colour above and below. */
  line?: { at: number; above?: Colour; below?: Colour }
  /** Says what is usual next to it. */
  usual?: boolean
  plugin?: string
}
export interface Dashboard {
  id: string
  name: string
  order: number
  widgets: Widget[]
}

/** Things to hand on, or to begin with: how something is tracked, without anything that was logged. */
export interface Template {
  id: string
  name: string
  about?: string
  author?: string
  trackers: Omit<Tracker, 'id'>[]
  boards: Omit<Board, 'id' | 'order'>[]
  dashboards: Omit<Dashboard, 'id' | 'order'>[]
  goals: Omit<Goal, 'id' | 'order'>[]
}

/** Something to write about. */
export interface Prompt {
  text: string
  /** Only offered then. */
  at?: 'morning' | 'afternoon' | 'evening' | 'night'
}

export interface Tile {
  /** With an `@` or a `+` in front, it is someone, somewhere or something that goes on. */
  tag: string
  /** Timers take two columns, everything else one. */
  size: 1 | 2
  /** The name of the group it stands in. */
  group?: string
}

/** How a group of tiles looks. Which tiles are in it, the tiles say. */
export interface Group {
  /** Small tiles, four in a row. */
  small?: boolean
  closed?: boolean
}

/** A tab on Now. */
export interface Board {
  id: string
  name: string
  order: number
  tiles: Tile[]
  groups?: Record<string, Group>
  /** When it is for, in minutes since midnight. `open`: it comes to the front by itself then. */
  hours?: { from: number; until: number; days?: number[]; open?: boolean }
  /** Shows all there are, instead of what was put on it. */
  all?: 'trackers' | 'people' | 'contexts'
}

/** The card behind an @. The name may be as vague as `@mom`, so that nothing says who that is. */
export interface Noun {
  id: string
  /** Without the @. */
  name: string
  label: string
  what: 'person' | 'place' | 'thing'
  emoji?: string
  /** Whatever is worth knowing, in Markdown. */
  about?: string
  place?: Place
  /** A small picture as a data URL. */
  picture?: string
}

/** The card behind a +. When it was going on stands in the notes, see `contexts.ts`. */
export interface Context {
  id: string
  /** Without the +. */
  name: string
  label: string
  emoji?: string
  /** Whatever is worth knowing, in Markdown. */
  about?: string
  /** Its days are no days like others, and are left out when looking for patterns. */
  apart?: boolean
  /** While it goes on: the tab of Now that comes to the front, by its id. */
  opens?: string
  /** What is put away on Now, as tags, so that other things move up. It can still be written, and found under Add. */
  hides?: string[]
  /** Whole tabs, by their id. */
  hidesTabs?: string[]
  /** Nothing to try and no reminders. */
  quiet?: boolean
  /** When someone last said that it still goes on, `YYYY-MM-DD`. */
  still?: string
  /** How many days it usually takes, if someone said so. */
  days?: number
  picture?: string
}

/** A direction for a season, after the Theme System: not a goal that can be failed. */
export interface Theme {
  id: string
  name: string
  why: string
  /** Days, `YYYY-MM-DD`. */
  from: string
  until: string
  ideals: { id: string; text: string }[]
}

export interface Day {
  /** The day itself, `YYYY-MM-DD`. */
  id: string
  /** How much each ideal showed up: 0, 0.5 or 1. */
  marks: Record<string, number>
}

export interface Nudge {
  id: string
  /** What to try, in the person's words. */
  text: string
  when: { kind: 'clock'; minute: number } | { kind: 'after' | 'before'; tag: string; minutes?: number }
  /** Offered with the nudge: start a timer or log something. */
  tag?: string
  /** What it should move, to compare before and after. */
  watch?: { tag: string; measure: 'total' | 'start' | 'end' }
  since: number
  off?: boolean
  /** Days it was offered and what happened. There is no "failed". */
  log: Record<string, 'did' | 'skip'>
}

export interface PluginRow {
  id: string
  name: string
  code: string
  kind: 'view' | 'logic'
  reads: string[]
  writes: string[]
  /** May read and search what was written around the values. */
  words?: boolean
  /** Sees names. Otherwise `@sam` is "person 1". */
  people?: boolean
  /** Is told about every new note, as far as it may see it. */
  hears?: boolean
  on: boolean
}

export interface Media {
  /** SHA-256 of the original bytes. */
  id: string
  type: string
  bytes: number
  /** Small preview as a data URL, kept when the original moves to another device. */
  thumb?: string
  seconds?: number
  /** The device it was made on. Only that one may let go of it, so two devices never drop it at the same time. */
  from?: string
  /** Ids of the devices known to hold the original. */
  on?: string[]
}

export interface Setting {
  id: string
  value: unknown
}

export interface Rows {
  note: Note
  span: Span
  tracker: Tracker
  board: Board
  theme: Theme
  day: Day
  nudge: Nudge
  plugin: PluginRow
  media: Media
  setting: Setting
  noun: Noun
  said: Said
  context: Context
  goal: Goal
  dashboard: Dashboard
  template: Template
}
