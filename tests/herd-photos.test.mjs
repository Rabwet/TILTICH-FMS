import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { herdPhotos } from '../herd-photos/index.mjs'
import { handle } from '../tiltich-online/src/cloud.mjs'
import { change } from '../domain.mjs'

const get = (path, headers) => new Request('https://example.test/' + path, { headers })

test('herd photos require a farm session and stay out of the public app shell', async () => {
  const path = 'api/v1/herd-photos'
  assert.equal((await handle(get(path), {})).status, 401)
  const headers = { 'X-Tiltich-Access': 'A'.repeat(24) }
  for (const role of ['Owner', 'Worker']) {
    const response = await handle(get(path, headers), {}, async (op) => {
      if (op === 'manage' && role === 'Owner') return { members: [{ uid:'test', approved:true, contact:'approved@example.test' }] }
      assert.equal(op, 'session')
      return { role, uid:'test' }
    })
    assert.equal(response.status, 200)
    assert.match(response.headers.get('cache-control'), /no-store/)
    assert.deepEqual(await response.json(), herdPhotos)
  }
  for (const file of ['app.js', 'app.css', 'sw.js']) {
    const contents = await (await handle(get(file), {})).text()
    for (const { front, side } of Object.values(herdPhotos)) {
      assert(!contents.includes(front) && !contents.includes(side))
    }
  }
})

const cow = { id: 'COW-005', kind: 'cow', name: 'Zorah', breed: 'Friesian', status: 'Active' }
const photo = 'data:image/jpeg;base64,/9j/AA=='
const edit = (version, cowPhotos) => ({
  id: randomUUID(),
  actor: 'Owner',
  role: 'Owner',
  op: 'amend',
  target: cow.id,
  version,
  data: cow,
  cowPhotos,
})

test('cow photo edits are owner-only, validated, versioned and independent', () => {
  const first = edit(0, { front: photo, side: photo })
  assert.throws(() => change([cow], first, false), /owner/)
  for (const photos of [{ extra: photo }, { side: 'not an image' }, { front: photo.repeat(9000) }])
    assert.throws(() => change([cow], edit(0, photos), true), /photo/)
  const added = change([cow], first, true)
  assert.deepEqual(added.photoRefs, { front: first.id, side: first.id })
  assert(!JSON.stringify(added).includes('base64'))
  assert.throws(() => change([added], first, true), /updated/)
  const next = edit(1, { side: photo })
  const replaced = change([added], next, true)
  assert.deepEqual(replaced.photoRefs, { front: first.id, side: next.id })
  assert.deepEqual(change([replaced], edit(2), true).photoRefs, replaced.photoRefs)
})

test('cloud sync uploads both views before publishing references and protects the private files', async () => {
  const files = new Map()
  let current = cow,
    writes = 0,
    interrupt = true
  const db = async (op, params) => {
    if (op === 'session') return { role: 'Worker', actor: 'worker' }
    if (op === 'read') return { rows: [current], rev: 1 + writes, seen: writes ? 'Owner' : null }
    if (op === 'put') {
      if (interrupt && files.size === 1) return { ok: false }
      files.set(params.path, params.bytes)
      return { ok: true }
    }
    if (op === 'get') return { data: 'data:image/jpeg;base64,' + files.get(params.path) }
    if (op === 'append') {
      current = params.row
      writes++
      return { ok: true }
    }
    throw Error('Unexpected call ' + op)
  }
  const request = (photoEdit) =>
    handle(
      new Request('https://example.test/api/v1/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'oai-authenticated-user-id': 'test-owner',
          'oai-authenticated-user-email': 'owner@example.test',
        },
        body: JSON.stringify(photoEdit),
      }),
      { OWNER_EMAIL: 'owner@example.test' },
      db,
    )
  const side = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(70000)
  const m = edit(0, { front: photo, side })
  assert.equal((await request(m)).status, 503)
  assert.equal(writes, 0)
  interrupt = false
  assert.equal((await request(m)).status, 200)
  assert.equal((await request(m)).status, 200)
  assert.equal(writes, 1)
  assert.equal(files.size, 2)
  for (const [view, data] of Object.entries(m.cowPhotos)) {
    const path = 'api/v1/herd-photo?version=' + current.photoRefs[view] + '&view=' + view
    assert.equal((await handle(get(path), {}, db)).status, 401)
    const response = await handle(get(path, { 'X-Tiltich-Access': 'A'.repeat(24) }), {}, db)
    assert.equal((await response.json()).data, data)
  }
})
