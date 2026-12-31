import {
  day,
  numeric,
  pluckerCentre,
  pluckerRate,
  round,
  sum,
  today,
  validDate,
  validMonth,
  visible,
} from '../domain.mjs'

const filters = { all: null, ktda: 'KTDA', 'green-leaf': 'Green leaf' }
const currentMonth = () => today().slice(0, 7)
const weighIns = (records) => visible(records).filter((r) => r.kind === 'plucking' && validDate(r.date))

export function payoutMonths(records, current = currentMonth()) {
  const months = new Set(weighIns(records).map((r) => r.date.slice(0, 7)))
  // Include the recent empty months too, and retain entries from earlier years.
  for (let m = current, i = 0; i < 12; i++) {
    months.add(m)
    m = day(m + '-01', -1).slice(0, 7)
  }
  return [...months].sort().reverse()
}

function totals(rows) {
  return {
    ktdaKg: sum(rows, (r) => r.ktdaKg),
    greenKg: sum(rows, (r) => r.greenKg),
    kg: sum(rows, (r) => r.kg),
    ktdaPay: sum(rows, (r) => r.ktdaPay),
    greenPay: sum(rows, (r) => r.greenPay),
    pay: sum(rows, (r) => r.pay),
  }
}

export function payoutSummary(records, month = currentMonth(), filter = 'all') {
  if (!validMonth(month) || !Object.hasOwn(filters, filter))
    throw Error('Check the month and buying centre.')
  const selected = filters[filter]
  const workers = new Map()
  const observed = { KTDA: new Set(), 'Green leaf': new Set() }
  let unallocated = 0
  let mismatched = 0
  for (const record of weighIns(records)) {
    const { id, date, receipt } = record
    const centre = pluckerCentre(record.centre)
    if (date.slice(0, 7) !== month) continue
    // A free-text legacy note or a delivery total cannot tell us each person's weight.
    // Combine multiple baskets on this receipt into one detail per worker.
    const baskets = new Map()
    if (centre && Array.isArray(record.pluckers)) {
      for (const p of record.pluckers) {
        if (typeof p?.name !== 'string' || !p.name.trim() || !numeric(p.kg, true)) continue
        // Snapshots win, including wages rounded separately for each basket.
        // Older receipts without a rate predate the configurable rate schedule.
        const rate = numeric(p.rate_per_kg, true)
          ? p.rate_per_kg
          : numeric(record.rate_per_kg, true)
            ? record.rate_per_kg
            : pluckerRate(centre)
        observed[centre].add(rate)
        if (selected && centre !== selected) continue
        const name = p.name.normalize('NFC').trim().replace(/\s+/gu, ' ')
        const key = name.toLowerCase()
        if (!workers.has(key)) workers.set(key, { name, details: [] })
        const index = JSON.stringify([key, rate])
        if (!baskets.has(index)) {
          const detail = { id, date, receipt, centre, rate, kg: 0, wage: 0 }
          baskets.set(index, detail)
          workers.get(key).details.push(detail)
        }
        const detail = baskets.get(index)
        detail.kg = round(detail.kg + p.kg)
        detail.wage = round(detail.wage + (numeric(p.wage) ? p.wage : round(p.kg * rate)))
      }
    }
    if (selected && centre !== selected) continue
    if (!baskets.size) {
      unallocated++
      continue
    }
    if (sum([...baskets.values()], (d) => d.kg) !== (record.kg ?? record.total_kg)) mismatched++
  }
  const rows = [...workers.values()].map(({ name, details }) => {
    details.sort((a, b) => b.date.localeCompare(a.date))
    const ktda = details.filter((d) => d.centre === 'KTDA')
    const green = details.filter((d) => d.centre === 'Green leaf')
    return {
      name,
      details,
      ktdaKg: sum(ktda, (d) => d.kg),
      greenKg: sum(green, (d) => d.kg),
      kg: sum(details, (d) => d.kg),
      ktdaPay: sum(ktda, (d) => d.wage),
      greenPay: sum(green, (d) => d.wage),
      pay: sum(details, (d) => d.wage),
    }
  })
  rows.sort((a, b) => b.pay - a.pay || a.name.localeCompare(b.name, 'en-KE'))
  // A centre with no named deliveries shows its effective rate as of the
  // reporting date. A mixed month has no single rate that can be signed off.
  const asOf = month === currentMonth() ? today() : day(day(month + '-01', 31).slice(0, 7) + '-01', -1)
  const rates = {}
  for (const [centre, set] of Object.entries(observed)) {
    rates[centre] = set.size > 1 ? null : set.size ? [...set][0] : pluckerRate(centre, asOf, records)
  }
  return {
    month,
    filter,
    rows,
    rates,
    totals: totals(rows),
    active: rows.length,
    unallocated,
    mismatched,
  }
}

const headings = [
  'Month',
  'Plucker Name',
  'KTDA (kg)',
  'KTDA Rate (KSh/kg)',
  'KTDA Pay (KSh)',
  'Green leaf (kg)',
  'Green leaf Rate (KSh/kg)',
  'Green leaf Pay (KSh)',
  'Total (kg)',
  'Total Pay (KSh)',
]

function csvField(value) {
  if (typeof value === 'number') return String(value)
  // A quoted CSV cell alone can still be interpreted as a formula by Excel.
  const safe = /^[\s\p{C}]*[=+@-]/u.test(value) ? "'" + value : value
  return /[",\r\n]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe
}

export function payoutFilename({ month, filter }) {
  return 'plucker-payout-' + month + '-' + filter + '.csv'
}

function byRate(details, centre) {
  const groups = new Map()
  for (const d of details) {
    if (d.centre !== centre) continue
    if (!groups.has(d.rate)) groups.set(d.rate, { rate: d.rate, kg: 0, pay: 0 })
    const g = groups.get(d.rate)
    g.kg = round(g.kg + d.kg)
    g.pay = round(g.pay + d.wage)
  }
  return [...groups.values()]
}

export function payoutCSV({ rows, totals, month, rates }) {
  const kRate = rates.KTDA ?? ''
  const gRate = rates['Green leaf'] ?? ''
  const lines = [headings]
  for (const row of rows) {
    const k = byRate(row.details, 'KTDA')
    const g = byRate(row.details, 'Green leaf')
    if (k.length <= 1 && g.length <= 1) {
      lines.push([
        month,
        row.name,
        row.ktdaKg,
        k[0]?.rate ?? kRate,
        row.ktdaPay,
        row.greenKg,
        g[0]?.rate ?? gRate,
        row.greenPay,
        row.kg,
        row.pay,
      ])
    } else {
      // Split only workers with several rates at one centre. Every basket
      // contributes once and every paid line quotes its actual saved rate.
      for (const b of k) lines.push([month, row.name, b.kg, b.rate, b.pay, 0, '', 0, b.kg, b.pay])
      for (const b of g) lines.push([month, row.name, 0, '', 0, b.kg, b.rate, b.pay, b.kg, b.pay])
    }
  }
  lines.push([
    'TOTAL',
    '',
    totals.ktdaKg,
    kRate,
    totals.ktdaPay,
    totals.greenKg,
    gRate,
    totals.greenPay,
    totals.kg,
    totals.pay,
  ])
  return '\uFEFF' + lines.map((line) => line.map(csvField).join(',')).join('\r\n') + '\r\n'
}
