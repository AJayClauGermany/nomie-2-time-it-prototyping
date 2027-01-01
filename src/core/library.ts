import { nutrient } from './packet'
import { HOUR, MIN } from './time'
import type { Tile, Tracker } from './types'
import { namesOf } from './words'

type Def = Omit<Tracker, 'id'>

/** Where everyone starts: one stopwatch. Everything else is added when it is wanted. */
export const SLEEP: Def = {
  tag: 'sleep', label: 'Sleep', emoji: '😴', colour: 'violet', type: 'timer', good: 'up',
  ask: { end: ['rested'] }, words: ['slept', 'asleep', 'sleeping'],
}
export const RESTED: Def = {
  tag: 'rested', label: 'Rested', emoji: '🔋', colour: 'aqua', type: 'range', min: 1, max: 5, step: 1, input: 'battery',
  minLabel: 'Drained', stops: [{ at: 50, pct: true, label: 'Half-rested' }], maxLabel: 'Rested', good: 'up', words: ['rested', 'refreshed'],
}

export interface Pack {
  id: string
  name: string
  about: string
  trackers: Def[]
  tiles: Tile[]
}

export const packs: Pack[] = [
  {
    id: 'nights', name: 'Better picture of nights', about: 'Dreams, waking up, and what came before bed',
    trackers: [
      { tag: 'dream', label: 'Dream', emoji: '💭', colour: 'blue', type: 'text', words: ['dreamt', 'dreamed'] },
      { tag: 'woke', label: 'Woke up', emoji: '👀', colour: 'orange', type: 'tick', good: 'down', words: ['woken'] },
      { tag: 'coffee', label: 'Coffee', emoji: '☕', colour: 'orange', type: 'tick', words: ['coffees', 'espresso', 'latte'] },
      { tag: 'screen', label: 'Screen in bed', emoji: '📱', colour: 'red', type: 'yesno', good: 'down' },
    ],
    tiles: [{ tag: 'coffee', size: 1 }, { tag: 'woke', size: 1 }, { tag: 'dream', size: 1 }],
  },
  {
    id: 'training', name: 'Training', about: 'A workout with sets as laps, and how it felt before and after',
    trackers: [
      {
        tag: 'workout', label: 'Workout', emoji: '🏋️', colour: 'red', type: 'timer', good: 'up',
        ask: { start: ['plan', 'energy'], lap: ['reps', 'weight'], end: ['effort', 'energy'] }, words: ['exercise', 'exercised', 'gym', 'trained'],
      },
      { tag: 'plan', label: 'Plan', emoji: '📋', colour: 'blue', type: 'choice', picks: ['push', 'pull', 'legs', 'warm-up only'], input: 'chips' },
      { tag: 'reps', label: 'Reps', emoji: '🔁', colour: 'blue', type: 'value', min: 0, max: 50, step: 1, input: 'stepper' },
      { tag: 'weight', label: 'Weight', emoji: '🪨', colour: 'orange', type: 'value', unit: 'kg', min: 0, max: 200, step: 2.5, math: 'mean', input: 'stepper' },
      { tag: 'effort', label: 'Effort', emoji: '🔥', colour: 'red', type: 'range', min: 1, max: 10, step: 1, input: 'thermo', minLabel: 'Easy', maxLabel: 'All out' },
      { tag: 'energy', label: 'Energy', emoji: '⚡', colour: 'yellow', type: 'range', min: 1, max: 5, step: 1, input: 'battery', good: 'up', minLabel: 'Flat', maxLabel: 'Buzzing' },
    ],
    tiles: [{ tag: 'workout', size: 2 }, { tag: 'energy', size: 1 }],
  },
  {
    id: 'work', name: 'Where the day goes', about: 'Tasks that replace each other, with no gaps to fill in later',
    trackers: [
      { tag: 'focus', label: 'Focus', emoji: '🎯', colour: 'blue', type: 'timer', lane: 'work', good: 'up', ask: { end: ['went_well'] }, words: ['focused', 'deep work'] },
      { tag: 'meetings', label: 'Meetings', emoji: '🗣️', colour: 'orange', type: 'timer', lane: 'work', words: ['meeting'] },
      { tag: 'admin', label: 'Admin', emoji: '📎', colour: 'yellow', type: 'timer', lane: 'work', words: ['email', 'emails'] },
      { tag: 'went_well', label: 'Went well', emoji: '👍', colour: 'green', type: 'range', min: 1, max: 5, step: 1, input: 'faces', good: 'up' },
    ],
    tiles: [{ tag: 'focus', size: 2 }, { tag: 'meetings', size: 2 }, { tag: 'admin', size: 2 }],
  },
  {
    id: 'rounds', name: 'Focus and breaks', about: 'Pomodoro: 25 minutes, then a break. Go on past zero if it flows',
    trackers: [
      { tag: 'round', label: 'Focus round', emoji: '🍅', colour: 'red', type: 'timer', lane: 'rounds', good: 'up', aim: { ms: [25 * MIN, 15 * MIN, 50 * MIN], then: 'on', next: 'break' }, words: ['pomodoro', 'round'] },
      { tag: 'break', label: 'Break', emoji: '🌿', colour: 'green', type: 'timer', lane: 'rounds', aim: { ms: [5 * MIN, 10 * MIN], then: 'on', next: 'round', long: { every: 4, ms: 15 * MIN } }, words: ['pause'] },
    ],
    tiles: [{ tag: 'round', size: 2 }, { tag: 'break', size: 2 }],
  },
  {
    id: 'checkin', name: 'Quick check-in', about: 'Several questions on one card, done in seconds',
    trackers: [
      { tag: 'checkin', label: 'Check-in', emoji: '📝', colour: 'aqua', type: 'form', items: ['mood', 'stress', 'water', 'walked', 'ate'] },
      { tag: 'mood', label: 'Mood', emoji: '🙂', colour: 'yellow', type: 'range', min: 1, max: 5, step: 1, input: 'faces', good: 'up', minLabel: 'Low', maxLabel: 'Great', words: ['feeling', 'feel', 'felt'] },
      { tag: 'stress', label: 'Stress', emoji: '😬', colour: 'red', type: 'range', min: 0, max: 10, step: 1, input: 'slider', good: 'down', minLabel: 'None', maxLabel: 'Lots', words: ['stressed'] },
      { tag: 'water', label: 'Water', emoji: '💧', colour: 'blue', type: 'value', unit: 'glasses', min: 0, max: 12, step: 1, input: 'glass', good: 'up', words: ['glasses of water', 'glass of water'] },
      { tag: 'walked', label: 'Walked', emoji: '🚶', colour: 'green', type: 'yesno', good: 'up', words: ['walk', 'went for a walk'] },
      { tag: 'ate', label: 'Ate', emoji: '🍽️', colour: 'orange', type: 'choice', picks: ['breakfast', 'lunch', 'dinner', 'snack'], input: 'chips' },
    ],
    tiles: [{ tag: 'checkin', size: 2 }, { tag: 'mood', size: 1 }, { tag: 'water', size: 1 }],
  },
  {
    id: 'brew', name: 'Coffee, by the gram', about: 'Grounds and water in each cup, in any unit, and roughly how much caffeine that is',
    trackers: [
      { tag: 'coffee', label: 'Coffee', emoji: '☕', colour: 'orange', type: 'tick', parts: ['grounds', 'water', 'milk'], gives: [{ tag: 'caffeine', formula: 'grounds * 10' }], lasts: 4 * HOUR, words: ['coffees', 'espresso', 'latte'] },
      { tag: 'grounds', label: 'Grounds', emoji: '🫘', colour: 'orange', type: 'value', unit: 'g', min: 0, max: 60, step: 1, input: 'stepper', sizes: [{ name: 'scoop', n: 10, unit: 'g' }] },
      { tag: 'water', label: 'Water', emoji: '💧', colour: 'blue', type: 'value', unit: 'ml', min: 0, max: 3000, step: 50, input: 'keypad', good: 'up', sizes: [{ name: 'glass', n: 250, unit: 'ml' }] },
      { tag: 'milk', label: 'Milk', emoji: '🥛', colour: 'aqua', type: 'value', unit: 'ml', min: 0, max: 1000, step: 10, input: 'keypad' },
      { tag: 'caffeine', label: 'Caffeine', emoji: '⚡', colour: 'red', type: 'value', unit: 'mg', min: 0, max: 600, step: 10, good: 'down' },
    ],
    tiles: [{ tag: 'coffee', size: 1 }, { tag: 'water', size: 1 }],
  },
  {
    id: 'packet', name: 'From the packet', about: 'Say how much in any way: 6 cookies, 2 servings, 68 g or 320 kcal. The rest is worked out from its nutrition facts',
    trackers: [
      {
        tag: 'cookies', label: 'Cookies', emoji: '🍪', colour: 'orange', type: 'tick', words: ['cookie'],
        same: [
          { n: 3, unit: 'cookies' }, { n: 1, unit: 'serving' }, { n: 34, unit: 'g' }, { n: 160, unit: 'kcal', tag: 'calories' },
          { n: 7, unit: 'g', tag: 'fat' }, { n: 25, unit: 'g', tag: 'carbs' }, { n: 14, unit: 'g', tag: 'carbs.sugar' }, { n: 1, unit: 'g', tag: 'protein' }, { n: 135, unit: 'mg', tag: 'sodium' },
        ],
      },
      ...['calories', 'fat', 'carbs', 'carbs.sugar', 'protein', 'sodium'].map((tag) => nutrient(tag)!),
    ],
    tiles: [{ tag: 'cookies', size: 1, group: 'Food' }, { tag: 'calories', size: 1, group: 'Food' }],
  },
  {
    // Not called Run: “the meeting ran from two to three” would be one.
    id: 'numbers', name: 'Several numbers at once', about: 'Blood pressure as 120/80, a jog as 5km 28:00, lifting as 3x8 40kg',
    trackers: [
      { tag: 'pressure', label: 'Blood pressure', emoji: '🩺', colour: 'red', type: 'form', items: ['systolic', 'diastolic'] },
      { tag: 'jog', label: 'Jog', emoji: '🏃', colour: 'green', type: 'timer', good: 'up', ask: { end: ['distance'] }, words: ['jogged', 'jogging'] },
      { tag: 'lift', label: 'Lifting', emoji: '🏋️', colour: 'blue', type: 'tick', parts: ['reps', 'weight'] },
      { tag: 'systolic', label: 'Upper', emoji: '🔼', colour: 'red', type: 'value', unit: 'mmHg', min: 60, max: 220, step: 1, math: 'mean', input: 'keypad' },
      { tag: 'diastolic', label: 'Lower', emoji: '🔽', colour: 'orange', type: 'value', unit: 'mmHg', min: 30, max: 140, step: 1, math: 'mean', input: 'keypad' },
      { tag: 'distance', label: 'Distance', emoji: '📏', colour: 'green', type: 'value', unit: 'km', min: 0, max: 100, step: 0.5, good: 'up', input: 'keypad' },
      { tag: 'reps', label: 'Reps', emoji: '🔁', colour: 'blue', type: 'value', min: 0, max: 50, step: 1, input: 'stepper' },
      { tag: 'weight', label: 'Weight', emoji: '🪨', colour: 'orange', type: 'value', unit: 'kg', min: 0, max: 200, step: 2.5, math: 'mean', input: 'stepper' },
    ],
    tiles: [{ tag: 'pressure', size: 1 }, { tag: 'lift', size: 1 }, { tag: 'jog', size: 2 }],
  },
  {
    id: 'readings', name: 'Things you read off', about: 'Body weight, where the last one of a day counts. An odometer, a power meter or the page you are on, where the difference does',
    trackers: [
      { tag: 'body_weight', label: 'Body weight', emoji: '⚖️', colour: 'violet', type: 'value', unit: 'kg', min: 0, max: 300, step: 0.1, math: 'last', input: 'keypad' },
      { tag: 'odometer', label: 'Odometer', emoji: '🚗', colour: 'orange', type: 'value', unit: 'km', min: 0, max: 2_000_000, step: 1, math: 'rise', input: 'keypad' },
      { tag: 'power_meter', label: 'Power meter', emoji: '🔌', colour: 'yellow', type: 'value', unit: 'kWh', min: 0, max: 1_000_000, step: 1, math: 'rise', input: 'keypad' },
      { tag: 'page', label: 'Page', emoji: '📖', colour: 'aqua', type: 'value', min: 0, max: 5000, step: 1, math: 'rise', input: 'keypad' },
    ],
    tiles: [{ tag: 'body_weight', size: 1 }, { tag: 'odometer', size: 1 }],
  },
  {
    id: 'plate', name: 'What is on the plate', about: 'A sandwich with its bread and tomato, chips down to the flavour. As exact as you feel like',
    trackers: [
      { tag: 'sandwich', label: 'Sandwich', emoji: '🥪', colour: 'yellow', type: 'tick', parts: ['bread', 'tomato', 'cheese'], words: ['sandwiches'] },
      { tag: 'bread', label: 'Bread', emoji: '🍞', colour: 'orange', type: 'value', unit: 'slices', min: 0, max: 12, step: 1, input: 'stepper' },
      { tag: 'tomato', label: 'Tomato', emoji: '🍅', colour: 'red', type: 'value', unit: 'g', min: 0, max: 500, step: 10, input: 'keypad', sizes: [{ name: 'slice', n: 20, unit: 'g' }] },
      { tag: 'cheese', label: 'Cheese', emoji: '🧀', colour: 'yellow', type: 'value', unit: 'g', min: 0, max: 300, step: 5, input: 'keypad', sizes: [{ name: 'slice', n: 25, unit: 'g' }] },
      { tag: 'chips', label: 'Chips', emoji: '🥔', colour: 'yellow', type: 'tick' },
      { tag: 'chips.lays', label: 'Lay’s', emoji: '🥔', colour: 'yellow', type: 'tick' },
      { tag: 'chips.doritos', label: 'Doritos', emoji: '🥔', colour: 'yellow', type: 'tick' },
      { tag: 'chips.doritos.cool_ranch', label: 'Cool Ranch', emoji: '🥔', colour: 'yellow', type: 'tick' },
    ],
    tiles: [{ tag: 'sandwich', size: 1, group: 'Food' }, { tag: 'chips', size: 1, group: 'Food' }],
  },
  {
    id: 'cycle', name: 'Cycle', about: 'Periods, what comes with them, and how you feel around them',
    trackers: [
      { tag: 'period', label: 'Period', emoji: '🩸', colour: 'red', type: 'choice', picks: ['spotting', 'light', 'medium', 'heavy'] },
      { tag: 'cramps', label: 'Cramps', emoji: '😖', colour: 'orange', type: 'range', min: 0, max: 10, step: 1, minLabel: 'None', maxLabel: 'Unbearable', good: 'down' },
      { tag: 'breasts', label: 'Tender breasts', emoji: '🎈', colour: 'magenta', type: 'yesno', good: 'down' },
      { tag: 'sex', label: 'Sex', emoji: '❤️‍🔥', colour: 'magenta', type: 'tick' },
    ],
    tiles: [{ tag: 'period', size: 1 }, { tag: 'cramps', size: 1 }, { tag: 'breasts', size: 1 }, { tag: 'sex', size: 1 }],
  },
  {
    id: 'attention', name: 'Attention', about: 'How well you can keep to something, in one card. For ADHD, or to see what helps',
    trackers: [
      { tag: 'attention', label: 'Attention', emoji: '🐿️', colour: 'violet', type: 'form', items: ['concentration', 'restless', 'impulsive', 'motivation'] },
      { tag: 'concentration', label: 'Concentration', emoji: '🔎', colour: 'blue', type: 'range', min: 0, max: 10, step: 1, minLabel: 'Everywhere', maxLabel: 'All there', good: 'up' },
      { tag: 'restless', label: 'Restless', emoji: '🦶', colour: 'orange', type: 'range', min: 0, max: 10, step: 1, minLabel: 'Still', maxLabel: 'Cannot sit', good: 'down', words: ['fidgety'] },
      { tag: 'impulsive', label: 'Impulsive', emoji: '⚡', colour: 'red', type: 'range', min: 0, max: 10, step: 1, minLabel: 'Thought first', maxLabel: 'Just did it', good: 'down' },
      { tag: 'motivation', label: 'Motivation', emoji: '🚀', colour: 'yellow', type: 'range', min: 1, max: 5, step: 1, minLabel: 'None', maxLabel: 'Full of it', good: 'up', words: ['motivated'] },
    ],
    tiles: [{ tag: 'attention', size: 1 }],
  },
  {
    id: 'care', name: 'Looking after someone', about: 'Meals, toilet, medicine and walks, as counts that anyone can tap',
    trackers: [
      { tag: 'ate_well', label: 'Ate', emoji: '🍲', colour: 'yellow', type: 'choice', picks: ['nothing', 'a little', 'most', 'all of it'] },
      { tag: 'toilet', label: 'Toilet', emoji: '🚽', colour: 'orange', type: 'choice', picks: ['pee', 'hard', 'normal', 'soft', 'liquid'] },
      { tag: 'meds', label: 'Medicine', emoji: '💊', colour: 'aqua', type: 'tick' },
      { tag: 'brushed_teeth', label: 'Brushed teeth', emoji: '🪥', colour: 'aqua', type: 'tick', good: 'up' },
      { tag: 'walked', label: 'Walked', emoji: '🚶', colour: 'green', type: 'timer', good: 'up' },
    ],
    tiles: [{ tag: 'ate_well', size: 1 }, { tag: 'toilet', size: 1 }, { tag: 'meds', size: 1 }, { tag: 'brushed_teeth', size: 1 }, { tag: 'walked', size: 2 }],
  },
]

/** Common things that are in no pack. */
export const MORE: Def[] = [
  { tag: 'tea', label: 'Tea', emoji: '🍵', colour: 'green', type: 'tick' },
  { tag: 'alcohol', label: 'Alcohol', emoji: '🍷', colour: 'red', type: 'tick' },
  { tag: 'headache', label: 'Headache', emoji: '🤕', colour: 'red', type: 'tick', good: 'down' },
  { tag: 'meds', label: 'Medicine', emoji: '💊', colour: 'aqua', type: 'tick' },
  { tag: 'meditation', label: 'Meditation', emoji: '🧘', colour: 'violet', type: 'timer' },
  { tag: 'reading', label: 'Reading', emoji: '📖', colour: 'yellow', type: 'timer' },
]
const OFTEN = new Set(['coffee', 'dream', 'woke', 'screen', 'workout', 'energy', 'focus', 'meetings', 'admin', 'break', 'mood', 'stress', 'water', 'walked'])
/** What people talk about before they thought of tracking it. Nothing they already have under another name. */
export function untracked(mine: Tracker[]): Tracker[] {
  const names = new Set(mine.flatMap((t) => namesOf(t).names))
  const all = [RESTED, ...packs.flatMap((p) => p.trackers).filter((t) => OFTEN.has(t.tag)), ...MORE].map((t): Tracker => ({ ...t, id: t.tag }))
  return all.filter((t, i) => all.findIndex((x) => x.tag === t.tag) === i && !mine.some((m) => m.tag === t.tag) && !names.has(t.label.toLowerCase()))
}
