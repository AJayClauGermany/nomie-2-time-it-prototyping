import { cue } from '../inputs/feedback.svelte'
import { token } from '../core/text'
import { MIN } from '../core/time'
import { aimIn, runningOf, write } from './actions'
import { begin, finish } from './asks.svelte'
import { asksMore } from './log'
import { store } from './store.svelte'
import { say } from './toast.svelte'
import { ui } from '../ui/ui.svelte'

/**
 * `#/do/more/<timer>` and `#/do/end/<timer>` are the buttons on notifications.
 *
 * `#/do/start/sleep`, for home screen shortcuts, NFC tags and the Shortcuts app. Any page can link here, so it only
 * does what one tap undoes, and text is put into the composer instead of being saved.
 */
export function follow(parts: string[], query: URLSearchParams) {
  const [, verb, tag = ''] = parts
  const t = store.ix.def(tag)
  const running = t && runningOf(tag)
  // By its id, because by the time someone taps, another one may be running.
  const span = store.running.find((s) => s.id === tag)
  if (verb === 'more' || verb === 'end') {
    if (!span) say('That one has stopped already')
    else if (verb === 'more') {
      aimIn(span, 5 * MIN)
      say('Five more minutes')
    } else finish(span)
  } else if (verb === 'note') ui.draft = query.get('text') ?? ''
  else if (!t) say(tag ? `There is no #${tag} here` : 'This link does nothing')
  else if (verb === 'log') {
    if (asksMore(t)) ui.show({ kind: 'log', tag })
    else if (t.type === 'tick') write(token(tag))
    else ui.show({ kind: 'ask', tags: t.type === 'form' ? (t.items ?? []) : [tag], title: t.label, ...(t.type === 'form' ? { card: tag } : {}) })
  } else if (t.type !== 'timer') say(`${t.label} is not a stopwatch`)
  else if (verb === 'stop' || (verb === 'toggle' && running)) {
    if (running) finish(running)
    else say(`${t.label} is not running`)
  } else if (verb === 'start' || verb === 'toggle') begin(tag)
  cue('done')
}

/** What another app shared with this one, on devices that offer it. */
export function shared() {
  const q = new URLSearchParams(location.search)
  const text = ['title', 'text', 'url'].map((k) => q.get(k)).filter(Boolean).join('\n')
  if (!text) return
  ui.draft = text
  history.replaceState(null, '', location.pathname + (q.has('x') ? `?x=${q.get('x')}` : '') + '#/now')
}
