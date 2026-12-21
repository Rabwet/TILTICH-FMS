// Exercise the production bundle under workerd with a local, in-memory upstream.
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import assert from 'node:assert/strict'
const mf = new Miniflare(
  convertV4MiniflareOptions({
    workers: [
      {
        modules: true,
        scriptPath: 'tiltich-online/worker/index.js',
        compatibilityDate: '2026-09-01',
        bindings: { FARM_BRIDGE: 'fixture-only', PIN_PEPPER: 'fixture-only' },
        outboundService: async (request) => {
          const url = new URL(request.url)
          if (url.pathname === '/auth/v1/user') return Response.json({}, { status: 401 })
          if (
            url.pathname === '/functions/v1/tiltich-farm' &&
            request.headers.get('x-tiltich-server') === 'fixture-only'
          )
            return Response.json({})
          return new Response('', { status: 400 })
        },
      },
    ],
  }),
)
try {
  const endpoint = 'https://farm.example/api/v1/'
  const device = await mf.dispatchFetch(endpoint + 'session', {
    headers: { 'X-Tiltich-Access': 'A'.repeat(24) },
  })
  assert.equal(device.status, 200, await device.text())
  for (const [path, body] of [
    ['account', { jwt: 'unverified' }],
    ['pin', { slot: 1, pin: '0285' }],
  ]) {
    const result = await mf.dispatchFetch(endpoint + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    assert.equal(result.status, 401, await result.text())
  }
  console.log('Production worker runtime can call both Supabase endpoints and check worker PINs.')
} finally {
  await mf.dispose()
}
