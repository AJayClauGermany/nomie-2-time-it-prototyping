/* Filled in by vite.config.ts: every file of this version, and a name that changes with any of them. */
const FILES = self.__FILES__
const CACHE = `time-it-${self.__VERSION__}`

self.addEventListener('install', (e) => {
  // Past the browser's cache, which on GitHub Pages holds on to files for ten minutes.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith('time-it-') && k !== CACHE) await caches.delete(k)
      await self.clients.claim()
    })(),
  )
})
// A new version waits until the person says so, so nothing changes in the middle of a workout.
self.addEventListener('message', (e) => {
  if (e.data === 'now') void self.skipWaiting()
})
// A countdown that is up, posted by the person's own relay. Safari can show it without waking this.
self.addEventListener('push', (e) => {
  let n
  try {
    n = e.data.json().notification
  } catch {
    // Browsers insist that something is shown.
  }
  const { title = 'Time It', navigate = './', actions = [], ...more } = n ?? {}
  const links = Object.fromEntries(actions.map((a) => [a.action, a.navigate]))
  e.waitUntil(self.registration.showNotification(title, { ...more, icon: './icon-192.png', badge: './icon-192.png', actions: actions.map(({ action, title }) => ({ action, title })), data: { navigate, links } }))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const { navigate = './', links = {} } = e.notification.data ?? {}
  const to = new URL(links[e.action] ?? navigate, self.registration.scope)
  if (to.origin !== location.origin) return
  e.waitUntil(
    (async () => {
      const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find((c) => c.url.startsWith(self.registration.scope))
      if (!open) return self.clients.openWindow(to.href)
      open.postMessage({ go: to.hash })
      return open.focus()
    })(),
  )
})
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return
  // The relay of a self-hosted copy lives beside the app and is never cached.
  if (url.pathname.includes('/relay/')) return
  const page = e.request.mode === 'navigate' && !/\.\w+$/.test(url.pathname)
  e.respondWith(
    caches.open(CACHE).then(async (c) => (await c.match(page ? './' : e.request, { ignoreSearch: true, ignoreVary: true })) ?? fetch(e.request)),
  )
})
