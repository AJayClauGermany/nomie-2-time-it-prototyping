import { t } from '../lang/lang'
import { MIN } from './time'
import { MORE, packs } from './library'
import type { Colour, Tracker, TrackerType } from './types'

/** One at a time, for those who know what they are looking for. Each is only a beginning, and everything in it can be changed. */
type Def = Omit<Tracker, 'id'>
// The tag is the English one in every language, so that what is made for one tracker finds it.
const make = (type: TrackerType, colour: Colour, emoji: string, label: string, more: Partial<Def> = {}): Def => ({
  tag: label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_'), label: t(label), emoji, colour, type, ...(type === 'timer' ? { ask: {} } : type === 'range' ? { min: 1, max: 5, step: 1 } : type === 'value' ? { min: 0, max: 100, step: 1 } : {}), ...more,
  ...(more.minLabel ? { minLabel: t(more.minLabel) } : {}), ...(more.maxLabel ? { maxLabel: t(more.maxLabel) } : {}), ...(more.picks ? { picks: more.picks.map((x) => t(x)) } : {}),
})
const ten = (minLabel: string, maxLabel: string): Partial<Def> => ({ min: 0, max: 10, step: 1, minLabel, maxLabel })

const OWN: [string, Def[]][] = [
  ['Mind', [
    make('range', 'orange', '😟', 'Anxiety', { ...ten('None', 'Panic'), good: 'down', words: ['anxious', 'worried'] }),
    make('range', 'yellow', '🚀', 'Motivation', { minLabel: 'None', maxLabel: 'Full of it', good: 'up', words: ['motivated'] }),
    make('range', 'blue', '🫥', 'Loneliness', { ...ten('Not at all', 'Very'), good: 'down', words: ['lonely'] }),
    make('range', 'red', '😠', 'Anger', { ...ten('Calm', 'Furious'), good: 'down', words: ['angry', 'furious'] }),
    make('range', 'green', '😌', 'Calm', { minLabel: 'Restless', maxLabel: 'Calm', good: 'up' }),
    make('text', 'yellow', '🙏', 'Grateful for', { words: ['grateful', 'thankful'] }),
    make('text', 'aqua', '💡', 'Idea'),
    make('text', 'green', '🏆', 'Win', { words: ['proud'] }),
    make('timer', 'violet', '📓', 'Journaling', { good: 'up' }),
    make('timer', 'aqua', '🛋️', 'Therapy'),
    make('tick', 'red', '🌪️', 'Panic attack', { good: 'down' }),
  ]],
  ['Body', [
    make('range', 'red', '🤕', 'Pain', { ...ten('None', 'Worst'), good: 'down', words: ['hurts', 'painful'] }),
    make('range', 'orange', '🥱', 'Tiredness', { ...ten('Awake', 'Exhausted'), good: 'down', words: ['tired', 'exhausted'] }),
    make('value', 'red', '🌡️', 'Temperature', { unit: '°C', min: 35, max: 42, step: 0.1, math: 'max', words: ['fever'] }),
    make('value', 'red', '❤️', 'Heart rate', { unit: 'bpm', min: 30, max: 220, math: 'mean', words: ['pulse'] }),
    make('value', 'blue', '🩸', 'Blood sugar', { unit: 'mg/dL', min: 40, max: 400, math: 'mean' }),
    make('value', 'aqua', '🫁', 'Oxygen', { unit: '%', min: 70, max: 100, math: 'mean' }),
    make('value', 'violet', '📐', 'Body fat', { unit: '%', min: 3, max: 60, step: 0.1, math: 'last' }),
    make('value', 'violet', '📏', 'Waist', { unit: 'cm', min: 40, max: 200, step: 0.5, math: 'last' }),
    make('tick', 'yellow', '🤧', 'Sneeze', { good: 'down', words: ['sneezed'] }),
    make('range', 'orange', '🤢', 'Nausea', { ...ten('None', 'Severe'), good: 'down', words: ['nauseous'] }),
    make('choice', 'orange', '🚽', 'Toilet', { picks: ['pee', 'hard', 'normal', 'soft', 'liquid'], words: ['poop', 'pooped'] }),
    make('choice', 'magenta', '🩸', 'Period', { picks: ['spotting', 'light', 'medium', 'heavy'] }),
    make('choice', 'red', '🎯', 'Symptom', { picks: ['cough', 'sore throat', 'dizzy', 'rash', 'cramps'], many: true }),
    make('tick', 'aqua', '🪥', 'Brushed teeth', { good: 'up' }),
    make('tick', 'blue', '🚿', 'Shower', { words: ['showered'] }),
    make('tick', 'green', '🧴', 'Skin care'),
    make('yesno', 'green', '💊', 'Vitamins', { good: 'up' }),
    make('tick', 'magenta', '❤️‍🔥', 'Sex'),
  ]],
  ['Moving', [
    make('timer', 'orange', '🚴', 'Cycling', { good: 'up', words: ['cycled', 'biked'] }),
    make('timer', 'blue', '🏊', 'Swimming', { good: 'up', words: ['swam', 'swim'] }),
    make('timer', 'violet', '🧎', 'Yoga', { good: 'up' }),
    make('timer', 'aqua', '🤸', 'Stretching', { good: 'up', words: ['stretched'] }),
    make('timer', 'green', '🥾', 'Hike', { good: 'up', words: ['hiked', 'hiking'] }),
    make('timer', 'magenta', '💃', 'Dancing', { good: 'up', words: ['danced'] }),
    make('timer', 'green', '⚽', 'Sport', { good: 'up' }),
    make('value', 'green', '👟', 'Steps', { max: 20_000, step: 500, good: 'up' }),
    make('value', 'red', '💪', 'Push-ups', { max: 100, step: 5, good: 'up', words: ['pushups', 'push-ups'] }),
    make('timer', 'yellow', '🧱', 'Plank', { good: 'up' }),
    make('value', 'orange', '🪜', 'Floors', { max: 50, good: 'up' }),
    make('timer', 'green', '🌳', 'Outside', { good: 'up' }),
  ]],
  ['Food and drink', [
    make('value', 'orange', '🍽️', 'Calories', { unit: 'kcal', max: 1500, step: 50, words: ['kcal'] }),
    make('value', 'red', '🥩', 'Protein', { unit: 'g', max: 100, step: 5 }),
    make('tick', 'green', '🥦', 'Vegetables', { good: 'up' }),
    make('tick', 'red', '🍎', 'Fruit', { good: 'up' }),
    make('tick', 'magenta', '🍫', 'Sweets', { good: 'down', words: ['chocolate', 'candy'] }),
    make('tick', 'red', '🍔', 'Fast food', { good: 'down' }),
    make('tick', 'blue', '🥤', 'Soft drink', { good: 'down', words: ['soda', 'coke'] }),
    make('text', 'yellow', '🍳', 'Breakfast'),
    make('text', 'yellow', '🥗', 'Lunch'),
    make('text', 'yellow', '🍲', 'Dinner'),
    make('timer', 'violet', '⏲️', 'Fasting', { words: ['fasted'] }),
    make('range', 'orange', '😋', 'Hunger', { ...ten('Full', 'Starving'), words: ['hungry'] }),
  ]],
  ['Habits', [
    make('tick', 'red', '🚬', 'Cigarette', { good: 'down', words: ['smoked', 'cigarettes'] }),
    make('tick', 'aqua', '💨', 'Vape', { good: 'down', words: ['vaped'] }),
    make('tick', 'yellow', '💅', 'Nail biting', { good: 'down' }),
    make('timer', 'red', '📲', 'Social media', { good: 'down', words: ['scrolled', 'scrolling'] }),
    make('timer', 'violet', '🎮', 'Gaming', { words: ['gamed'] }),
    make('timer', 'blue', '📺', 'Television', { words: ['watched', 'tv'] }),
    make('yesno', 'green', '🛏️', 'Made the bed', { good: 'up' }),
    make('tick', 'orange', '🤐', 'Swearing', { good: 'down' }),
  ]],
  ['Days', [
    make('timer', 'blue', '💼', 'Work', { words: ['worked', 'working'] }),
    make('timer', 'green', '🎓', 'Studying', { good: 'up', words: ['studied', 'study'] }),
    make('timer', 'orange', '🚆', 'Commute', { good: 'down', words: ['commuted', 'commuting'] }),
    make('timer', 'aqua', '🧹', 'Cleaning', { words: ['cleaned'] }),
    make('timer', 'yellow', '🍜', 'Cooking', { words: ['cooked'] }),
    make('timer', 'violet', '🎸', 'Practice', { good: 'up', words: ['practised', 'practiced'] }),
    make('timer', 'magenta', '🎨', 'Making things', { good: 'up' }),
    make('timer', 'red', '👨‍👩‍👧', 'Family time', { good: 'up' }),
    make('timer', 'yellow', '🌬️', 'Breathing', { aim: { ms: [2 * MIN, 5 * MIN], then: 'stop' }, good: 'up' }),
    make('range', 'yellow', '📈', 'Productive', { minLabel: 'Nothing done', maxLabel: 'Everything', good: 'up' }),
    make('choice', 'blue', '🌦️', 'Weather', { picks: ['sunny', 'cloudy', 'rain', 'snow', 'storm'] }),
    make('tick', 'green', '🪴', 'Watered the plants'),
    make('tick', 'orange', '🐕', 'Walked the dog'),
    make('tick', 'blue', '📞', 'Called someone', { good: 'up' }),
  ]],
  ['Money and things', [
    make('value', 'green', '💸', 'Spent', { max: 200, step: 1, good: 'down' }),
    make('value', 'green', '💰', 'Earned', { max: 1000, step: 10, good: 'up' }),
    make('value', 'aqua', '🏦', 'Balance', { max: 10_000, step: 10, math: 'last' }),
    make('value', 'red', '⛽', 'Fuel', { unit: 'l', max: 80, step: 0.5, words: ['refuelled'] }),
    make('tick', 'orange', '🔧', 'Repair'),
  ]],
]

/** All of them, with those that are in a set as well. Each tag once. */
export const singles: { name: string; list: Def[] }[] = [
  ...OWN.map(([name, list]) => ({ name: t(name), list })),
  { name: t('From the sets above'), list: [...MORE, ...packs.flatMap((p) => p.trackers)].filter((a, i, all) => all.findIndex((x) => x.tag === a.tag) === i && !a.tag.includes('.') && !OWN.some(([, l]) => l.some((x) => x.tag === a.tag))) },
]
export const findSingles = (q: string) => {
  const w = q.trim().toLowerCase()
  return singles.map((s) => ({ ...s, list: s.list.filter((t) => !w || [t.label.toLowerCase(), ...(t.words ?? [])].some((x) => x.includes(w)) || s.name.toLowerCase() === w) })).filter((s) => s.list.length)
}
