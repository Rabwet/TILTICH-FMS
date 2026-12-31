import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from '../tiltich-online/src/cloud.mjs'

const request = (options) => new Request('https://example.test/api/v1/weather', options)
const headers = { 'X-Tiltich-Access': 'A'.repeat(24) }

test('only owner sessions may read farm weather', async () => {
  const calls = []
  const db = async op => {
    calls.push(op)
    return { role: 'Worker' }
  }
  assert.equal((await handle(request(), {}, db)).status, 401)
  assert.equal((await handle(request({ headers }), {}, db)).status, 403)
  assert.deepEqual(calls, ['session'])
})

test('weather is read-only, uncached and omits private location and scheduling fields', async () => {
  const summary = {
    name: 'Field', target: 'p1', kind: 'plot', status: 'current',
    observed_at: '2026-12-20T12:00:00Z', conditions: { temperature_c: 18 },
    forecast: [{ date: '2026-12-20', min_c: 12, max_c: 20, rain_mm: 1 }],
  }
  const calls = []
  const db = async op => {
    calls.push(op)
    if (op === 'session') return { role: 'Owner', uid: 'test' }
    if (op === 'manage') return { members: [{ uid:'test', approved:true, contact:'approved@example.test' }] }
    return [{ ...summary, latitude: 1, longitude: 2, ticket: 'private', failure: 'private' }]
  }
  const result = await handle(request({ headers }), {}, db)
  assert.equal(result.status, 200)
  assert.match(result.headers.get('Cache-Control'), /no-store/)
  assert.deepEqual(await result.json(), [summary])
  assert.equal((await handle(request({ headers, method: 'POST' }), {}, db)).status, 404)
  assert.deepEqual(calls, ['session', 'manage', 'weather', 'session', 'manage'])
})
