import type { Component } from 'svelte'
import type { Tracker, TrackerType } from '../core/types'
import Battery from './Battery.svelte'
import Beat from './Beat.svelte'
import Chips from './Chips.svelte'
import Duration from './Duration.svelte'
import Faces from './Faces.svelte'
import Glass from './Glass.svelte'
import Keypad from './Keypad.svelte'
import Scale from './Scale.svelte'
import Select from './Select.svelte'
import type { InputProps } from './shared'
import { bounds } from './shared'
import Slider from './Slider.svelte'
import Stepper from './Stepper.svelte'
import Tally from './Tally.svelte'
import Tape from './Tape.svelte'
import Thermo from './Thermo.svelte'
import Weather from './Weather.svelte'
import Words from './Words.svelte'
import YesNo from './YesNo.svelte'

export interface Control {
  id: string
  name: string
  view: Component<InputProps>
  for: TrackerType[]
  /** What it is good at, and where it stops. */
  idea: string
}

/** Every way to ask for a value. A tracker only names one, so changing it never touches the data. */
export const controls: Control[] = [
  { id: 'slider', name: 'Slider', view: Slider, for: ['range', 'value'], idea: 'Native and familiar. Fiddly when the scale is long' },
  { id: 'faces', name: 'Faces', view: Faces, for: ['range'], idea: 'Fastest for moods. Five steps at most' },
  { id: 'scale', name: 'Number row', view: Scale, for: ['range'], idea: 'One tap, exact. Up to about ten steps on a phone' },
  { id: 'battery', name: 'Battery', view: Battery, for: ['range'], idea: 'Says “how much is left” without reading' },
  { id: 'thermo', name: 'Thermometer', view: Thermo, for: ['range', 'value'], idea: 'For strength: effort, pain, heat' },
  { id: 'weather', name: 'Weather', view: Weather, for: ['range'], idea: 'For feelings a number does not fit' },
  { id: 'stepper', name: 'Plus and minus', view: Stepper, for: ['value', 'range', 'tick'], idea: 'Starts at your usual value, so most answers are one tap' },
  { id: 'tape', name: 'Ruler', view: Tape, for: ['value', 'range'], idea: 'Long scales such as weight. Uses the browser’s own scrolling' },
  { id: 'keypad', name: 'Keys', view: Keypad, for: ['value'], idea: 'When you know the number already' },
  { id: 'glass', name: 'Glasses', view: Glass, for: ['value', 'tick'], idea: 'Small counts you can see. Up to twelve' },
  { id: 'tally', name: 'Tally marks', view: Tally, for: ['tick', 'value'], idea: 'Counting while it happens' },
  { id: 'beat', name: 'Tap the beat', view: Beat, for: ['value'], idea: 'Pulse and cadence, with no sensor' },
  { id: 'duration', name: 'Hours and minutes', view: Duration, for: ['timer'], idea: 'For what was not measured. Five minutes at a time, or typed' },
  { id: 'yesno', name: 'Yes or no', view: YesNo, for: ['yesno'], idea: 'A “no” is an answer too, and differs from silence' },
  { id: 'chips', name: 'Chips', view: Chips, for: ['choice'], idea: 'All choices visible. Up to about eight' },
  { id: 'select', name: 'Menu', view: Select, for: ['choice'], idea: 'For long lists. Uses the phone’s own picker' },
  { id: 'words', name: 'Words', view: Words, for: ['text'], idea: 'Free text, or the keyboard’s dictation' },
]

const byId = new Map(controls.map((c) => [c.id, c]))
export const fitting = (t: Tracker) => controls.filter((c) => c.for.includes(t.type))

export function controlFor(t: Tracker): Control {
  const chosen = t.input ? byId.get(t.input) : undefined
  // A menu can only take one.
  if (chosen?.for.includes(t.type) && !(t.many && chosen.id === 'select')) return chosen
  const b = bounds(t)
  const id = { yesno: 'yesno', choice: (t.picks?.length ?? 0) > 8 && !t.many ? 'select' : 'chips', text: 'words', tick: 'stepper', value: 'stepper', range: (b.max - b.min) / b.step <= 10 ? 'scale' : 'slider', timer: 'duration', form: 'words' }[t.type]
  return byId.get(id)!
}
