import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { request as httpRequest } from 'node:http'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { unlinkSync } from 'node:fs'
import { createFarm } from '../server.mjs'
import { change, alerts, reminders, day, finances, stockLevel, visible, workerView, harvestEstimate, cropNames } from '../domain.mjs'

const date = '2026-06-01'
const add = (rows, kind, props = {}, owner = true) =>
  change(rows, { id: randomUUID(), op: 'add', data: { date, kind, ...props } }, owner)
const cow = (i) => add([], 'cow', { name: 'Cow ' + i, status: 'Heifer', breed: 'Friesian' })
const herd = Array.from({ length: 12 }, (_, i) => cow(i))
test('Plot maturity uses crop and planting date across years and edits, including offline retries', () => {
  const props = { name: 'Test plot', variety: 'Beans', planted: '2026-10-10' }
  const plot = add([], 'plot', props)
  assert.equal(plot.harvest, '2027-01-01')
  assert.equal(add([], 'plot', { ...props, harvest: '2026-10-11', maturityDays: 1 }).harvest, plot.harvest)
  assert.equal(harvestEstimate(plot).last, '2027-01-08')
  assert.deepEqual(reminders([plot], '2026-12-21').map(x => x.date), ['2026-12-24', '2027-01-01'])
  assert.deepEqual(reminders([plot, {kind:'harvest', plot:plot.id}]), [])
  const amend = (data) => change([plot], { op:'amend', target:plot.id, version:0, data:{...plot,...data} }, true)
  assert.equal(amend({ planted: '2026-10-11' }).harvest, '2027-01-02')
  assert.equal(amend({ variety: 'French Beans' }).harvest, day(props.planted, 53))
  assert.equal(amend({ variety: ' beans - KAT B1 ' }).harvest, day(props.planted, 63))
  assert.equal(amend({ variety: 'Maize' }).harvest, day(props.planted, 153))
  for (const variety of cropNames) {
    const est = harvestEstimate({ variety, planted:'2028-01-01' })
    assert.equal(est.crop, variety)
    assert(est.first <= est.harvest && est.harvest <= est.last)
  }
  assert.equal(harvestEstimate({ ...props, planted: '2026-02-29' }), null)
  const custom = { ...props, variety: 'Other cultivar' }
  assert.throws(() => add([], 'plot', custom), /days to maturity/)
  assert.throws(() => add([], 'plot', { ...custom, maturityDays: -2 }), /days to maturity/)
  assert.equal(add([], 'plot', { ...custom, maturityDays: 70 }).harvest, day(props.planted, 70))
})
const milk = {
  session: 'AM',
  yields: herd.map((r) => ({ cow: r.id, litres: 5 })),
  sold: 50,
  home: 5,
  calf: 5,
  discard: 0,
  price: 40,
  homePrice: 35,
}

test('inactive hives have no colony strength until activated and edits keep the same hive ID', () => {
  const hive = add([], 'hive', { name: '005', type: 'Langstroth', site: 'home', strength: 'Inactive' })
  assert.equal(hive.status, 'Inactive')
  assert.equal(hive.strength, undefined)
  const amend = (row, strength) =>
    change(
      [row],
      { op: 'amend', target: row.id, version: row.version || 0, data: { ...row, strength } },
      true,
    )
  const occupied = amend(hive, 'Weak')
  assert.equal(occupied.status, 'Active')
  assert.equal(occupied.strength, 'Weak')
  assert.equal(occupied.id, hive.id)
  const empty = amend(occupied, 'Inactive')
  assert.equal(empty.strength, undefined)
  assert.equal(empty.status, 'Inactive')
  assert.equal(workerView([empty])[0].status, 'Inactive')
})

test('registry corrections preserve identity and reject outdated edits', () => {
  const action = { op: 'amend', target: herd[0].id, version: 0, data: { ...herd[0], name: 'Updated' } }
  const updated = change(herd, action, true)
  assert.equal(updated.id, herd[0].id)
  assert.equal(updated.name, 'Updated')
  assert.throws(() => change([updated], action, true), /Someone else/)
  assert.throws(() => change(herd, action, false))
})

test('12-cow milk allocation, duplicate protection, price and domestic value', () => {
  const r = add(herd, 'milk', milk)
  assert.throws(() => add(herd, 'milk', { ...milk, sold: 49 }), /allocation/)
  assert.throws(() => add([...herd, r], 'milk', milk), /already exists/)
  assert.throws(() => add(herd, 'milk', { ...milk, yields: [milk.yields[0], milk.yields[0]] }), /yield/)
  const { data } = finances([r], '2026-06')
  assert.equal(data[0].income, 2000)
  assert.equal(data[0].home, 175)
  assert.equal(data[0].net, 2000)
})
test('withdrawal is inclusive, and only cleared quantities can be sold', () => {
  const ab = add(herd, 'event', { event: 'Antibiotic treatment', cow: herd[1].id, until: day(date, 4) })
  const rows = [...herd, ab]
  assert.throws(() => add(rows, 'milk', { ...milk, date: day(date, 4) }), /DO NOT SELL/)
  add(rows, 'milk', { ...milk, sold: 45, discard: 5 })
  add(rows, 'milk', { ...milk, date: day(date, 5) })
  assert.throws(() => change(rows, { op: 'void', target: ab.id }, true))
})
test('same-session averages have a strict 20% threshold and a seven-day window', () => {
  const history = Array.from({ length: 7 }, (_, i) => add(herd, 'milk', { ...milk, date: day(date, i) }))
  const all = [...herd, ...history]
  const current = (n) =>
    add(all, 'milk', {
      ...milk,
      date: day(date, 7),
      yields: [{ cow: herd[0].id, litres: n }],
      home: 0,
      calf: 0,
      sold: n,
    })
  assert.equal(alerts([...all, current(4)]).length, 0)
  assert.match(alerts([...all, current(3.75)])[0], /25%/)
  assert.equal(alerts([...herd, history[0], { ...current(3), date: day(date, 8) }]).length, 0)
})
test('breeding milestones and calving closeout', () => {
  const insemination = add(herd, 'event', { cow: herd[0].id, event: 'Insemination' })
  const rows = [...herd, insemination]
  assert.deepEqual(
    reminders(rows, date).map((x) => x.date),
    [21, 60, 220, 280].map((n) => day(date, n)),
  )
  const followup = add(rows, 'task', reminders(rows, date)[0])
  assert.equal(reminders([...rows, followup], date).length, 4)
  const birth = add(herd, 'event', { cow: herd[0].id, event: 'Calving', date: day(date, 2) })
  assert.equal(reminders([...rows, birth], day(date, 3)).length, 0)
})
test('tea rounds require a unique receipt at each centre', () => {
  const b = add([], 'block', { name: 'B', acres: 2, interval: 10 })
  const p = add([b], 'plucking', { block: b.id, kg: 15.5, centre: 'KTDA', receipt: 'S1' }, false)
  assert.throws(() => add([b, p], 'plucking', p), /receipt/)
  assert.equal(reminders([b, p], date)[0].date, day(date, 10))
})
test('inspection, marketed honey and home garden harvest', () => {
  const h = add([], 'hive', { name: 'H01', type: 'Langstroth', site: 'East', strength: 'Strong' })
  const ins = add([h], 'inspection', {
    hive: h.id,
    strength: 'Weak',
    queen: 'Present',
    brood: 'Patchy',
    pests: 'None',
    stores: 'Low',
  })
  assert.equal(ins.queen, 'Present')
  const plot = add([], 'plot', { name: 'P', variety: 'Kale', planted: date, harvest: date })
  const crops = add([plot], 'harvest', {
    plot: plot.id,
    enterprise: 'Crops',
    product: 'Kale',
    home: 3,
    sold: 1,
    price: 50,
    homePrice: 45,
  })
  const honey = add([h], 'harvest', {
    hive: h.id,
    enterprise: 'Apiary',
    product: 'Honey',
    home: 1,
    sold: 2,
    price: 300,
  })
  const { data } = finances([crops, honey], '2026-06')
  assert.equal(data[2].net, 600)
  assert.equal(data[3].home, 135)
  assert.equal(data[3].net, 50)
})
test('inventory attribution, negative stock and reorder threshold', () => {
  const s = add([], 'stock', { name: 'Meal', unit: 'kg', opening: 10, cost: 4.5, threshold: 3 })
  const m = add([s], 'movement', { stock: s.id, direction: 'Use', qty: 7, enterprise: 'Tea' })
  assert.equal(stockLevel([s, m], s), 3)
  assert.match(alerts([s, m])[0], /Meal/)
  assert.equal(finances([s, m], '2026-06').data[1].stock, 31.5)
  assert.throws(() => add([s, m], 'movement', m), /Insufficient/)
})
test('worker expense approval, unpaid items and pricing boundaries', () => {
  const e = add(
    [],
    'expense',
    { category: 'Hay', name: 'Bales', enterprise: 'Dairy', amount: 3100, method: 'Cash' },
    false,
  )
  const m = add(herd, 'milk', milk, false)
  assert.equal(m.price, undefined)
  assert.equal(visible([e]).length, 0)
  assert.throws(() => change([e], { op: 'approve', target: e.id }, false))
  const approved = change([e], { op: 'approve', target: e.id }, true)
  assert.equal(finances(visible([approved]), '2026-06').data[0].net, -3100)
  assert.equal(finances([{ ...e, status: 'Unpaid' }], '2026-06').data[0].net, 0)
  assert.equal(workerView([approved, { kind: 'contact' }, m]).length, 1)
})
test('server rejects restricted routes, protects photos, and deduplicates retries across restarts', async () => {
  const file = join(tmpdir(), randomUUID() + '.sqlite')
  let server, base
  async function start() {
    server = createFarm(file)
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    base = 'http://127.0.0.1:' + server.address().port + '/api/v1/'
  }
  const call = async (path, body, cookie = '') =>
    fetch(base + path, {
      headers: { 'content-type': 'application/json', cookie },
      ...(body && { method: 'POST', body: JSON.stringify(body) }),
    })
  const password = randomUUID()
  await start()
  try {
    assert.equal((await call('state')).status, 401)
    const port = server.address().port
    assert.equal(
      (await fetch('http://localhost:' + port + '/api/v1/session', { headers: { origin: 'http://localhost:' + port } })).status,
      200,
    )
    assert.equal(
      (await fetch('http://localhost:' + port + '/api/v1/session', { headers: { origin: 'http://127.0.0.1:' + port } })).status,
      403,
    )
    assert.equal(
      (
        await new Promise((resolve, reject) => {
          const req = httpRequest(
            { host: '127.0.0.1', port, path: '/api/v1/session', headers: { host: 'evil.example:' + port } },
            (res) => {
              res.resume()
              resolve(res.statusCode)
            },
          )
          req.on('error', reject)
          req.end()
        })
      ),
      403,
    )
    const owner = (await call('login', { name: 'Test', role: 'Owner', setup: true, password })).headers
      .get('set-cookie')
      .split(';')[0]
    assert.equal((await call('worker', { name: 'Field', password }, owner)).status, 200)
    const worker = (await call('login', { role: 'Worker', password })).headers
      .get('set-cookie')
      .split(';')[0]
    assert.equal((await call('worker', { name: 'Override', password }, worker)).status, 403)
    const id = randomUUID()
    const m = {
      id,
      op: 'add',
      role: 'Worker',
      photo: 'data:image/png;base64,AA==',
      data: {
        kind: 'expense',
        enterprise: 'Tea',
        name: 'Wages',
        category: 'Labour',
        amount: 450,
        method: 'Cash',
        date,
      },
    }
    assert.equal((await call('sync', m, worker)).status, 200)
    server.close()
    await once(server, 'close')
    await start()
    assert.equal((await call('sync', m, worker)).status, 200)
    assert.equal((await (await call('state', null, owner)).json()).rows.length, 1)
    assert.equal((await (await call('state', null, worker)).json()).rows.length, 0)
    assert.equal((await call('photo?id=' + id, null, worker)).status, 403)
    assert.equal((await (await call('photo?id=' + id, null, owner)).json()).data, m.photo)
    assert.equal(
      (await call('sync', { role: 'Worker', id: randomUUID(), op: 'approve', target: id }, worker)).status,
      403,
    )
    assert.equal(
      (await call('sync', { role: 'Owner', id: randomUUID(), op: 'approve', target: id }, owner)).status,
      200,
    )
    assert.equal((await (await call('state', null, owner)).json()).rows[0].review, null)
  } finally {
    server.close()
    await once(server, 'close')
    unlinkSync(file)
  }
})
