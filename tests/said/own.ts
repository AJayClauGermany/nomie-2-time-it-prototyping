import type { Tracker } from '../../src/core/types'
/** What someone might add by hand: a name, and nothing about how people talk about it. */
const own: [string, string, Tracker['type'], Partial<Tracker>?][] = [
  ['guitar', 'Guitar', 'timer'], ['headache', 'Headache', 'tick'], ['alcohol', 'Alcohol', 'tick'], ['reading', 'Reading', 'value', { unit: 'pages' }], ['chores', 'Chores', 'tick'],
  ['meditation', 'Meditation', 'timer'], ['family', 'Family', 'tick'], ['vitamins', 'Vitamins', 'yesno'], ['journal', 'Journal', 'yesno'], ['spent', 'Money spent', 'value', { unit: '€' }], ['floss', 'Floss', 'yesno'],
]
const too: typeof own = [
  ['smoking', 'Smoking', 'tick'], ['gardening', 'Gardening', 'timer'], ['back_pain', 'Back pain', 'tick'], ['games', 'Video games', 'timer'], ['spanish', 'Learning Spanish', 'timer'], ['sweets', 'Sweets', 'tick'], ['cooking', 'Cooking', 'tick'],
  ['dog', 'Dog walk', 'tick'], ['social', 'Social media', 'timer'], ['commute', 'Commute', 'timer'], ['nausea', 'Nausea', 'tick'], ['gratitude', 'Gratitude', 'text'], ['skincare', 'Skincare', 'yesno'],
]
const make = (list: typeof own): Tracker[] => list.map(([tag, label, type, more]) => ({ id: tag, tag, label, type, emoji: '•', colour: 'blue', ...more }))
export const ownTrackers = make(own)
export const ownTooTrackers = make(too)
