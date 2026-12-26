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
export type Kind = 'note' | 'span' | 'tracker' | 'board' | 'theme' | 'day' | 'nudge' | 'plugin' | 'media' | 'setting'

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
  /** Hashes of attached recordings and pictures. */
  media?: string[]
  place?: Place
  /** What wrote it, if not the person: `plugin:…`, `agent`, `nomie`. */
  by?: string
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
  by?: string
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

export type TrackerType = 'timer' | 'tick' | 'value' | 'range' | 'choice' | 'yesno' | 'text' | 'form'
export type Colour = 'blue' | 'orange' | 'aqua' | 'yellow' | 'magenta' | 'green' | 'violet' | 'red'

export interface Tracker {
  id: string
  tag: string
  label: string
  emoji: string
  colour: Colour
  type: TrackerType
  /** How several values in a day become one. */
  math?: 'sum' | 'mean'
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
  /** Which direction the person considers good. Insights stay neutral without it. */
  good?: 'up' | 'down'
  /** Words people say for it, to recognise it in speech. */
  words?: string[]
}

export interface Tile {
  tag: string
  /** Timers take two columns, everything else one. */
  size: 1 | 2
}

export interface Board {
  id: string
  name: string
  order: number
  tiles: Tile[]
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
}
