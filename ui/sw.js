import { local, drain, pending } from './queue'
const cacheName = 'tiltich-BUILD_ID'
const shell = [
  '/',
  '/app.js',
  '/v18-chunks',
  '/tiltich-login-farm.webp',
  '/notification-chime.wav',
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
      .then(async (c) => {
        try {
          await c.addAll(shell)
          for (const [file, expected] of Object.entries(SHELL_INTEGRITY)) {
            const item = await c.match(file)
            if (!item) throw Error('Missing release file')
            const digest = await crypto.subtle.digest('SHA-256', await item.arrayBuffer())
            if (Array.from(new Uint8Array(digest), v=>v.toString(16).padStart(2,'0')).join('') !== expected)
              throw Error('Release files are still updating')
          }
        } catch (error) { await caches.delete(cacheName); throw error }
      })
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
  if (url.origin !== location.origin || e.request.method !== 'GET') return
  if (shell.includes(url.pathname)) {
    e.respondWith(
      caches.open(cacheName).then(async (c) => (await c.match(url.pathname)) || fetch(e.request)),
    )
  } else if (/^\/chunks\/[\w.-]+\.(js|css)$/.test(url.pathname) && !url.search) {
    // Only cache lazy UI modules when requested. Never include data or authenticated API responses.
    e.respondWith((async () => {
      const cache = await caches.open(cacheName)
      const hit = await cache.match(url.pathname)
      if (hit) return hit
      const response = await fetch(e.request)
      if (response.ok && !response.redirected &&
          /javascript|text\/css/i.test(response.headers.get('content-type') || ''))
        await cache.put(url.pathname, response.clone()).catch(() => {})
      return response
    })())
  }
})
self.addEventListener('sync', (event) => {
  if (event.tag !== 'tiltich-outbox') return
  event.waitUntil((async () => {
    const state = await local('state')
    if (!state || state.expires <= Date.now() || !(await pending(state)).length) return
    const deadline = Date.now() + 20000
    try {
      for (;;) {
        if (state.expires <= Date.now()) return
        const due = await drain(state)
        if (!Number.isFinite(due)) break
        // Hold the sync event only for short backoffs. Longer pauses go back to the browser.
        if (due > deadline) throw Error('Background sync deferred.')
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, due - Date.now())))
      }
    } catch (e) {
      if (e.status !== 401 && e.status !== 403) throw e
    } finally {
      for (const page of await self.clients.matchAll({ type: 'window' })) page.postMessage('tiltich:sync')
    }
  })())
})

self.addEventListener('push',event=>{
 event.waitUntil(self.registration.showNotification('Tiltich Smart Farm',{
   body:'Important farm update. Open Tiltich to review.',
   icon:'/icon-192.png',badge:'/icon-192.png',tag:'tiltich-important',renotify:true,
   data:{route:'/?notifications=1'}
 }))
})
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
   const matches=await self.clients.matchAll({type:'window',includeUncontrolled:true});
   const current=matches.find(c=>new URL(c.url).origin===self.location.origin)
   if(current){await current.focus();return}
   await self.clients.openWindow('/?notifications=1')
 })())
})
