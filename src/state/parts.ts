import type { IconName } from '../ui/Icon.svelte'
import { store } from './store.svelte'

/** What is under More. `words`: what else someone might call it when looking for it. */
export const PARTS: { id: string; name: string; about: string; icon: IconName; words?: string }[] = [
  { id: 'devices', name: 'Devices', about: 'Phone and laptop, in step and in private', icon: 'share', words: 'sync pair relay encrypted' },
  { id: 'alerts', name: 'Alerts', about: 'When a countdown is up or something runs too long', icon: 'bell', words: 'notifications reminders sound' },
  { id: 'sorting', name: 'Just talk', about: 'Speak freely, and it is sorted on this device', icon: 'mic', words: 'voice speech model' },
  { id: 'nouns', name: 'People, places, things', about: 'A card for each @ in your notes', icon: 'people', words: 'contacts' },
  { id: 'contexts', name: 'What is going on', about: 'Travelling, ill, exams: days that belong together', icon: 'days', words: 'contexts holiday' },
  { id: 'todos', name: 'To do', about: 'Every [ ] in your notes, in one list', icon: 'check', words: 'todos tasks' },
  { id: 'data', name: 'Your data', about: 'Take it out, bring it in, keep a copy', icon: 'out', words: 'backup export import csv json markdown' },
  { id: 'deleted', name: 'Deleted', about: 'Bring back what was deleted in the last 30 days', icon: 'trash', words: 'trash bin restore undelete recover' },
  { id: 'nomie', name: 'From Nomie', about: 'Bring your years with you, and try it first', icon: 'clock', words: 'import' },
  { id: 'templates', name: 'Templates', about: 'Share what you track, or begin with what others do', icon: 'plus', words: 'library' },
  { id: 'plugins', name: 'Plugins', about: 'Small programs by others, safely locked in', icon: 'plus', words: 'extensions code' },
  { id: 'assistants', name: 'Assistants', about: 'Off. AI that sees only what you allow', icon: 'pen', words: 'agent ai' },
  { id: 'permissions', name: 'Permissions', about: 'Camera, microphone, location: what is allowed, and switches', icon: 'lock' },
  { id: 'settings', name: 'Settings', about: 'Text, units, start of the day, lock', icon: 'gear', words: 'preferences pin font size week sunday monday metric imperial dark light colours 12-hour clock language goals dashboards streaks name of this device' },
]
/** Each of these is only there for those who turned it on. */
export const extras = () =>
  (([['goals', 'Goals', 'What you want to reach', 'check'], ['dashboards', 'Dashboards', 'Pages that you put together', 'insights'], ['streaks', 'Streaks and awards', 'Days in a row', 'lap']] as const).filter(([id]) => store.settings[id]))
