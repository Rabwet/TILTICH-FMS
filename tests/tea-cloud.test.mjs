// Entirely local. The gateway executes the farm migration in a new in-memory database.
// Neither a Supabase endpoint nor a running server is required.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { handle } from '../tiltich-online/src/cloud.mjs'
import { payoutCSV, payoutSummary } from '../ui/tea-payout.mjs'

test('Tea cloud round trip preserves payroll, private receipts, retry safety and historical voids', async () => {
  const db = new PGlite()
  const workerId = '00000000-0000-4000-8000-000000000001'
  const fixtureCode = 'A'.repeat(24)
  const owner = {
    'oai-authenticated-user-id': 'synthetic-owner',
    'oai-authenticated-user-email': 'owner@example.invalid',
  }
  const worker = { 'X-Tiltich-Access': fixtureCode }
  const objects = new Map()
  const gateway = async (operation, params = {}) => {
    if (operation === 'put') {
      objects.set(params.path, params.bytes)
      return { ok: true }
    }
    if (operation === 'get') return { data: 'data:image/png;base64,' + objects.get(params.path) }
    assert(['read', 'append', 'session', 'manage', 'photo'].includes(operation))
    const result = await db.query('select public.tiltich_api($1,$2) as result', [operation, params])
    return result.rows[0].result
  }
  async function api(path, headers, body, status = 200) {
    const request = new Request('https://test.invalid/api/v1/' + path, {
      headers: { 'content-type': 'application/json', ...headers },
      ...(body && { method: 'POST', body: JSON.stringify(body) }),
    })
    const noAccountLookup = () => assert.fail('Account lookup must remain offline')
    const response = await handle(request, { OWNER_EMAIL: 'owner@example.invalid' }, gateway, noAccountLookup)
    const result = await response.json()
    assert.equal(response.status, status, path + ' returned ' + response.status + ': ' + (result.error || ''))
    return result
  }
  const month = '2025-12'
  const delivery = {
    op: 'add',
    id: '00000000-0000-4000-8000-000000000002',
    actor: workerId,
    role: 'Worker',
    photo: 'data:image/png;base64,AA==',
    data: {
      kind: 'plucking',
      date: month + '-07',
      block: 'B1',
      centre: 'Green leaf',
      receipt: 'R1',
      kg: 45,
      pluckers: [
        { name: ' Mary Chebet ', kg: 20.1, rate_per_kg: 99, wage: 900 },
        { name: 'Another', kg: 19.9 },
        { name: '', kg: '' },
      ],
      total_wages: 999,
    },
  }
  const second = {
    op: 'add',
    id: '00000000-0000-4000-8000-000000000003',
    actor: 'Owner',
    role: 'Owner',
    data: {
      kind: 'plucking',
      date: month + '-08',
      block: 'B1',
      centre: 'KTDA',
      receipt: 'R2',
      kg: 10.2,
      pluckers: [{ name: 'mary chebet', kg: 10.2 }],
    },
  }
  const voidEntry = {
    op: 'void',
    id: '00000000-0000-4000-8000-000000000004',
    actor: 'Owner',
    role: 'Owner',
    target: delivery.id,
  }

  try {
    await db.exec(
      'create role anon; create role authenticated; create role service_role bypassrls;' +
      'create schema auth; create table auth.users (id uuid primary key);',
    )
    await db.exec(readFileSync(new URL('../supabase/migrations/202612200001_tiltich.sql', import.meta.url), 'utf8'))
    await db.exec('set role service_role')
    await db.query("insert into public.worker_passes(slot,id,name,verifier,created) values (1,$1,'Fixture','inert',0)", [workerId])
    await db.query("insert into public.farm_sessions(digest,worker,expires) values ($1,$2,now()+interval '1 day')", [
      createHash('sha256').update(fixtureCode).digest('hex'), workerId,
    ])
    const block = { id: 'B1', kind: 'block', name: 'Synthetic tea block', interval: 10 }
    await db.query("insert into public.farm_log values (1,'initial','Owner','B1',$1,0,null)", [block])

    await api('state', {}, null, 401)
    assert.equal(payoutSummary((await api('state', owner)).rows, month).active, 0)
    const invalid = { ...delivery, data: { ...delivery.data, pluckers: [{ name: 'Bad', kg: -2 }] } }
    await api('sync', worker, invalid, 422)
    await api('sync', worker, second, 403)
    assert.equal(objects.size, 0)
    assert.equal((await api('state', owner)).rev, 1)

    for (let replay = 0; replay < 2; replay++) {
      assert.deepEqual(await api('sync', worker, delivery), { ok: true, id: delivery.id })
    }
    assert.equal(objects.size, 1)
    const fieldLog = await api('state', worker)
    assert.equal(fieldLog.rev, 2)
    assert.equal(fieldLog.rows[1].kg, 45)
    assert.equal(fieldLog.rows[1].pluckers, undefined)
    assert.equal(fieldLog.rows[1].total_wages, undefined)
    assert.equal(fieldLog.rows[1].photo, undefined)
    await api('photo?id=' + delivery.id, worker, null, 403)
    assert.equal((await api('photo?id=' + delivery.id, owner)).data, delivery.photo)
    await api('sync', owner, { ...second, id: delivery.id }, 409)

    await api('sync', owner, second)
    const state = await api('state', owner)
    assert.equal(state.rev, 3)
    const persisted = state.rows.find((r) => r.id === delivery.id)
    assert.equal(persisted.submittedBy, workerId)
    assert.equal(persisted.total_kg, 45)
    assert.equal(persisted.total_wages, 320)
    assert.deepEqual(persisted.pluckers, [
      { name: 'Mary Chebet', kg: 20.1, rate_per_kg: 8, wage: 160.8 },
      { name: 'Another', kg: 19.9, rate_per_kg: 8, wage: 159.2 },
    ])
    const summary = payoutSummary(state.rows, month)
    assert.equal(summary.active, 2)
    assert.equal(summary.mismatched, 1)
    assert.equal(summary.totals.kg, 50.2)
    assert.equal(summary.totals.pay, 422)
    assert.equal(summary.rows[0].pay, 262.8)
    assert(payoutCSV(summary).endsWith('TOTAL,,10.2,10,102,40,8,320,50.2,422\r\n'))

    await api('sync', worker, { ...voidEntry, actor: workerId, role: 'Worker' }, 403)
    await api('sync', owner, voidEntry)
    await api('sync', owner, voidEntry)
    await api('sync', worker, delivery)
    const after = await api('state', owner)
    assert.equal(after.rev, 4)
    assert.equal(after.rows.some((r) => r.id === delivery.id), false)
    assert.equal((await api('state', worker)).rows.some((r) => r.id === delivery.id), false)
    const remaining = payoutSummary(after.rows, month)
    assert.equal(remaining.active, 1)
    assert.equal(remaining.totals.pay, 102)
    assert.equal(payoutSummary(after.rows, month, 'green-leaf').active, 0)
    assert.equal((await api('photo?id=' + delivery.id, owner)).data, delivery.photo)
    const history = await db.query('select body from public.farm_log where target=$1 order by seq', [delivery.id])
    assert.equal(history.rows.length, 2)
    assert.deepEqual(history.rows[0].body, persisted)
    assert.deepEqual(history.rows[1].body, { ...persisted, void: true })
  } finally {
    await db.close()
  }
})
