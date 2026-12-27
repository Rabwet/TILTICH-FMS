import { round, sum, visible, seasonOf, cropProfile, day, today } from '../domain.mjs'

export function isCost(r) {
  return (
    r.enterprise === 'Crops' &&
    (r.kind === 'labour' || r.kind === 'expense' || (r.kind === 'movement' && r.direction === 'Use'))
  )
}

export function production(rows, plot, season) {
  const entries = visible(rows).filter((r) => r.plot === plot && (!season || seasonOf(r) === season))
  const batches = entries.filter((r) => r.kind === 'harvest')
  const sales = entries.filter((r) => r.kind === 'cropSale')
  const costs = new Map()
  let unvalued = 0,
    excluded = 0,
    unpaid = 0
  for (const r of entries.filter(isCost)) {
    let category = r.category,
      amount = r.amount
    if (r.kind === 'labour') {
      category = 'Labour'
      amount = r.days * r.wage
    }
    if (r.kind === 'expense') {
      if (category === 'Inventory purchase') {
        excluded = round(excluded + r.amount)
        continue
      }
      if (/labou?r|worker/i.test(category)) category = 'Labour'
      if (r.status !== 'Paid') unpaid++
    }
    if (r.kind === 'movement') {
      const item = rows.find((x) => x.id === r.stock)
      category = 'Stock used'
      amount = r.qty * (r.unitCost ?? item?.cost)
    }
    if (!Number.isFinite(amount)) {
      unvalued++
      continue
    }
    costs.set(category, round((costs.get(category) || 0) + round(amount)))
  }
  const breakdown = [...costs].sort((a, b) => b[1] - a[1])
  const cost = sum(breakdown, (x) => x[1])
  const kg = sum(batches, (r) => r.sold + r.home + (r.stored || 0))
  const sold = round(sum(batches, (r) => r.sold) + sum(sales, (r) => r.qty))
  const home = sum(batches, (r) => r.home)
  const stored = round(kg - home - sold)
  const revenue = round(
    sum(batches, (r) => round(r.sold * (r.price || 0))) + sum(sales, (r) => round(r.qty * r.price)),
  )
  const unpriced = sum(batches, (r) => (!r.price ? r.sold : 0))
  const profit = unpriced || unvalued ? null : round(revenue - cost)
  return {
    cost,
    kg,
    sold,
    home,
    stored,
    revenue,
    unpriced,
    profit,
    unvalued,
    excluded,
    unpaid,
    breakdown,
    homeValue: sum(batches, (r) => round(r.home * (r.homePrice || 0))),
    perKg: kg && !unvalued ? round(cost / kg) : null,
    margin: profit != null && revenue ? round((100 * profit) / revenue) : null,
  }
}

// Group by family for rotation. Keep user-entered varieties without a match
// out of automatic recommendations rather than guessing their family.
const families = {
  Legume: [
    'Beans',
    'Beans KAT B1',
    'Beans Chelalang',
    'French beans',
    'Peas',
    'Groundnuts',
    'Soybeans',
    'Green grams',
    'Cowpeas',
  ],
  Cereal: ['Maize', 'Sweet corn', 'Wheat', 'Sorghum', 'Barley', 'Oats', 'Millet', 'Rice'],
  Nightshade: ['Potatoes', 'Tomatoes', 'Peppers', 'Eggplant'],
  Brassica: ['Cabbage', 'Kale'],
  Onion: ['Onions', 'Spring onions'],
  Cucurbit: ['Melon', 'Cucumber'],
  Carrot: ['Carrots'],
  Sunflower: ['Sunflower'],
  Spinach: ['Spinach'],
}
export function familyOf(variety) {
  const name = cropProfile(variety)?.crop || variety
  return Object.keys(families).find((f) => families[f].includes(name))
}
const guides = {
  Legume: [
    'Check weeds before flowering. Avoid disturbing shallow roots or working wet foliage.',
    'Inspect root nodules and the soil test before deciding on nitrogen.',
    'For dry grain, check pod dryness and allow for protected drying. Pick fresh pods before they toughen.',
  ],
  Cereal: [
    'Scout early for competition. Recheck weed cover as the crop canopy develops.',
    'Review nitrogen at active growth against soil moisture and the local variety plan.',
    'Check grain maturity and moisture before cutting or storing.',
  ],
  Nightshade: [
    'Remove competing weeds early without injuring roots.',
    'Review crop nutrition as flowering starts. Check drainage and root health first.',
    'Pick at the intended market stage and keep damaged produce separate.',
  ],
  Brassica: [
    'Control weeds early while plants establish. Watch for competition after rain.',
    'Review leaf growth and soil nitrogen before any split feeding.',
    'Check head firmness or leaf size. Allow further leaf pickings before closing.',
  ],
  Onion: [
    'Remove small weeds frequently. Shallow roots are easy to damage.',
    'Review nutrients during leaf growth. Avoid excess late nitrogen in bulb crops.',
    'For bulb onions, check top fall and plan a dry curing area.',
  ],
  Cucurbit: [
    'Clear weeds before vines cover the beds. Avoid disturbing runners.',
    'Check nutrition and moisture when vines flower and set fruit.',
    'Check size and maturity against the variety and intended market.',
  ],
  Carrot: [
    'Scout from emergence and keep the slow-growing seedlings clear of weeds.',
    'Review the soil test before root expansion. Avoid excessive nitrogen.',
    'Lift a sample to check root size and quality.',
  ],
  Sunflower: [
    'Scout through early canopy development.',
    'Review nutrition before buds form and check moisture at flowering.',
    'Inspect head and seed maturity before drying.',
  ],
  Spinach: [
    'Remove young weeds between rows while the canopy is open.',
    'Review nutrition after leaf cuts and check moisture for regrowth.',
    'Pick market-sized leaves and check regrowth before closing.',
  ],
  other: [
    'Inspect weed pressure and the crop stage before working the field.',
    'Use the seed label, a soil test and local advice to plan feeding.',
    'Check maturity against the variety guide before picking.',
  ],
}
export function guidance(s) {
  const crop = cropProfile(s.variety)?.crop
  if (crop === 'Potatoes')
    return [
      'Scout weeds and check ridges 10–20 days after emergence. Recheck at bud formation. Avoid wet soil.',
      'Review the soil test and nutrition plan at ridging. Check soil moisture first.',
      'Sample tubers for skin set and maturity. Avoid lifting in saturated soil.',
    ]
  if (crop === 'Maize')
    return [
      'Check competition in the first 4–6 weeks after emergence. Recheck at knee height.',
      'Review the top-dressing plan during rapid growth. Confirm soil moisture before feeding.',
      'Check grain maturity and moisture. Prepare drying space before rain.',
    ]
  if (crop === 'Kale')
    return [
      'Remove young weeds before leaf cover closes.',
      'Check leaf colour after cuts and review the feeding plan against soil results.',
      'Pick mature outer leaves. Leave the growing point for further harvests.',
    ]
  if (crop === 'Sweet corn')
    return [...guides.Cereal.slice(0, 2), 'Check kernel fill at the milk stage for fresh cobs.']
  return guides[familyOf(s.variety)] || guides.other
}

// A forecast belongs to a farm only when its persistent plot ID matches.
// A short forecast changes work advice, never the biological maturity dates.
export function weatherAdvice(site, plot, offline, now = Date.now()) {
  const stamp = Date.parse(site?.observed_at)
  const date = new Date(now + 10800000).toISOString().slice(0, 10)
  const missing = {
    note: 'No current plot forecast. Check field moisture, wind and local rain before work.',
    days: [],
  }
  if (
    offline ||
    !site ||
    site.kind !== 'plot' ||
    site.target !== plot ||
    site.status !== 'current' ||
    !Number.isFinite(stamp) ||
    now - stamp > 2700000 ||
    stamp > now + 300000 ||
    !Array.isArray(site.forecast)
  )
    return missing
  const days = site.forecast
    .filter((d) => d.date >= date && d.date <= day(date, 2) && Number.isFinite(d.rain_mm) && d.rain_mm >= 0)
    .sort((a, b) => a.date.localeCompare(b.date))
  if (!days.length || days[0].date !== date) return missing
  const wet = days.find((d) => d.rain_mm >= 10)
  const dry = days.find((d) => d.rain_mm === 0)
  const note = wet
    ? 'Rain signal on ' +
      wet.date +
      '. Check for runoff before feeding, postpone work in saturated ground and protect picked crops.'
    : days.every((d) => !d.rain_mm)
      ? 'No forecast rain in this window. Check root-zone moisture before feeding and watch for crop stress.'
      : 'Showers possible. Recheck weed growth after rain and keep harvested produce under cover.'
  return {
    days,
    note: note + (dry ? ' Inspect for a possible weeding or dry harvest window on ' + dry.date + '.' : ''),
    stamp,
  }
}

// Conservative Kenyan screening ranges. See staging/CROPS.md for references.
const options = {
  'Nakuru highlands': ['Peas', 'Potatoes', 'Maize', 'Beans'],
  'Rift Valley': ['Maize', 'Potatoes', 'Beans', 'Sorghum'],
  'Central highlands': ['Potatoes', 'Peas', 'Beans', 'Maize'],
  'Western Kenya': ['Maize', 'Beans', 'Potatoes', 'Sorghum'],
  'Semi-arid uplands': ['Sorghum', 'Green grams'],
  Coast: ['Sorghum', 'Green grams', 'Maize'],
}
const ranges = {
  Peas: [6, 7.5, 'Cool site, good drainage and reliable moisture.'],
  Potatoes: [5.5, 7.5, 'Cool conditions, free-draining loam and enough nutrients.'],
  Maize: [5, 7, 'Choose a local maturity group that fits the rains.'],
  Beans: [5.8, 7, 'Check the variety suits the altitude and the pod-filling period has moisture.'],
  Sorghum: [5, 8.5, 'Choose a locally suitable grain variety for the available rains.'],
  'Green grams': [6, 7.5, 'Warm site with a dry harvest window.'],
}
export function rotation(farm, history, rows, asOf = today()) {
  const closed = history.filter((s) => s.end).sort((a, b) => b.end.date.localeCompare(a.end.date))
  const records = visible(rows)
  const events = history
    .map((s) => ({
      season: s,
      date:
        s.end?.date ||
        records
          .filter((r) => r.kind === 'harvest' && r.plot === farm.id && seasonOf(r) === s.id)
          .map((r) => r.date)
          .sort()
          .at(-1),
    }))
    .filter((e) => e.date && e.date <= asOf)
    .sort((a, b) => b.date.localeCompare(a.date))
  const hold = (note) => ({ note, choices: [] })
  if (!events.length) return hold('Record a harvest or close a season to plan the next crop.')
  const { season, date } = events[0]
  if (!farm.location || !Object.hasOwn(options, farm.zone))
    return hold(
      'Add the farm location and a supported growing region. Confirm local suitability with county extension.',
    )
  const soil = records
    .filter((x) => x.plot === farm.id && x.kind === 'soil' && x.date >= date && x.date <= asOf)
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date))[0]
  if (!soil || !Number.isFinite(soil.ph) || soil.date < day(asOf, -365))
    return hold('Record a recent soil test dated on or after ' + date + ' to match crops to this ground.')
  if (soil.drainage !== 'Well drained')
    return hold('Check or correct drainage before choosing the next crop.')
  const previous = familyOf(season.variety)
  if (!previous || history.some((s) => (!s.end || s.end.date === date) && !familyOf(s.variety)))
    return hold('Confirm the previous crop family with local extension before rotating.')
  const recent = new Set([
    previous,
    ...history.filter((s) => !s.end || s.end.date === date).map((s) => familyOf(s.variety)),
  ])
  const choices = []
  for (const crop of options[farm.zone]) {
    const [min, max, reason] = ranges[crop]
    const family = familyOf(crop)
    if (recent.has(family) || soil.ph < min || soil.ph > max) continue
    if (soil.fertility === 'Low' && ['Potatoes', 'Maize'].includes(crop)) continue
    if (
      crop === 'Potatoes' &&
      closed.some((s) => familyOf(s.variety) === 'Nightshade' && s.end.date > day(asOf, -1095))
    )
      continue
    choices.push({ crop, reason, min, max, family })
  }
  if (soil.fertility === 'Low')
    choices.sort((a, b) => Number(b.family === 'Legume') - Number(a.family === 'Legume'))
  return {
    soil,
    choices,
    note:
      'After ' +
      season.variety +
      ' · ' +
      farm.zone +
      ' · pH ' +
      soil.ph +
      ' on ' +
      soil.date +
      '. ' +
      (soil.fertility === 'Low' ? 'Address low fertility before planting. ' : '') +
      (choices.length
        ? 'Different crop families within the soil pH screen. Check the local variety, rainfall, altitude and disease history.'
        : 'No safe match in the regional shortlist. Ask county extension to review the soil results.'),
  }
}
