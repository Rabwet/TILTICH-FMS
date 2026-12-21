import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright')
const root = process.argv[2]
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 390, height: 844 },
})
const p = await context.newPage()
p.on('pageerror', (e) => console.log('Browser error', e.message.slice(0, 160)))
p.on('console', (m) => {
  if (m.type() === 'error') console.log('Console', m.text().slice(0, 250))
})
try {
  const res = await p.goto(root, { waitUntil: 'load', timeout: 25000 })
  console.log('Page', res.status(), res.headers()['content-security-policy']?.slice(0, 500))
  await p.waitForTimeout(2200)
  console.log((await p.locator('body').innerText()).slice(0, 230))
  await p.screenshot({ path: join(tmpdir(), 'tiltich-phone-online.png') })
  for (const url of [
    '/api/v1/state',
    '/api/v1/photo?id=unknown',
    '/api/v1/session',
    '/sw.js',
    '/app.webmanifest',
  ]) {
    const r = await context.request.get(root + url)
    console.log(url, r.status(), r.headers()['content-type'])
    if (url.startsWith('/api/v1/state') || url.startsWith('/api/v1/photo')) assert.equal(r.status(), 401)
  }
  console.log(
    'Cache',
    await p.evaluate(async () => ({
      controlled: !!navigator.serviceWorker?.controller,
      background: 'SyncManager' in window,
      cache: (await caches.keys()).length,
      resources: (await caches.match('/app.js'))?.status,
    })),
  )
  await context.setOffline(true)
  await p.reload({ timeout: 10000 })
  console.log('Offline shell', await p.title())
} finally {
  await browser.close()
}
