import test from 'node:test'
import assert from 'node:assert/strict'
import { change, pluckerRate, pluckerWage, workerView } from '../domain.mjs'
import { payoutCSV, payoutSummary } from '../ui/tea-payout.mjs'

const month = '2025-02'
const rate = (centre, rate_per_kg, effective_from) => ({
  kind: 'teaRate',
  id: centre + effective_from,
  centre,
  rate_per_kg,
  effective_from,
  date: '2025-02-02',
  updated_by: 'Fixture',
})
const prices = [
  rate('KTDA', 17, '2025-03-01'),
  rate('Green leaf', 8.5, '2025-01-01'),
  rate('KTDA', 12.5, '2025-02-14'),
  rate('KTDA', 11, '2025-02-01'),
]
const receipt = (date, centre, kg, snapshot, wage) => ({
  kind: 'plucking',
  id: date,
  receipt: date,
  kg,
  date,
  centre,
  rate_per_kg: snapshot,
  pluckers: [{ name: 'Test', kg, rate_per_kg: snapshot, wage }],
})
const history = [
  receipt('2025-02-06', 'KTDA', 3, 11, 33),
  receipt('2025-02-14', 'KTDA', 2, 12.5, 25),
  receipt('2025-02-20', 'Green Leaf', 4, 8.5, 34),
]

test('weigh-in date selects the latest applicable rate independently of list order and case', () => {
  assert.equal(pluckerRate('KTDA', '2025-01-31', prices), 10)
  assert.equal(pluckerRate('KTDA', '2025-02-01', prices), 11)
  assert.equal(pluckerRate('KTDA', '2025-02-14', prices), 12.5)
  assert.equal(pluckerWage(2, 'green leaf', '2025-02-14', prices), 17)
  assert.equal(pluckerRate('KTDA', '2025-03-01', prices), 17)
  assert.equal(workerView(prices).length, 0)
})

test('server snapshots the applicable rate, ignores submitted pay, and hides rate data from workers', () => {
  const data = {
    kind: 'plucking',
    date: '2025-02-14',
    centre: 'KTDA',
    receipt: 'AA',
    block: 'b',
    kg: 2,
    rate_per_kg: 777,
    pluckers: [{ name: 'Test', kg: 2, rate_per_kg: 777, wage: 1554 }],
  }
  const record = change([...prices, { kind: 'block', id: 'b' }], { op: 'add', id: 'entry', data }, false)
  assert.equal(record.rate_per_kg, 12.5)
  assert.equal(record.pluckers[0].rate_per_kg, 12.5)
  assert.equal(record.total_wages, 25)
  const [worker] = workerView([record])
  for (const key of ['rate_per_kg', 'pluckers', 'total_wages']) assert.equal(key in worker, false)
})

test('mixed-rate CSV splits entries without multiplying wages or revising history after a backdate', () => {
  const rates = [...prices, rate('KTDA', 20, '2025-02-04')]
  const summary = payoutSummary([...history, ...rates], month)
  assert.equal(summary.active, 1)
  assert.equal(summary.rates.KTDA, null)
  assert.equal(summary.rates['Green leaf'], 8.5)
  assert.deepEqual(summary.totals, { ktdaKg: 5, greenKg: 4, kg: 9, ktdaPay: 58, greenPay: 34, pay: 92 })
  assert.deepEqual(
    summary.rows[0].details.map((d) => d.rate),
    [8.5, 12.5, 11],
  )
  const csv = payoutCSV(summary)
  assert.deepEqual(csv.trimEnd().split('\r\n').slice(1), [
    '2025-02,Test,2,12.5,25,0,,0,2,25',
    '2025-02,Test,3,11,33,0,,0,3,33',
    '2025-02,Test,0,,0,4,8.5,34,4,34',
    'TOTAL,,5,,58,4,8.5,34,9,92',
  ])
  assert.equal(payoutSummary([...history, ...rates], month, 'ktda').totals.pay, 58)
  assert.equal(payoutSummary([...history, ...rates], month, 'green-leaf').totals.pay, 34)
})

test('receipt details sum each rounded wage and retain historical rates for legacy records', () => {
  const record = receipt('2025-02-15', 'KTDA', 0.02, 12.5)
  record.pluckers = [
    { name: 'Test', kg: 0.01, wage: 0.13 },
    { name: ' test ', kg: 0.01, wage: 0.13 },
  ]
  const legacy = receipt('2025-02-16', 'KTDA', 1)
  const summary = payoutSummary([record, legacy, ...prices], month)
  assert.equal(summary.active, 1)
  assert.equal(summary.rows[0].details.length, 2)
  assert.equal(summary.rows[0].details[1].wage, 0.26)
  assert.equal(summary.rows[0].details[0].rate, 10)
  assert.equal(summary.totals.pay, 10.26)
})
