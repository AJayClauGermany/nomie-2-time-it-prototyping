import './app.css'
import { guess, speak, type Lang } from './lang/lang'
import { load } from './platform/local'

const words: Record<Exclude<Lang, 'en'>, () => Promise<{ default: Record<string, string> }>> = { de: () => import('./lang/de.json'), it: () => import('./lang/it.json'), zh: () => import('./lang/zh.json') }
const to = load<Lang | undefined>('lang', undefined) ?? guess(navigator.languages)
// English needs nothing, and is there if the others cannot be fetched.
speak(to, to === 'en' ? undefined : await words[to]?.().then((x) => x.default, () => undefined), navigator.languages)
document.documentElement.lang = to
// Only now, since much of the app reads its texts while it loads.
await import('./begin')
