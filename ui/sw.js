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
const expectedShell = { '/app.js': 'APP_JS_SHA256', '/app.css': 'APP_CSS_SHA256' }
// Do not activate a new cached shell until the exact release assets are available.
// During propagation a stale response must not replace the previously working shell.
async function installShell() {
  const cache = await caches.open(cacheName)
  try {
    await cache.addAll(shell)
    for (const [path, expected] of Object.entries(expectedShell)) {
      const response = await cache.match(path)
      if (!response) throw new Error('Missing release asset')
      const hash = await crypto.subtle.digest('SHA-256', await response.arrayBuffer())
      const actual = Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
      if (actual !== expected) throw new Error('Release assets are still updating')
    }
    await self.skipWaiting()
  } catch (error) {
    await caches.delete(cacheName)
    throw error
  }
}
self.addEventListener('install', (e) => e.waitUntil(installShell()))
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
