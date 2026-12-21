import test from 'node:test'
import assert from 'node:assert/strict'
import {
  receiptPlan,
  cropAdvice,
  fieldTask,
  operations,
  grokBody,
  endpoint,
  outputOf,
} from '../supabase/functions/tiltich-operations/engine.mjs'
import { change, finances, day, today } from '../domain.mjs'
const date = today()
const cows = [
  { kind: 'cow', id: 'C1', name: 'Alpha' },
  { kind: 'block', id: 'T1', name: 'West' },
]
const milk = {
  kind: 'milk',
  currency: 'KES',
  clear: true,
  date,
  reference: '0093',
  amount: 720,
  unit: 'L',
  quantity: 12,
  price: 60,
  session: 'AM',
  sold: 12,
  calf: 2,
  home: 1,
  discard: 0,
  yields: [{ cow: 'Alpha', litres: 15 }],
}
const tea = {
  kind: 'tea',
  currency: 'KES',
  clear: true,
  date,
  reference: '007',
  amount: 364.5,
  unit: 'kg',
  quantity: 10.125,
  price: 36,
  block: 'West',
  centre: 'KTDA',
}
const bill = {
  kind: 'invoice',
  date,
  reference: 'A001',
  currency: 'KES',
  amount: 1500,
  enterprise: 'Crops',
  clear: true,
  supplier: 'Demo supplies',
}
test('Receipt math, identifiers, duplicates, ambiguity and withheld milk', () => {
  const good = receiptPlan(milk, cows, 'a')
  assert.equal(good.row.yields[0].cow, 'C1')
  assert.throws(() => receiptPlan({ ...milk, unit: 'kg' }, cows, 'b'))
  assert.throws(() => receiptPlan({ ...milk, yields: [] }, cows, 'b'))
  assert.throws(() => receiptPlan({ ...milk, amount: 722 }, cows, 'b'))
  assert.throws(() => receiptPlan({ ...milk, calf: null }, cows, 'b'))
  assert.throws(() => receiptPlan({ ...milk, clear: false }, cows, 'b'))
  assert.throws(() => receiptPlan(milk, [...cows, good.row], 'b'))
  assert.throws(() =>
    receiptPlan(
      milk,
      [...cows, { kind: 'event', cow: 'C1', date, event: 'Antibiotic treatment', until: day(date, 2) }],
      'b',
    ),
  )
  const t = { ...tea, amount: 364.32, quantity: 10.12 }
  const delivery = receiptPlan(t, cows, 't')
  assert.equal(delivery.row.receipt, '007')
  assert.equal(delivery.result.amount_kes, 364.32)
  assert.equal(delivery.row.block, 'T1')
  assert.throws(() => receiptPlan(t, [...cows, delivery.row], 't2'))
  assert.throws(() => receiptPlan({ ...t, block: 'Unknown' }, cows, 't3'))
})
test('An approved invoice is still unpaid and the owner must settle it', () => {
  const { row } = receiptPlan(bill, [], 'inv')
  assert.equal(row.review, 'Pending')
  const approved = change([row], { op: 'approve', target: 'inv' }, true)
  assert.equal(approved.status, 'Unpaid')
  assert.equal(finances([approved], date.slice(0, 7)).entries.length, 0)
  assert.throws(() => receiptPlan(bill, [row], 'new'))
})
test('Crop calendar is plot specific and supports weather conditions and tea', () => {
  const plot = { kind: 'plot', id: 'P', planted: day(date, -12), harvest: day(date, 39), variety: 'Maize' }
  const plan = {
    approved: true,
    crop: 'Maize',
    stages: [
      { offset: 13, action: 'Review top dressing' },
      { offset: 22, action: 'Not due' },
    ],
  }
  const advice = cropAdvice(plot, plan, { min_c: 2, max_c: 20, rain_mm: 8 })
  assert(advice.steps.some((x) => x.includes('top dressing')))
  assert(advice.steps.some((x) => x.includes('Rain')))
  assert(!advice.steps.some((x) => x.includes('Not due')))
  assert(
    !cropAdvice(plot, { ...plan, crop: 'Beans' }, null).steps.some((x) =>
      x.includes('Review top dressing'),
    ),
  )
  assert(cropAdvice({ kind: 'block', interval: 10 }, null, null, date).steps[0].includes(day(date, 10)))
})
test('Task requests go to owner review, research and images use separate tools', () => {
  const task = fieldTask(
    { date, enterprise: 'Tea', name: 'Check drainage', worker: 'fixture' },
    [],
    't',
    'One',
  )
  assert.equal(task.review, 'Pending')
  assert.equal(task.assigned, 'One')
  assert.equal(grokBody('receipt', { image: 'test' }).tools, undefined)
  for (const [mode, t] of Object.entries({ web: 'web_search', x: 'x_search', code: 'code_interpreter' })) {
    const req = grokBody('research', { mode, question: 'sample' })
    assert.equal(req.tools[0].type, t)
    assert.equal(req.store, false)
  }
  assert.equal(
    outputOf({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'Report' }] }] }).answer,
    'Report',
  )
})
const env = {
  SUPABASE_URL: 'https://fixture.local',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic',
  TILTICH_RUN_KEY: 'h'.repeat(40),
  TILTICH_SENSOR_KEY: 'x'.repeat(40),
}
const request = (action, headers = {}) =>
  new Request('https://fixture.local', { method: 'POST', body: JSON.stringify({ action }), headers })
test('No anonymous triggers, no sensor escalation or unconfigured messages', async () => {
  const noNetwork = () => {
    throw Error('network unexpected')
  }
  for (const [headers, status] of [
    [{}, 403],
    [{ 'X-Tiltich-Sensor': env.TILTICH_SENSOR_KEY }, 403],
    [{ 'X-Tiltich-Runner': env.TILTICH_RUN_KEY }, 200],
  ]) {
    const res = await endpoint(request('alerts', headers), (k) => env[k], noNetwork)
    assert.equal(res.status, status)
    if (status === 200) assert.equal((await res.json()).state, 'disabled')
  }
})
test('Simulated providers, private Storage, audit trail and ClickUp handoff', async () => {
  const requests = [],
    done = []
  const fake = async (url, init) => {
    requests.push(url)
    if (url.includes('storage/v1') && !init.method)
      return new Response(Uint8Array.from([255, 216, 1, 2, 3, 4, 5, 6, 7, 8]))
    if (url.includes('grok.com'))
      return Response.json({
        output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(milk) }] }],
      })
    if (url.includes('clickup.com')) return Response.json({ id: '123' })
    if (url.includes('notion.com')) return Response.json({ id: 'page' })
    if (url.includes('tiltich_api')) return Response.json({ rows: cows, rev: 12 })
    if (url.includes('tiltich_automation')) done.push(JSON.parse(init.body).p)
    return Response.json({ ok: true })
  }
  const keys = { ...env, AUTO_POST_YIELDS: 'true' }
  const { handle } = operations((k) => keys[k], fake)
  await handle({ id: 'receipt1', topic: 'receipt', payload: { path: 'inbox/example.jpeg' } })
  assert.equal(done[0].record.row.kind, 'milk')
  assert.equal(done[0].record.rev, 12)
  await handle({
    id: 'receipt2',
    topic: 'receipt',
    payload: { path: 'inbox/example.jpeg', existing: 'r0' },
  })
  assert.equal(done[1].state, 'review')
  assert(!done[1].record)
  await handle({
    id: 'c',
    topic: 'clickup',
    payload: {},
    item: { kind: 'task', date, name: 'Example' },
    assignee: 45,
  })
  assert.equal(done[2].result.external, '123')
  await handle({
    id: 'd',
    topic: 'directory',
    page: 'page',
    payload: { target: 'test' },
    item: { kind: 'contact', role: 'Supplier', name: 'Supplier' },
  })
  assert.equal(done[3].result.page, 'page')
  await handle({
    id: 'e',
    topic: 'clickup',
    payload: {},
    item: { kind: 'task', date, name: 'Seasonal maintenance' },
    assignee: 45,
  })
  assert.equal(done[4].result.items_created, 4)
  assert.equal(requests.filter((url) => url.endsWith('/checklist_item')).length, 4)
})
