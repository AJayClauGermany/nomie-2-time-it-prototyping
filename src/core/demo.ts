import type { Note, Span } from './types'
import { addDays, dayBegins, dayOf, HOUR, MIN, offsetAt, weekday } from './time'
import { seeded } from './stats'
import { token } from './text'

/**
 * Made-up weeks with known truths in them, so that insights can be checked against what is really there:
 *
 * - planted: coffee after 14:00 shortens the next night by about 50 minutes
 * - planted: more sleep lifts mood; walking lifts mood
 * - planted: workouts slow down over their sets; energy rises during a workout
 * - planted: weekends mean longer nights
 * - planted: a week of holiday lowers stress by about 3
 * - planted: two more coffees a day in Rome
 * - nothing: `vitamin` is a coin toss and must never show up as connected. Neither should the days with visitors
 */
export function demo(days: number, now: number, seed = 7): { notes: Omit<Note, 'id'>[]; spans: (Omit<Span, 'id'> & { notes: Omit<Note, 'id' | 'span'>[] })[] } {
  const random = seeded(seed)
  const gauss = () => Math.sqrt(-2 * Math.log(random() || 1e-9)) * Math.cos(2 * Math.PI * random())
  const pick = <T>(x: T[]) => x[Math.floor(random() * x.length)]
  const notes: Omit<Note, 'id'>[] = []
  const spans: (Omit<Span, 'id'> & { notes: Omit<Note, 'id' | 'span'>[] })[] = []
  const at = (ms: number) => ({ at: Math.round(ms), off: offsetAt(ms) })
  const say = (ms: number, text: string) => {
    if (ms < now) notes.push({ ...at(ms), text })
  }
  const today = dayOf(now)
  let lateCoffee = false
  let weight = 40

  for (let i = days; i >= 0; i--) {
    const day = addDays(today, -i)
    const start = dayBegins(day, 0)
    const wd = weekday(day)
    const weekend = wd === 0 || wd === 6
    const rest = wd === 6 || wd === 0
    const holiday = i % 42 >= 14 && i % 42 <= 20
    if (i % 42 === 20) say(start + 9 * HOUR, `Finally +holiday(7 days ${i % 84 === 20 ? 'to @niagara_falls' : 'in @rome with @grandma'})`)
    if (i % 30 === 2) say(start + 17 * HOUR, 'The house is full +visitors(3 days with @mum and @dad)')

    // The night that ends on this day.
    const hours = 7.4 + (rest ? 0.9 : 0) - (lateCoffee ? 0.85 : 0) + gauss() * 0.55
    const wake = start + (rest ? 8.2 : 6.9) * HOUR + gauss() * 18 * MIN
    const bed = wake - hours * HOUR
    if (wake < now) {
      const marks: Omit<Note, 'id' | 'span'>[] = []
      const wakings = random() < 0.35 ? 1 + Math.floor(random() * 2) : 0
      for (let k = 0; k < wakings; k++) marks.push({ ...at(bed + (0.25 + random() * 0.6) * (wake - bed)), text: '#woke', mark: 'lap' })
      const rested = Math.max(1, Math.min(5, Math.round(3 + (hours - 7.3) * 1.1 - wakings * 0.5 + gauss() * 0.5)))
      marks.push({ ...at(wake), text: `#rested(${rested})`, mark: 'end' })
      spans.push({ tag: 'sleep', start: Math.round(bed), off: offsetAt(bed), end: Math.round(wake), endOff: offsetAt(wake), notes: marks })
      if (random() < 0.3) say(wake + (3 + random() * 15) * MIN, `#dream ${pick(['Back at school, but it was a train', 'Flying over the harbour again', 'Missed a boat, found a cat', 'An exam in a language I do not speak', 'My grandmother’s kitchen, every chair a different height'])}`)
    }

    // Read off, without chance: a little less every week, and further by car on holiday.
    if (i % 3) say(wake + 6 * MIN, `#body_weight(${(71.5 + i * 0.012 + Math.sin(i * 2.7) * 0.35).toFixed(1)})`)
    if (i % 5 === 0) say(start + 19.5 * HOUR, `#odometer(${48_210 + (days - i) * 23 + Math.floor((days - i) / 42) * 640})`)

    const cups = Math.max(0, Math.round(1.6 + gauss() * 0.7))
    for (let k = 0; k < cups; k++) say(start + (8 + k * 2 + random()) * HOUR, '#coffee')
    if (i % 84 >= 56 && i % 84 <= 62) for (const h of [10.4, 13.2]) say(start + h * HOUR, '#coffee')
    lateCoffee = random() < 0.35
    if (lateCoffee) say(start + (14.6 + random() * 2.5) * HOUR, '#coffee(1) #late_coffee')

    if (!weekend) {
      let t = start + 9 * HOUR + random() * 25 * MIN
      for (const [tag, len] of [['focus', 95], ['meetings', 50], ['admin', 35], ['focus', 80], ['meetings', 40], ['focus', 60]] as const) {
        const ms = Math.max(10, len + gauss() * 18) * MIN
        const end = t + ms
        if (end < now) {
          spans.push({
            tag, start: Math.round(t), off: offsetAt(t), end: Math.round(end), endOff: offsetAt(end),
            notes: tag === 'focus' ? [{ ...at(end), text: `#went_well(${Math.max(1, Math.min(5, Math.round(3.4 + gauss() * 0.9)))})`, mark: 'end' }] : [],
          })
        }
        t = end + (random() < 0.3 ? 50 : 4) * MIN
      }
    }

    const walked = random() < 0.45
    if (walked) say(start + 18.2 * HOUR + random() * HOUR, `Walk ${pick(['by the river', 'with @sam', 'to the shop', 'in the rain'])} #walked`)
    else if (random() < 0.7) say(start + 21 * HOUR, '#walked(0)')

    if ([1, 3, 6].includes(wd) && random() < 0.85) {
      const t = start + 17 * HOUR + gauss() * 20 * MIN
      const before = 2 + Math.floor(random() * 2)
      const marks: Omit<Note, 'id' | 'span'>[] = [{ ...at(t), text: `${token('plan', pick(['push', 'pull', 'legs']))} #energy(${before})`, mark: 'start' }]
      let m = t + 6 * MIN
      weight += random() * 0.6
      const sets = 4 + Math.floor(random() * 2)
      for (let k = 0; k < sets; k++) {
        m += (2.4 + k * 0.35 + gauss() * 0.2) * MIN
        marks.push({ ...at(m), text: `#reps(${Math.max(4, 12 - k - Math.floor(random() * 2))}) #weight(${Math.round(weight / 2.5) * 2.5}kg)`, mark: 'lap' })
      }
      const end = m + 5 * MIN
      marks.push({ ...at(end), text: `#effort(${6 + Math.floor(random() * 4)}) #energy(${Math.min(5, before + (random() < 0.8 ? 1 : 0))})`, mark: 'end' })
      if (end < now) spans.push({ tag: 'workout', start: Math.round(t), off: offsetAt(t), end: Math.round(end), endOff: offsetAt(end), notes: marks })
    }

    if (random() < 0.5) say(start + 9.2 * HOUR, '#vitamin')
    const mood = Math.max(1, Math.min(5, Math.round(3 + (hours - 7.4) * 0.65 + (walked ? 0.75 : -0.3) + gauss() * 0.6)))
    const stress = Math.max(0, Math.min(10, Math.round((weekend ? 3 : 5) - (mood - 3) - (holiday ? 3 : 0) + gauss() * 1.4)))
    say(start + 21.3 * HOUR + random() * 30 * MIN, `#mood(${mood}) #stress(${stress}) #water(${Math.max(1, Math.round(5 + gauss() * 1.6))})`)
    if (random() < 0.12) say(start + 20 * HOUR, pick(['Dinner with @maya and @leo +friends', 'Long call with @mum', 'Read on the balcony until it got dark', 'Finally fixed the bike']))
  }
  return { notes, spans }
}
