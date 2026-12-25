import { describe, expect, it } from 'vitest'
import { suggest } from '../../src/core/suggest'
import { trackers } from './made-up'

const say = (text: string) => suggest(text, trackers).map((s) => s.token)

describe('what people say', () => {
  it.each([
    ['I slept seven hours', ['#sleep(7:00:00)']],
    ['Slept badly, about 6 hours, two coffees and felt great', ['#sleep(6:00:00)', '#coffee(2)', '#mood(5)']],
    ['slept for seven and a half hours and felt great', ['#sleep(7:30:00)', '#mood(5)']],
    ['Slept 6 hours 20 minutes, two coffees, mood was a four', ['#sleep(6:20:00)', '#coffee(2)', '#mood(4)']],
    ['had a coffee', ['#coffee(1)']],
    ['three glasses of water and stress is seven', ['#water(3)', '#stress(7)']],
    ['I went for a walk, then half an hour of focus', ['#walked(1)', '#focus(0:30:00)']],
    ['did not walk today', ['#walked(0)']],
    ['no coffee today', []],
    ['very stressed, but energy was low', ['#stress(10)', '#energy(2)']],
    ['workout for forty-five minutes', ['#workout(0:45:00)']],
    ['stress level 3 out of 10', ['#stress(3)']],
    ['Feeling not great', ['#mood(2)']],
    ['the coffeehouse was closed', []],
    ['meeting about the workout plan', []],
    ['an hour and a half of admin', ['#admin(1:30:00)']],
    ['twenty five minutes of meetings', ['#meetings(0:25:00)']],
    ['I dreamt I was a train', ['#dream']],
    ['weight 62.5', ['#weight(62.5)']],
  ])('“%s”', (text, want) => expect(say(text)).toEqual(want))

  it('leaves out what is already written as a tracker', () => {
    expect(say('#coffee(2) two coffees and mood was 3')).toEqual(['#mood(3)'])
  })
  it('says which words it used', () => {
    const text = 'Fine day. Mood was a four.'
    const [s] = suggest(text, trackers)
    expect(text.slice(s.from, s.to)).toBe('Mood was a four')
  })
})
