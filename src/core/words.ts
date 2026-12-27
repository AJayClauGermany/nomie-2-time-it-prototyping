import type { Tracker } from './types'

/**
 * Other words for things many people track, so nobody has to fill in a list before talking works. A tracker takes them
 * over if its tag, its name or one of its own words is a key here. What is not here, the model may still find.
 *
 * `levels` are words that already say how much, as a share of the scale.
 */
interface Known {
  words: string[]
  levels?: Record<string, number>
  /** Something people drink, eat or take, but also buy, spill and like. */
  taken?: true
}

const KNOWN: Record<string, Known> = {
  sleep: { words: ['slept', 'asleep', 'sleeping', 'nap', 'napped', 'went to bed', 'go to bed', 'gone to bed', 'in bed by', 'in bed at', 'got to bed', 'fell asleep', 'went to sleep', 'dozed', 'passed out'] },
  rested: {
    words: ['well rested', 'refreshed'],
    levels: { drained: 0, exhausted: 0, wrecked: 0, wiped: 0, 'worn out': 0, groggy: 0.25, tired: 0.25, sleepy: 0.25, refreshed: 1, rested: 0.75, 'slept great': 1, 'slept well': 0.75, 'slept badly': 0.1, 'slept terribly': 0, 'slept poorly': 0.2, 'slept like a baby': 1 },
  },
  energy: { words: ['energetic'], levels: { drained: 0, exhausted: 0, wiped: 0, 'worn out': 0, 'burnt out': 0, tired: 0.25, sluggish: 0.25, energetic: 0.75, energized: 0.75, energised: 0.75, wired: 1, buzzing: 1 } },
  mood: {
    words: ['feel', 'feeling', 'felt', 'spirits'],
    levels: { miserable: 0, depressed: 0, sad: 0.25, grumpy: 0.25, upset: 0.25, meh: 0.5, happy: 0.9, cheerful: 0.9, ecstatic: 1 },
  },
  stress: { words: ['stressed', 'stressful'], levels: { overwhelmed: 0.9, anxious: 0.6, stressed: 0.75, stressful: 0.75, nervous: 0.6, relaxed: 0.1, calm: 0.1 } },
  coffee: { taken: true, words: ['coffees', 'espresso', 'latte', 'cappuccino', 'americano', 'flat white', 'macchiato', 'cortado', 'mocha', 'cold brew', 'filter coffee'] },
  tea: { taken: true, words: ['teas', 'matcha', 'chai', 'earl grey', 'green tea'] },
  beer: { taken: true, words: ['beers', 'lager', 'ale', 'ipa', 'pint'] },
  alcohol: { taken: true, words: ['beer', 'wine', 'cocktail', 'whisky', 'whiskey', 'gin', 'drinks'] },
  water: { taken: true, words: ['glasses of water', 'glass of water', 'bottle of water'] },
  workout: { words: ['worked out', 'working out', 'gym', 'exercise', 'exercised', 'trained', 'training', 'lifted', 'lifting', 'crossfit'] },
  walk: { words: ['walked', 'walking', 'stroll', 'hike', 'hiked'] },
  walked: { words: ['walk', 'walking', 'stroll', 'hike', 'hiked'] },
  run: { words: ['ran', 'running', 'jog', 'jogged', 'jogging'] },
  weight: { words: ['weigh', 'weighed', 'weighing'] },
  reps: { words: ['rep', 'repetitions'] },
  effort: { words: ['exertion'] },
  focus: { words: ['focused', 'focussed', 'deep work', 'concentrated'] },
  meetings: { words: ['meeting', 'call with', 'on a call', 'standup', 'one on one'] },
  admin: { words: ['email', 'emails', 'paperwork', 'inbox'] },
  break: { words: ['breaks', 'pause'] },
  round: { words: ['pomodoro', 'pomodoros'] },
  dream: { words: ['dreamt', 'dreamed', 'dreams', 'nightmare', 'nightmares'] },
  woke: { words: ['woke up', 'woken up', 'waking up'] },
  screen: { words: ['on my phone', 'phone in bed', 'scrolling in bed', 'on the phone in bed'] },
  went_well: { words: ['went well', 'went great', 'went badly', 'went okay', 'went fine', 'went poorly', 'went terribly', 'went really', 'went good', 'went ok', 'went very', 'went so', 'went pretty', 'went amazing'] },
  meditation: { words: ['meditated', 'meditate', 'meditating', 'mindfulness'] },
  reading: { words: ['read a', 'read my', 'reading', 'read for'] },
  headache: { words: ['headaches', 'migraine', 'head hurts'] },
  meds: { taken: true, words: ['medication', 'medicine', 'pill', 'pills', 'ibuprofen', 'paracetamol', 'aspirin'] },
  grounds: { words: ['ground coffee', 'coffee grounds'] },
}
/** These are things people eat or do at a time of day, so the word alone says enough. */
export const MEALS = new Set(['breakfast', 'brunch', 'lunch', 'dinner', 'supper', 'snack'])

const plain = (s: string) => s.toLowerCase().replaceAll('_', ' ').replace(/[’]/g, "'").trim()

export interface Names {
  names: string[]
  taken: boolean
  levels: Record<string, number>
}
/** Everything a person may call a tracker. */
export function namesOf(t: Tracker): Names {
  const own = [t.label, t.tag.split('.').at(-1)!, ...(t.words ?? [])].map(plain).filter((w) => w.length > 1)
  const more = [...new Set(own)].flatMap((w) => (Object.hasOwn(KNOWN, w) ? [KNOWN[w]] : [])).concat(Object.hasOwn(KNOWN, t.tag) ? [KNOWN[t.tag]] : [])
  return {
    taken: more.some((k) => k.taken),
    names: [...new Set([...own, ...more.flatMap((k) => k.words)])],
    levels: t.type === 'range' ? Object.assign({}, ...more.map((k) => k.levels ?? {})) : {},
  }
}
/** Whether there is a list of words for it, so that nobody has to guess. */
export const isCommon = (t: Tracker) => [t.tag, ...[t.label, t.tag.split('.').at(-1)!].map(plain)].some((w) => Object.hasOwn(KNOWN, w))
