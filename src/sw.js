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
