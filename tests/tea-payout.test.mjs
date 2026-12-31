import test from 'node:test'
import assert from 'node:assert/strict'
import {
  change,
  finances,
  pluckerNameLimit,
  pluckerRate,
  pluckerRowLimit,
  pluckerWage,
  today,
  workerView,
} from '../domain.mjs'
import { payoutCSV, payoutFilename, payoutMonths, payoutSummary } from '../ui/tea-payout.mjs'

const block = { id: 'b', kind: 'block', name: 'Synthetic Block' }
const month = '2025-12'
const weigh = (props = {}, owner = true, records = []) =>
  change(
    [block, ...records],
    {
      op: 'add',
      id: 'weigh-' + (props.receipt || 'S1'),
      data: { kind: 'plucking', date: month + '-03', block: block.id, centre: 'KTDA', receipt: 'S1', ...props },
    },
    owner,
  )

test('rates, cents, canonical buying centres, manual override and blank rows', () => {
  assert.equal(pluckerRate('KTDA'), 10)
  assert.equal(pluckerRate(' Green leaf '), 8)
  assert.equal(pluckerRate('other'), undefined)
  assert.equal(pluckerWage('2.1', 'Green Leaf'), 16.8)
  const row = weigh({
    centre: 'Green leaf',
    kg: 45,
    pluckers: [
      {},
      { name: '  ', kg: '' },
      { name: ' Mary Chebet ', kg: 23.1 },
      { name: 'June', kg: 16.9 },
    ],
  })
  assert.equal(row.centre, 'Green leaf')
  assert.deepEqual(row.pluckers, [
    { name: 'Mary Chebet', kg: 23.1, rate_per_kg: 8, wage: 184.8 },
    { name: 'June', kg: 16.9, rate_per_kg: 8, wage: 135.2 },
  ])
  assert.equal(row.kg, 45)
  assert.equal(row.total_kg, 45)
  assert.equal(row.total_wages, 320)
  const summary = payoutSummary([row], month)
  assert.equal(summary.mismatched, 1)
  assert.equal(summary.totals.kg, 40)
  assert.equal(summary.totals.pay, 320)
  assert.equal(summary.unallocated, 0)
  assert.deepEqual(finances([row], month).entries, [], 'wages due are not a second cash payment')
})

test('auto-sum preserves tenths, and legacy or unallocated totals never manufacture a payout', () => {
  const auto = weigh({ pluckers: [{ name: 'One', kg: 0.1 }, { name: 'Two', kg: 0.2 }] })
  assert.equal(auto.kg, 0.3)
  assert.equal(auto.total_kg, 0.3)
  assert.equal(auto.total_wages, 3)
  const manual = weigh({ kg: 17.25, receipt: 'S2' })
  assert.deepEqual(manual.pluckers, [])
  assert.equal(manual.total_wages, 0)
  const old = weigh({ plucker: 'A and B', kg: 20, receipt: 'S3' })
  assert.equal(old.plucker, 'A and B')
  const legacy = { kind: 'plucking', date: month + '-01', plucker: 'Legacy', centre: 'Green Leaf', kg: 50 }
  const summary = payoutSummary([manual, old, legacy, auto], month)
  assert.equal(summary.unallocated, 3)
  assert.equal(summary.mismatched, 0)
  assert.equal(summary.active, 2)
  assert.equal(summary.totals.kg, 0.3)
  assert.equal(summary.totals.pay, 3)
  assert.equal(payoutSummary([manual, old, legacy, auto], month, 'green-leaf').unallocated, 1)
})

test('workers submit named kg while rates are always server-derived and worker snapshots redact payroll', () => {
  const entry = weigh({
    kg: 2.2,
    total_kg: 700,
    total_wages: 999,
    pluckers: [{ name: 'Mary', kg: 2.2, wage: 1, rate_per_kg: 1, approved: true }],
    plucker: 'Legacy name',
  }, false)
  assert.equal(entry.total_kg, 2.2)
  assert.equal(entry.total_wages, 22)
  assert.deepEqual(entry.pluckers, [{ name: 'Mary', kg: 2.2, rate_per_kg: 10, wage: 22 }])
  const [visible] = workerView([entry])
  assert.equal(visible.kg, 2.2)
  assert.equal(visible.centre, 'KTDA')
  for (const key of ['plucker', 'pluckers', 'total_wages']) assert.equal(key in visible, false)
  assert.equal(payoutSummary([visible], month).active, 0)
  assert.throws(() => change([entry], { op: 'void', target: entry.id }, false), /owner/)
  assert.equal(payoutSummary([entry], month).totals.pay, 22)
})

test('invalid input fails before saving, and legacy unique receipt rules survive capitalization', () => {
  for (const pluckers of [
    null,
    'A',
    {},
    [null],
    [[]],
    [{ name: 'Mary' }],
    [{ name: 7, kg: 4 }],
    [{ name: '  ', kg: 10 }],
    [{ name: 'X'.repeat(pluckerNameLimit + 1), kg: 1 }],
    Array.from({ length: pluckerRowLimit + 1 }, () => ({ name: 'X', kg: 1 })),
    ...[NaN, Infinity, -1, 1.555, null, '10', '', true].map((kg) => [{ name: 'Y', kg }]),
  ]) {
    assert.throws(() => weigh({ kg: 40, pluckers }, false), /plucker/i)
  }
  assert.throws(() => weigh({ centre: 'Other', kg: 40 }), /centre/)
  assert.throws(() => weigh({ kg: 0 }), /kg/)
  assert.throws(() => weigh({ block: 'missing', kg: 40 }), /block/)
  const first = weigh({ kg: 1, centre: 'Green Leaf' })
  assert.throws(() => weigh({ kg: 3, centre: 'Green leaf' }, false, [first]), /receipt/)
  assert.equal(weigh({ kg: 3, centre: 'KTDA' }, false, [first]).kg, 3)
})

const deliveries = [
  weigh({ pluckers: [{ name: 'Mary Chebet', kg: 120 }, { name: 'Alex', kg: 90 }] }),
  weigh({
    centre: 'Green Leaf',
    receipt: 'S2',
    date: month + '-11',
    pluckers: [
      { name: '  mary   chebet ', kg: 32 },
      { name: 'MARY CHEBET', kg: 3 },
      { name: 'Sam', kg: 40 },
      { name: 'Vi', kg: 35 },
      { name: 'Zero', kg: 0 },
    ],
  }),
]

test('monthly payout uses named kg, merges case and spacing, groups details by receipt and sorts by pay', () => {
  const ignored = [
    change(deliveries, { op: 'void', target: deliveries[0].id }, true),
    { ...deliveries[1], review: 'Pending' },
    { ...deliveries[0], review: 'Rejected' },
    { ...deliveries[0], date: '2026-01-01' },
    { ...deliveries[1], date: '2025-11-30' },
    { ...deliveries[1], kind: 'teaMonth' },
  ]
  const result = payoutSummary([...deliveries, ...ignored], month)
  assert.equal(result.active, 4)
  assert.deepEqual(result.totals, { ktdaKg: 210, greenKg: 110, kg: 320, ktdaPay: 2100, greenPay: 880, pay: 2980 })
  assert.deepEqual(result.rows.map((r) => [r.name, r.kg, r.pay]), [
    ['Mary Chebet', 155, 1480],
    ['Alex', 90, 900],
    ['Sam', 40, 320],
    ['Vi', 35, 280],
  ])
  assert.deepEqual(result.rows[0].details, [
    { date: '2025-12-11', id: 'weigh-S2', receipt: 'S2', centre: 'Green leaf', rate: 8, kg: 35, wage: 280 },
    { date: '2025-12-03', id: 'weigh-S1', receipt: 'S1', centre: 'KTDA', rate: 10, kg: 120, wage: 1200 },
  ])
})

test('all centre filters, CSV names, ten-column numeric rows and exact TOTAL rows agree', () => {
  const header = 'Month,Plucker Name,KTDA (kg),KTDA Rate (KSh/kg),KTDA Pay (KSh),Green leaf (kg),Green leaf Rate (KSh/kg),Green leaf Pay (KSh),Total (kg),Total Pay (KSh)'
  for (const [filter, count, total] of [
    ['all', 4, 'TOTAL,,210,10,2100,110,8,880,320,2980'],
    ['ktda', 2, 'TOTAL,,210,10,2100,0,8,0,210,2100'],
    ['green-leaf', 3, 'TOTAL,,0,10,0,110,8,880,110,880'],
  ]) {
    const summary = payoutSummary(deliveries, month, filter)
    const csv = payoutCSV(summary)
    assert.equal(payoutFilename(summary), 'plucker-payout-2025-12-' + filter + '.csv')
    assert.equal(summary.active, count)
    assert.equal(csv[0], '\uFEFF')
    const lines = csv.slice(1).trimEnd().split('\r\n')
    assert.equal(lines.length, count + 2)
    assert.equal(lines[0], header)
    assert.equal(lines.at(-1), total)
    for (const line of lines.slice(1)) {
      const cells = line.split(',')
      assert.equal(cells.length, 10)
      for (const value of cells.slice(2)) assert.match(value, /^\d+(?:\.\d+)?$/)
    }
  }
})

test('UTF-8 names, CSV quoting and formula protection survive an export', () => {
  const entries = ['Njeri "N", Wanjikũ', '=SUM(A1)', '@alice', '+99', '-10', '🫖', '__proto__', '\u200b=bad']
  const row = weigh({ pluckers: entries.map((name) => ({ name, kg: 0.1 })) })
  const result = payoutSummary([row], month)
  assert.equal(result.active, entries.length)
  const csv = Buffer.from(payoutCSV(result), 'utf8').toString('utf8')
  assert(csv.includes('2025-12,"Njeri ""N"", Wanjikũ",0.1,10,1,0,8,0,0.1,1'))
  for (const name of entries.slice(1, 5).concat(entries.at(-1))) assert(csv.includes(",'" + name + ','))
  assert(csv.includes(',🫖,'))
  assert(csv.endsWith('TOTAL,,0.8,10,8,0,8,0,0.8,8\r\n'))
})

test('monthly selector crosses years, retains old history, and supports empty reports', () => {
  assert.equal(payoutSummary([]).month, today().slice(0, 7))
  const months = payoutMonths([...deliveries, { ...deliveries[0], date: '2021-07-01' }], '2026-01')
  assert.deepEqual(months.slice(0, 3), ['2026-01', '2025-12', '2025-11'])
  assert.equal(months.at(-1), '2021-07')
  assert.equal(months.length, 13)
  const empty = payoutSummary(deliveries, '2026-01')
  assert.equal(empty.active, 0)
  assert.equal(empty.totals.pay, 0)
  assert.equal(empty.totals.kg, 0)
  assert.equal(empty.rows.length, 0)
  assert(payoutCSV(empty).endsWith('TOTAL,,0,10,0,0,8,0,0,0\r\n'))
  assert.throws(() => payoutSummary([], '2025-13'), /month/)
  assert.throws(() => payoutSummary([], month, 'elsewhere'), /centre/)
})
