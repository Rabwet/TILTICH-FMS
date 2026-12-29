import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import {
  change,
  today,
  day,
  reminders,
  seasons,
  workerView,
  finances,
  inStore,
  careWindows,
  cropNames,
  visible,
} from '../domain.mjs'
import { production, rotation, guidance, weatherAdvice, familyOf } from '../ui/crop-report.mjs'

const now = today(),
  planted = day(now, -120)
function fixture() {
  const rows = []
  function apply(m, owner = true) {
    const r = change(rows, { id: randomUUID(), ...m }, owner)
    const index = rows.findIndex((x) => x.id === r.id)
    if (index === -1) rows.push(r)
    else rows[index] = r
    return r
  }
  const add = (kind, values, owner) =>
    apply({ op: 'add', data: { kind, date: now, enterprise: 'Crops', ...values } }, owner)
  const farm = add('plot', {
    name: 'Demo North',
    location: 'Test locality',
    zone: 'Nakuru highlands',
    acres: 3,
    variety: 'Beans',
    planted,
  })
  const scope = { plot: farm.id, season: farm.id }
  const cost = { ...scope, name: 'Sample seed', amount: 180, category: 'Seeds', method: 'Cash' }
  return { add, apply, rows, farm, scope, cost }
}
test('farm and season ledger, labour, split picking, inventory, sale and historical corrections', () => {
  const { add, apply, rows, farm, scope, cost } = fixture()
  add('expense', cost)
  add('expense', { ...cost, category: 'Fertilizer', amount: 70 })
  add('expense', { ...cost, category: 'Herbicides', amount: 50 })
  add('labour', { ...scope, name: 'Team', days: 2, wage: 100 })
  add('expense', { ...cost, amount: 300, category: 'Inventory purchase' })
  const item = add('stock', { name: 'Input', unit: 'kg', opening: 10, cost: 30, threshold: 1 })
  add('movement', { ...scope, direction: 'Use', stock: item.id, qty: 2 })
  const batch = add('harvest', {
    ...scope,
    product: 'Beans',
    sold: 20,
    home: 2,
    homePrice: 40,
    price: 50,
    stored: 8,
  })
  add('harvest', { ...scope, product: 'Beans', sold: 10, home: 0, price: 40 })
  const sales = add('cropSale', { ...scope, batch: batch.id, qty: 4, price: 50 })
  assert.equal(inStore(rows, batch), 4)
  assert.throws(() => add('cropSale', { ...scope, batch: batch.id, qty: 5, price: 50 }), /exceeds/)
  assert.throws(() => apply({ op: 'void', target: batch.id }), /sales first/)
  const s = production(rows, farm.id, farm.id)
  assert.deepEqual(
    [s.kg, s.sold, s.stored, s.home, s.homeValue, s.cost, s.perKg, s.revenue, s.profit, s.margin, s.excluded],
    [40, 34, 4, 2, 80, 560, 14, 1600, 1040, 65, 300],
  )
  assert.equal(finances(visible(rows), now.slice(0, 7)).data[3].income, 1600)
  assert.ok(reminders(rows).some((r) => r.name.startsWith('Review final harvest')))
  add('seasonEnd', { ...scope, outcome: 'Harvested' })
  assert.ok(!reminders(rows).some((r) => r.enterprise === 'Crops'))
  assert.throws(() => add('seasonEnd', { ...scope, outcome: 'Crop loss' }), /already closed/)
  add('expense', { ...cost, season: 'between', amount: 80 })
  const next = add('planting', { plot: farm.id, variety: 'Kale', planted: now })
  add('expense', { ...cost, season: next.id, amount: 60 })
  assert.equal(seasons(rows, farm.id).length, 2)
  assert.equal(production(rows, farm.id, farm.id).cost, 560)
  assert.equal(production(rows, farm.id, next.id).cost, 60)
  assert.equal(production(rows, farm.id).cost, 700)
  assert.throws(() => apply({ op: 'void', target: next.id }), /linked/)
  assert.throws(
    () => apply({ op: 'amend', target: farm.id, version: 0, data: { ...farm, variety: 'Peas' } }),
    /original/,
  )
  apply({ op: 'void', target: sales.id })
  assert.equal(inStore(rows, batch), 8)
})
test('bare land, concurrent crops, fallow work, unpriced harvests and invalid cross-farm references', () => {
  const { add, apply, rows, scope, cost } = fixture()
  const farm = add('plot', { name: 'Test land' })
  add('fieldwork', { plot: farm.id, season: 'between', activity: 'Maintenance', hours: 1.25 })
  const a = add('planting', { plot: farm.id, variety: 'Peas', planted })
  add('planting', { plot: farm.id, variety: 'Carrots', planted })
  assert.throws(() => add('planting', { plot: farm.id, variety: 'Carrots', planted }), /already/)
  assert.throws(() => add('expense', { ...cost, plot: farm.id }), /season/)
  assert.throws(() => add('labour', { name: 'Test', days: 1, wage: 200 }), /farm/)
  assert.throws(() => add('expense', { ...cost, enterprise: 'Dairy' }))
  assert.throws(() => add('harvest', { plot: farm.id, product: 'Peas', sold: 1, home: 0 }), /season/)
  assert.throws(
    () => add('harvest', { ...scope, date: day(planted, -1), product: 'Beans', sold: 2, home: 0 }),
    /predates/,
  )
  assert.throws(() => add('seasonEnd', { ...scope, outcome: 'Harvested' }), /harvest first/)
  const harvest = add(
    'harvest',
    { plot: farm.id, season: a.id, product: 'Peas', sold: 2, home: 1, price: 90 },
    false,
  )
  const report = () => production(rows, farm.id, a.id)
  assert.equal(report().profit, null)
  assert.equal(report().margin, null)
  apply({ op: 'price', target: harvest.id, price: 150 })
  const exp = add('expense', { ...cost, amount: 500 })
  apply({ op: 'allocate', target: exp.id, plot: farm.id, season: a.id, version: 0 })
  assert.equal(report().profit, -200)
  assert.equal(report().margin, -66.67)
  assert.throws(() => apply({ op: 'allocate', target: exp.id, ...scope, version: 0 }), /changed/)
  assert.equal(production(rows, scope.plot).cost, 0)
  assert.equal(production(rows, scope.plot).perKg, null)
  assert.equal(production(rows, scope.plot).margin, null)
})
test('care calendar uses emergence, work dates and explicit grower overrides', () => {
  const { add, rows, scope, farm } = fixture()
  const work = (activity, n, values = {}) =>
    add('fieldwork', { ...scope, date: day(planted, n), activity, ...values })
  work('Emergence', 6)
  const dates = () => careWindows(rows, seasons(rows, farm.id)[0])
  assert.equal(dates().find((x) => x.activity === 'Weeding').date, day(planted, 20))
  work('Weeding', 22, { hours: 3 })
  work('Fertilizer', 25, { input: 'Demo blend', qty: 2, unit: 'kg' })
  assert.equal(dates().filter((x) => x.done).length, 2)
  assert.equal(dates().find((x) => !x.done).date, day(planted, 43))
  assert.throws(() => work('Herbicide', 35))
  const s = add('planting', { plot: farm.id, variety: 'Maize', planted: now, weedOn: day(now, 12) })
  assert.equal(careWindows(rows, s).find((x) => x.activity === 'Weeding').date, s.weedOn)
  for (const variety of cropNames) {
    assert.ok(familyOf(variety), variety)
    assert.equal(guidance({ variety }).length, 3)
  }
})
test('weather is fresh and farm-specific and never invents a forecast', () => {
  const ms = Date.parse(now + 'T08:00:00Z')
  const data = {
    kind: 'plot',
    target: 'a',
    status: 'current',
    observed_at: new Date(ms).toISOString(),
    forecast: [
      { date: now, rain_mm: 18 },
      { date: day(now, 1), rain_mm: 0 },
    ],
  }
  assert.match(weatherAdvice(data, 'a', false, ms).note, /runoff/)
  assert.match(weatherAdvice(data, 'a', false, ms).note, new RegExp(day(now, 1)))
  for (const result of [
    weatherAdvice(data, 'b', false, ms),
    weatherAdvice(data, 'a', true, ms),
    weatherAdvice({ ...data, status: 'stale' }, 'a', false, ms),
    weatherAdvice(data, 'a', false, ms + 3600000),
  ])
    assert.equal(result.days.length, 0)
})
test('rotation needs a current post-harvest test, matches pH, fertility, region and previous family', () => {
  const { add, rows, scope, farm } = fixture()
  const test = { plot: farm.id, method: 'Lab test', ph: 6.2, drainage: 'Well drained', fertility: 'Adequate' }
  add('soil', { ...test, date: day(now, -1) })
  add('harvest', { ...scope, product: 'Beans', sold: 4, home: 0, price: 80 })
  const choose = (overrides = {}) =>
    rotation({ ...farm, ...overrides }, seasons(rows, farm.id), rows).choices.map((x) => x.crop)
  assert.deepEqual(choose(), [])
  const sample = add('soil', test)
  assert.deepEqual(choose(), ['Potatoes', 'Maize'])
  assert.deepEqual(choose({ zone: 'Coast' }), ['Sorghum', 'Maize'])
  assert.deepEqual(choose({ location: null }), [])
  sample.fertility = 'Low'
  assert.deepEqual(choose(), [])
  sample.fertility = 'High'
  sample.ph = 5.2
  assert.deepEqual(choose(), ['Maize'])
  sample.drainage = 'Waterlogged'
  assert.deepEqual(choose(), [])
  assert.throws(() => add('soil', { ...test, ph: 15 }))
})
test('legacy first crop and harvest keep their identity when a second season starts', () => {
  const { rows, farm, add } = fixture()
  rows.push({
    id: 'old',
    kind: 'harvest',
    product: 'Beans',
    plot: farm.id,
    date: now,
    home: 0,
    sold: 3,
    price: 40,
    enterprise: 'Crops',
  })
  const next = add('planting', { plot: farm.id, variety: 'Peas', planted: now })
  assert.equal(production(rows, farm.id, farm.id).revenue, 120)
  assert.equal(production(rows, farm.id, next.id).revenue, 0)
})

test('input purchases require a matching extended price and work keeps local time and farm context', () => {
  const { add, scope, cost, rows, farm } = fixture()
  const purchase = { ...cost, inputQty: 2.5, unitPrice: 72, inputUnit: 'kg' }
  add('expense', purchase)
  assert.throws(() => add('expense', { ...purchase, amount: 200 }), /amount must match/)
  assert.throws(() => add('expense', { ...purchase, inputUnit: '' }))
  const work = add('fieldwork', { ...scope, activity: 'Weeding', startTime: '07:45', hours: 2.5 })
  assert.equal(work.startTime, '07:45')
  assert.throws(() => add('fieldwork', { ...scope, activity: 'Weeding', startTime: '28:10' }))
  const next = add('planting', { plot: farm.id, variety: 'Maize', planted: now })
  const reminder = reminders(rows).find((x) => x.season === next.id && x.name.includes('weeds'))
  assert.equal(reminder.plot, farm.id)
  const planned = add('task', reminder)
  assert.equal(planned.season, next.id)
  assert.equal(reminders(rows).filter((x) => x.name === planned.name && x.date === planned.date).length, 1)
})
test('a newer picking invalidates an older rotation test and a same-day retest takes precedence', () => {
  const { add, farm, rows, scope } = fixture()
  add('seasonEnd', { ...scope, date: day(now, -80), outcome: 'Terminated' })
  const soil = { plot: farm.id, method: 'Lab test', ph: 6.2, fertility: 'Adequate', drainage: 'Well drained' }
  add('soil', { ...soil, date: day(now, -75) })
  const next = add('planting', { plot: farm.id, variety: 'Maize', planted: day(now, -70) })
  add('harvest', { ...scope, season: next.id, product: 'Maize', home: 5, sold: 0 })
  const choices = () => rotation(farm, seasons(rows, farm.id), rows).choices.map((x) => x.crop)
  assert.deepEqual(choices(), [])
  add('soil', soil)
  assert.ok(choices().includes('Beans'))
  add('soil', { ...soil, drainage: 'Waterlogged' })
  assert.deepEqual(choices(), [])
})
test('potato weed check waits for emergence, then has a 10 to 20 day window', () => {
  const { add, rows, farm } = fixture()
  const s = add('planting', { plot: farm.id, variety: 'Potatoes', planted: day(now, -30) })
  const check = () => careWindows(rows, s).find((x) => x.name === 'Check weeds')
  assert.equal(check().waiting, true)
  assert.equal(check().date, null)
  assert.equal(careWindows(rows, s).some((x) => x.name === 'Recheck weeds'), false)
  const at = { enterprise: 'Crops', plot: farm.id, season: s.id, date: day(now, -5) }
  add('fieldwork', { ...at, activity: 'Emergence' })
  assert.equal(check().date, day(now, 5))
  assert.equal(check().last, day(now, 15))
})
