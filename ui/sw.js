import { local, drain, pending } from './queue'
const cacheName = 'tiltich-BUILD_ID'
const shell = [
  '/',
  '/app.js',
  '/app.css',
  '/farm.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/app.webmanifest',
  '/dm-sans-latin-wght-normal.woff2',
  '/instrument-sans.woff2',
]
self.addEventListener('install', (e) =>
  e.waitUntil(
    caches
      .open(cacheName)
      .then((c) => c.addAll(shell))
      .then(() => self.skipWaiting()),
  ),
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith('tiltich-') && k !== cacheName) await caches.delete(k)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (url.origin === location.origin && shell.includes(url.pathname))
    e.respondWith(
      caches.open(cacheName).then(async (c) => (await c.match(url.pathname)) || fetch(e.request)),
    )
})
self.addEventListener('sync', (event) => {
  if (event.tag !== 'tiltich-outbox') return
  event.waitUntil(
    (async () => {
      const state = await local('state')
      if (!state || state.expires <= Date.now() || !(await pending(state)).length) return
      try {
        await drain(state)
      } catch (e) {
        if (e.status !== 401 && e.status !== 403) throw e
      } finally {
        for (const page of await self.clients.matchAll({ type: 'window' })) page.postMessage('tiltich:sync')
      }
    })(),
  )
})
