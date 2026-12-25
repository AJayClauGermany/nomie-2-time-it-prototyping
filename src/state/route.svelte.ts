/** Where in the app we are: `#/days/2026-05-01`. Plain links work, and so does the back button. */
class Route {
  parts = $state.raw<string[]>(read())
  query = $state.raw<URLSearchParams>(new URLSearchParams())
  constructor() {
    if (typeof window === 'undefined') return
    addEventListener('hashchange', () => {
      this.parts = read()
      this.query = new URLSearchParams(location.hash.split('?')[1] ?? '')
      scrollTo(0, 0)
    })
    this.query = new URLSearchParams(location.hash.split('?')[1] ?? '')
  }
  get screen() {
    return this.parts[0] || 'now'
  }
}
function read() {
  return typeof location === 'undefined' ? [] : location.hash.replace(/^#\/?/, '').split('?')[0].split('/').map(decodeURIComponent)
}
export const route = new Route()
export const go = (path: string) => {
  location.hash = `#/${path}`
}
