import { load, save } from './local'

/** Addresses the person has allowed. index.html puts them into the content policy before anything else runs. */
export const hosts = () => load<string[]>('hosts', [])
export const isAllowed = (url: string) => {
  const { origin } = new URL(url)
  return origin === location.origin || hosts().includes(origin)
}
/** Takes effect with the next page load, because a page cannot widen its own policy. */
export const allow = (url: string) => save('hosts', [...new Set([...hosts(), new URL(url).origin])])
export const disallow = (origin: string) => save('hosts', hosts().filter((h) => h !== origin))
