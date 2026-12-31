export const enterprises = ['Dairy', 'Tea', 'Apiary', 'Crops']
export const workerKinds = [
  'milk',
  'event',
  'plucking',
  'inspection',
  'harvest',
  'task',
  'movement',
  'expense',
  'draft',
  'fieldwork',
]
export const registries = ['cow', 'block', 'hive', 'plot', 'stock', 'contact']
export const round = (x) => Math.round((Number(x) + Number.EPSILON) * 100) / 100
export const sum = (rows, fn) => round(rows.reduce((a, x) => a + (Number(fn(x)) || 0), 0))
export const day = (iso, n = 0) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10)
export const today = () => new Date(Date.now() + 10800000).toISOString().slice(0, 10)
export const period = (r) => r.month || r.date?.slice(0, 7)
export const byKind = (rows, k) => rows.filter((r) => r.kind === k)
export const colonyStrengths = ['Strong', 'Moderate', 'Weak']
export const hiveStatus = (hive) => (colonyStrengths.includes(hive.strength) ? 'Active' : 'Inactive')
export const milkTotal = (r) => sum(r.yields, (x) => x.litres)
export const stockLevel = (rows, item) =>
  round(
    item.opening +
      sum(
        rows.filter((r) => r.stock === item.id),
        (r) => (r.direction === 'Use' ? -r.qty : r.qty),
      ),
  )
export const withheld = (rows, cow, date) =>
  rows.some((r) => r.kind === 'event' && r.cow === cow && r.date <= date && r.until >= date)
export const isReview = (r) => r.review === 'Pending'
export const visible = (rows) => rows.filter((r) => !r.void && !r.review)
// Explicit fields keep future financial and audit data private by default.
const fieldRecords = new Set(['cow','event','milk','block','plucking','hive','inspection','plot','planting','fieldwork','seasonEnd','harvest','stock','movement','task'])
const fieldKeys = new Set(('id kind date enterprise name tag breed birth lactation lineage status cow event sire provider due until product session sold home calf discard acres bushes variety pruned interval block kg total_kg receipt centre type site strength hive queen brood stores pests planted maturityDays harvest zone weedOn feedOn plot season activity startTime hours input qty unit conditions outcome stored opening threshold stock direction assigned done version withdrawal_conflict').split(' '))
export function workerView(rows) {
  return visible(rows).filter(r=>fieldRecords.has(r.kind)).map(r=>{
    const safe = Object.fromEntries(Object.entries(r).filter(([k,v])=>fieldKeys.has(k) && ['number','string','boolean'].includes(typeof v)))
    if(r.kind==='milk')safe.yields=(r.yields||[]).map(({cow,litres})=>({cow,litres}))
    if(r.kind==='cow' && r.photoRefs) safe.photoRefs=Object.fromEntries(Object.entries(r.photoRefs).filter(([k,v])=>['front','side'].includes(k)&&typeof v==='string'))
    return safe
  })
}

export const maxWithdrawalDays=90
function checkWithdrawal(date,until) {
  assert(validDate(date) && date<=today() && validDate(until) && until>=date && until<=day(date,maxWithdrawalDays),'Check the withdrawal date.')
}
export function withdrawalMatches(rows) {
  const live=visible(rows)
  const milk=byKind(live,'milk')
  const matches=[]
  for(const t of byKind(live,'event')){
    if(!t.until)continue
    const cow=live.find(r=>r.id===t.cow&&r.kind==='cow')
    for(const m of milk){
      if(m.date<t.date||m.date>t.until)continue
      const y=m.yields?.find(x=>x.cow===t.cow&&x.litres>0)
      if(y)matches.push({t,m,cow,litres:y.litres})
    }
  }
  return matches
}
export function flagWithdrawals(rows){
 const grouped=new Map()
 for(const {m,t} of withdrawalMatches(rows)){
   if(!grouped.has(m.id))grouped.set(m.id,[])
   grouped.get(m.id).push(t.id)
 }
 return rows.map(r=>r.kind==='milk'?{...r,withdrawal_conflict:grouped.has(r.id),treatment_ids:grouped.get(r.id)||[]}:r)
}

function assert(ok, message = 'Check all required fields.') {
  if (!ok) throw new Error(message)
}
export const validDate = (d) =>
  typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && day(d) === d
export const validMonth = (m) => validDate(m + '-01')

// Days after planting. Local variety guidance takes precedence over FAO Table 6.
// See automation/README.md for the references and the meaning of planting for transplants.
const maturity = [
  ['Beans KAT B1', 60, 65, 'KALRO', 'kat b1', 'katb1', 'beans katb1', 'kat b1 beans'],
  ['Beans Chelalang', 80, 90, 'KALRO', 'chelalang', 'chelalang beans'],
  ['French beans', 49, 56, 'The Organic Farmer', 'french bean', 'green beans', 'green bean', 'snap beans'],
  ['Beans', 75, 90, 'KALRO', 'bean', 'dry beans', 'dry bean', 'common beans', 'red beans', 'maharagwe'],
  ['Kale', 50, 60, 'Agripack', 'kales', 'sukuma wiki', 'collards'],
  ['Sweet corn', 80, 110, 'FAO', 'sweet maize', 'sweetcorn'],
  ['Maize', 125, 180, 'FAO', 'grain maize', 'maize grain', 'mahindi'],
  ['Potatoes', 105, 145, 'FAO', 'potato', 'irish potatoes', 'irish potato', 'viazi mviringo'],
  ['Cabbage', 120, 140, 'FAO', 'cabbages'],
  ['Carrots', 100, 150, 'FAO', 'carrot'],
  ['Tomatoes', 135, 180, 'FAO', 'tomato'],
  ['Spring onions', 70, 95, 'FAO', 'spring onion', 'green onions', 'green onion'],
  ['Onions', 150, 210, 'FAO', 'onion', 'bulb onion', 'bulb onions', 'dry onions'],
  ['Green grams',60,90,'KALRO','green gram','mung beans','ndengu'],
  ['Peas', 90, 100, 'FAO', 'pea', 'garden peas'],
  ['Groundnuts', 130, 140, 'FAO', 'groundnut', 'peanuts', 'peanut'],
  ['Soybeans', 135, 150, 'FAO', 'soybean', 'soya beans', 'soy beans'],
  ['Spinach', 60, 100, 'FAO'],
  ['Wheat', 120, 150, 'FAO'],
  ['Oats', 120, 150, 'FAO'],
  ['Barley', 120, 150, 'FAO'],
  ['Millet', 105, 140, 'FAO'],
  ['Sorghum', 120, 130, 'FAO'],
  ['Rice', 90, 150, 'FAO'],
  ['Sunflower', 125, 130, 'FAO', 'sunflowers'],
  ['Cucumber', 105, 130, 'FAO', 'cucumbers'],
  ['Eggplant', 130, 140, 'FAO', 'aubergine', 'brinjal'],
  ['Peppers', 120, 210, 'FAO', 'capsicum', 'pepper', 'bell pepper'],
  ['Melon', 120, 160, 'FAO', 'melons'],
]
export const cropNames = maturity.map(([name]) => name).sort()
const normalCrop = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const cropProfiles = maturity.flatMap(([crop, min, max, source, ...aliases]) =>
  [crop, ...aliases].map((s) => ({ key: normalCrop(s), crop, min, max, source })),
).sort((a, b) => b.key.length - a.key.length)

export function cropProfile(variety) {
  const value = normalCrop(variety)
  return cropProfiles.find(({ key }) => value === key || value.startsWith(key + ' '))
}

export function harvestEstimate({ variety, planted, maturityDays }) {
  if (!validDate(planted)) return null
  let profile = cropProfile(variety)
  if (!profile && Number.isInteger(maturityDays) && maturityDays > 0 && maturityDays <= 3650)
    profile = { min: maturityDays, max: maturityDays, crop: variety, source: 'Seed label' }
  if (!profile) return null
  const { min, max, crop, source } = profile
  const days = Math.round((min + max) / 2)
  const first = day(planted, min), last = day(planted, max)
  if (!validDate(last)) return null
  return { first, last, days, harvest: day(planted, days), min, max, crop, source }
}
export const numeric = (v, positive = false) =>
  typeof v === 'number' &&
  Number.isFinite(v) &&
  v >= 0 &&
  (!positive || v > 0) &&
  v <= 1e9 &&
  round(v) === v

// Keep a full crew within the cloud gateway's 65,000-character activity envelope.
export const teaKgLimit = 10000
export const dairyBreeds = [
  'Friesian', 'Holstein', 'Holstein Friesian', 'Ayrshire', 'Jersey', 'Guernsey',
  'Brown Swiss', 'Fleckvieh', 'Sahiwal', 'Boran', 'Zebu', 'Crossbreed', 'Other', 'Unspecified',
]
const uuidText = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
export function cowTag(cow) {
  const tag = String(cow?.tag ?? '').trim()
  return tag && !uuidText.test(tag) ? tag : 'Untagged'
}
const capitalized = (s) => s?.trim().replace(/^./u, c => c.toUpperCase())
const canonicalBreed = (s) => {
  if (typeof s !== 'string') return s
  const name = s.trim().replace(/\bfr(?:e|ie)sian\b/gi, 'Friesian')
  return dairyBreeds.find(b => b.toLowerCase() === name.toLowerCase()) || name
}
// Read old spellings without changing the original event log or photo references.
export function displayRecord(row) {
  switch (row.kind) {
    case 'cow': return { ...row, breed: canonicalBreed(row.breed) }
    case 'block': return { ...row, name: capitalized(row.name) }
    case 'hive': return { ...row, site: capitalized(row.site) }
    case 'plucking':
    case 'payout': return { ...row, centre: pluckerCentre(row.centre) || row.centre }
    default: return row
  }
}
export const pluckerNameLimit = 100
export const pluckerRowLimit = 200
export function pluckerCentre(centre) {
  const label = typeof centre === 'string' && centre.trim().toLowerCase()
  if (label === 'ktda') return 'KTDA'
  if (label === 'green leaf') return 'Green leaf'
}
// The legacy fallback applies to imports, old snapshots and pre-migration offline caches.
export const initialTeaRates = Object.freeze({ KTDA: 10, 'Green leaf': 8 })
export function pluckerRate(centre,date,rows=[]) {
  const name = pluckerCentre(centre)
  if (!name) return
  let latest
  if (date) for (const r of rows) {
    if (r.kind==='teaRate' && !r.void && pluckerCentre(r.centre)===name && r.effective_from<=date &&
        (!latest || r.effective_from>latest.effective_from)) latest=r
  }
  return latest?.rate_per_kg ?? initialTeaRates[name]
}
export function pluckerWage(kg, centre, date, rows) {
  const rate = pluckerRate(centre,date,rows)
  const weight = Number(kg)
  return rate && Number.isFinite(weight) && weight > 0 ? round(weight * rate) : 0
}

function weighIn(r, { pluckers = [], total_kg },rows) {
  // Old and new spellings must compare equally, including receipt retries.
  r.centre = pluckerCentre(r.centre)
  const rate = pluckerRate(r.centre,r.date,rows)
  r.rate_per_kg=rate
  assert(rate, 'Choose KTDA or Green leaf as the buying centre.')
  assert(
    Array.isArray(pluckers) && pluckers.length <= pluckerRowLimit,
    'Enter up to ' + pluckerRowLimit + ' pluckers per weigh-in.',
  )
  r.pluckers = []
  for (const row of pluckers) {
    assert(row && typeof row === 'object' && !Array.isArray(row), 'Check the plucker details.')
    const { name = '', kg } = row
    assert(typeof name === 'string', 'Check the plucker name.')
    if (!name.trim() && (kg == null || kg === '')) continue
    assert(name.trim() && name.trim().length <= pluckerNameLimit, 'Enter a valid plucker name.')
    assert(numeric(kg), 'Enter each plucker weight in kg with up to two decimal places.')
    assert(kg <= teaKgLimit, 'A plucker weight cannot exceed 10,000 kg.')
    // Never persist pay, rates or other fields supplied by an untrusted client.
    r.pluckers.push({ name: name.trim(), kg, rate_per_kg: rate, wage: round(kg*rate) })
  }
  // A centre can report a different weight. Wages always use the named weights.
  r.kg ??= total_kg ?? sum(r.pluckers, (p) => p.kg)
  assert(r.kg <= teaKgLimit, 'The weigh-in total cannot exceed 10,000 kg.')
  r.total_kg = r.kg
  r.total_wages = sum(r.pluckers, (p) => p.wage)
}

// The original plot id also identifies its first planting. Later crops get new
// ids, so a rename, another planting or a late sync cannot move old yields.
export const farmZones = [
  'Nakuru highlands',
  'Rift Valley',
  'Western Kenya',
  'Central highlands',
  'Semi-arid uplands',
  'Coast',
  'Other',
]
export const workTypes = [
  'Emergence',
  'Weeding',
  'Fertilizer',
  'Herbicide',
  'Irrigation',
  'Land preparation',
  'Scouting',
  'Soil improvement',
  'Maintenance',
  'Other',
]
export const cropCategories = [
  'Seeds',
  'Fertilizer',
  'Herbicides',
  'Labour',
  'Land preparation',
  'Irrigation',
  'Pest control',
  'Transport',
  'Equipment',
  'Rent',
  'Other',
  'Inventory purchase',
]
export const seasonOf = (r) => r.season || (r.kind === 'harvest' ? r.plot : undefined)
export function seasons(rows, farm) {
  const plants = rows.filter(
    (r) =>
      !r.void &&
      !r.review &&
      ((r.kind === 'plot' && r.id === farm && r.variety && r.planted) ||
        (r.kind === 'planting' && r.plot === farm)),
  )
  return plants
    .map((r) => ({
      ...r,
      plot: farm,
      end: rows.find((e) => !e.void && e.kind === 'seasonEnd' && e.plot === farm && e.season === r.id),
    }))
    .sort((a, b) => b.planted.localeCompare(a.planted))
}
export const linkedCrop = (r, s) => r.plot === s.plot && seasonOf(r) === s.id
export function inStore(rows, harvest) {
  return round(
    (harvest.stored || 0) -
      sum(
        rows.filter((x) => !x.void && x.kind === 'cropSale' && x.batch === harvest.id),
        (x) => x.qty,
      ),
  )
}
function cropLink(rows, r) {
  const farm = rows.find((x) => x.kind === 'plot' && x.id === r.plot)
  assert(farm, 'Select the crop farm.')
  const list = seasons(rows, farm.id)
  // Accept old harvest submissions only for a single original planting.
  if (!r.season && r.kind === 'harvest' && list.length === 1 && list[0].id === farm.id) r.season = farm.id
  if (
    r.season === 'between' &&
    ['expense', 'movement', 'labour', 'fieldwork', 'task', 'draft'].includes(r.kind)
  )
    return
  const s = list.find((p) => p.id === r.season)
  assert(s, 'Choose a season belonging to this farm.')
  if (['harvest', 'seasonEnd', 'fieldwork'].includes(r.kind)) {
    assert(
      r.date >= s.planted || (r.kind === 'fieldwork' && r.activity === 'Land preparation'),
      'The activity predates planting.',
    )
    assert(!s.end || r.date <= s.end.date, 'This date is after the season closed.')
  }
  return s
}

// Checkpoints are scouting prompts. Recorded emergence and a grower's own
// schedule take precedence over estimates from the planting date.
export function careWindows(rows, s) {
  const history = rows
    .filter((x) => x.kind === 'fieldwork' && linkedCrop(x, s) && !x.void)
    .sort((a, b) => a.date.localeCompare(b.date))
  const emerged = history.find((x) => x.activity === 'Emergence')?.date
  const crop = cropProfile(s.variety)?.crop || ''
  const pulse = /[Bb]eans|Peas|Groundnuts|Green grams/.test(crop)
  const cereal = /Maize|Sweet corn|Sorghum|Millet|Wheat|Barley|Oats|Rice/.test(crop)
  const potato = crop === 'Potatoes'
  const base = emerged || s.planted
  const weedDate = s.weedOn || day(base, crop === 'Maize' ? 21 : potato ? 10 : cereal || pulse ? 14 : 7)
  const feedDate = s.feedOn || day(base, pulse ? 10 : cereal ? 21 : potato ? 18 : 14)
  const weeds = history.filter((x) => x.activity === 'Weeding')
  const feed = history.filter((x) => x.activity === 'Fertilizer')
  // Potato weed checks are dated from logged emergence, never from planting.
  const waiting = potato && !emerged && !s.weedOn && !weeds[0]
  const span = potato && emerged && !s.weedOn ? day(emerged, 20) : undefined
  const label = s.weedOn ? 'Grower plan' : emerged ? 'From emergence' : 'From planting. Confirm growth stage.'
  const list = [
    {
      activity: 'Weeding',
      date: waiting ? null : potato && !emerged && !s.weedOn ? weeds[0].date : weedDate,
      last: span,
      waiting,
      name: 'Check weeds',
      basis: waiting ? 'Waiting for emergence' : label,
      done: weeds[0],
    },
    {
      activity: 'Fertilizer',
      date: feedDate,
      name: 'Review nutrition',
      basis: s.feedOn ? 'Grower plan' : 'Review soil results and crop stage before applying.',
      done: feed[0],
    },
    {
      activity: 'Weeding',
      date: waiting ? null : day(weeds[0]?.date || weedDate, pulse ? 21 : 17),
      name: 'Recheck weeds',
      basis: 'Inspect regrowth before another pass.',
      done: weeds[1],
    },
  ]
  // Undated steps: keep only the first check, shown at the top.
  return list
    .filter((x) => x.waiting || (x.date && x.date <= s.harvest))
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
}

const keys = {
  cow: 'name tag breed birth lactation lineage status',
  event: 'cow event sire provider due until product',
  milk: 'session yields sold home calf discard price homePrice',
  block: 'name acres bushes variety pruned interval',
  plucking: 'block kg centre receipt plucker',
  payout: 'billing centre amount method reference payment',
  hive: 'name type site strength',
  inspection: 'hive strength queen brood stores pests',
  plot: 'name variety planted maturityDays harvest acres location zone weedOn feedOn',
  planting: 'plot variety planted maturityDays harvest acres weedOn feedOn',
  fieldwork: 'plot season activity startTime hours input qty unit conditions',
  soil: 'plot ph drainage fertility organic method',
  seasonEnd: 'plot season outcome',
  cropSale: 'plot season batch qty price',
  harvest: 'plot season hive product sold home stored price homePrice',
  stock: 'name unit opening threshold cost',
  movement: 'plot season stock direction qty',
  labour: 'plot season name days wage',
  task: 'plot season name assigned',
  draft: 'plot season name assigned',
  income: 'name amount method reference category',
  expense: 'plot season name amount method reference category inputQty inputUnit unitPrice',
  contact: 'name role phone email location account',
}
function add(input, rows, owner, previous) {
  const kind = input.kind
  assert(
    Object.hasOwn(keys, kind) && (owner || workerKinds.includes(kind)),
    'This activity requires an owner.',
  )
  const r = { kind }
  for (const key of ['enterprise', 'date', 'notes', ...keys[kind].split(' ')]) {
    let v = input[key]
    if (v == null || v === '') continue
    if (key !== 'yields')
      assert(
        typeof v === 'number' || (typeof v === 'string' && v.trim() && v.length <= 500),
        'Check ' + key,
      )
    r[key] = typeof v === 'string' ? v.trim() : v
  }
  const need = (...list) =>
    list.forEach((k) => assert(typeof r[k] === 'string' && r[k], 'Enter ' + k + '.'))
  const num = (k, positive = false) =>
    assert(
      numeric(r[k], positive),
      'Check ' + k + '. Enter a ' + (positive ? 'positive ' : '') + 'number with up to two decimals.',
    )
  const ref = (k) => {
    const item = rows.find((x) => x.kind === k && x.id === r[k])
    assert(item, 'Choose a registered ' + k + '.')
    return item
  }
  const choice = (k, options) => assert(options.includes(r[k]), 'Choose a valid ' + k + '.')
  const fixed = {
    cow: 'Dairy',
    event: 'Dairy',
    milk: 'Dairy',
    block: 'Tea',
    plucking: 'Tea',
    payout: 'Tea',
    hive: 'Apiary',
    inspection: 'Apiary',
    plot: 'Crops',
    planting: 'Crops', fieldwork: 'Crops', soil: 'Crops', seasonEnd: 'Crops', cropSale: 'Crops',
  }
  if (fixed[kind]) r.enterprise = fixed[kind]
  if (!['contact', 'stock'].includes(kind)) choice('enterprise', enterprises)
  else delete r.enterprise
  assert(validDate(r.date), 'Choose a valid date.')
  for (const k of ['birth', 'pruned', 'until', 'due', 'planted', 'harvest', 'weedOn', 'feedOn'])
    if (r[k]) assert(validDate(r[k]), 'Invalid date.')
  if (!['task', 'draft'].includes(kind)) assert(r.date <= today(), 'Choose today or an earlier date.')
  if (registries.includes(kind)) {
    need('name')
    assert(
      !rows.some((x) => x.kind === kind && x.name.toLowerCase() === r.name.toLowerCase()),
      'That name is already registered.',
    )
  }
  if (['expense', 'income', 'payout'].includes(kind)) {
    num('amount', true)
    choice('method', ['Cash', 'M-Pesa', 'Bank'])
    if (r.method !== 'Cash') need('reference')
    if (kind !== 'payout') need('name', 'category')
    if(kind==='expense'&&(r.inputQty!=null||r.inputUnit||r.unitPrice!=null)){
      assert(r.enterprise==='Crops','Crop input pricing requires a farm.')
      num('inputQty',true)
      need('inputUnit')
      num('unitPrice',true)
      assert(r.amount===round(r.inputQty*r.unitPrice),'The amount must match quantity times unit price.')
    }
    r.status = 'Paid'
    if (!owner) r.review = 'Pending'
  }
  if (['milk', 'harvest'].includes(kind)) {
    num('sold')
    num('home')
    if (!owner) {
      delete r.price
      delete r.homePrice
    }
    if (r.price !== undefined) num('price', true)
    if (r.homePrice !== undefined) num('homePrice', true)
  }
  const scoped = ['expense','labour','movement','task','draft'].includes(kind)
  if(scoped && r.enterprise==='Crops' && (kind!=='movement' || r.direction==='Use')){
    if(!['task','draft'].includes(kind) || r.plot || r.season)cropLink(rows,r)
  }else if(scoped){
    assert(!r.plot && !r.season,'Only crop entries can be allocated to a farm.')
  }
  switch (kind) {
    case 'cow':
      need('status', 'breed')
      r.breed = canonicalBreed(r.breed)
      if (r.breed !== canonicalBreed(previous?.breed)) choice('breed', dairyBreeds)
      if (r.lactation !== undefined) num('lactation')
      if (r.tag) assert(!rows.some((x) => x.kind === 'cow' && x.tag === r.tag), 'Ear tag already registered.')
      break
    case 'event':
      ref('cow')
      need('event')
      if (['Insemination', 'Bull service'].includes(r.event)) r.due = day(r.date, 280)
      if(r.event==='Antibiotic treatment'||r.until)checkWithdrawal(r.date,r.until)
      break
    case 'milk': {
      choice('session', ['AM', 'PM'])
      num('calf')
      num('discard')
      assert(Array.isArray(r.yields) && r.yields.length, 'Enter a yield for at least one cow.')
      const used = new Set()
      r.yields = r.yields.map(({ cow, litres }) => {
        assert(
          rows.some((x) => x.kind === 'cow' && x.id === cow) && !used.has(cow) && numeric(litres),
          'Check each cow and yield.',
        )
        assert(
          !rows.some(
            (x) =>
              x.kind === 'milk' &&
              x.date === r.date &&
              x.session === r.session &&
              x.yields.some((y) => y.cow === cow),
          ),
          'A yield for this cow and session already exists.',
        )
        used.add(cow)
        return { cow, litres }
      })
      const blocked = sum(r.yields, (y) => (withheld(rows, y.cow, r.date) ? y.litres : 0))
      assert(r.discard >= blocked, 'DO NOT SELL MILK. Set aside all ' + blocked + ' L under withdrawal.')
      assert(
        milkTotal(r) === round(r.sold + r.home + r.calf + r.discard),
        'The allocation must match the total yield.',
      )
      break
    }
    case 'block':
      r.name = capitalized(r.name)
      assert(r.acres || r.bushes, 'Enter acreage or bush count.')
      if (r.acres != null) num('acres', true)
      if (r.bushes != null) num('bushes', true)
      num('interval', true)
      assert(Number.isInteger(r.interval) && r.interval >= 7 && r.interval <= 14, 'Choose 7 to 14 days.')
      break
    case 'plucking':
      ref('block')
      need('centre', 'receipt')
      weighIn(r, input, rows)
      num('kg', true)
      assert(
        !rows.some(
          (x) =>
            x.kind === 'plucking' &&
            x.receipt === r.receipt &&
            pluckerCentre(x.centre) === r.centre,
        ),
        'This receipt already exists.',
      )
      break
    case 'payout':
      need('centre', 'payment')
      r.centre = pluckerCentre(r.centre)
      assert(r.centre, 'Choose KTDA or Green leaf as the buying centre.')
      assert(validMonth(r.billing), 'Choose a delivery month.')
      break
    case 'hive':
      need('type', 'site')
      r.site = capitalized(r.site)
      if (!r.strength && input.status === 'Inactive') r.strength = 'Inactive'
      choice('strength', [...colonyStrengths, 'Inactive', 'Absconded'])
      r.status = hiveStatus(r)
      if (r.strength === 'Inactive') delete r.strength
      break
    case 'inspection':
      ref('hive')
      need('queen', 'strength', 'brood', 'stores', 'pests')
      break
    case 'planting':
    case 'plot': {
      if (r.acres != null) num('acres', true)
      if (r.zone) choice('zone', farmZones)
      if (kind === 'plot' && !r.variety && !r.planted) {
        assert(
          !r.harvest && !r.weedOn && !r.feedOn && !r.maturityDays,
          'Add a crop before scheduling fieldwork.',
        )
        break
      }
      need('variety', 'planted')
      if (kind === 'planting') {
        const plot = ref('plot')
        if (plot.acres && r.acres) assert(r.acres <= plot.acres, 'Planted area exceeds the farm area.')
        assert(
          !seasons(rows, r.plot).some(
            (s) => s.planted === r.planted && normalCrop(s.variety) === normalCrop(r.variety),
          ),
          'That planting already exists on this farm.',
        )
      }
      if (cropProfile(r.variety)) delete r.maturityDays
      const estimate = harvestEstimate(r)
      if (estimate) r.harvest = estimate.harvest
      else {
        // Preserve queued plots from older phones if the crop has no profile.
        assert(
          !cropProfile(r.variety) && r.maturityDays == null && r.harvest >= r.planted,
          'Choose a listed crop or enter the days to maturity from the seed label.',
        )
      }
      for (const d of [r.weedOn, r.feedOn])
        if (d)
          assert(
            d >= r.planted && d <= r.harvest,
            'Choose a check date between planting and expected harvest.',
          )
      break
    }
    case 'fieldwork':
      cropLink(rows, r)
      choice('activity', workTypes)
      if (r.hours != null) num('hours', true)
      if (r.startTime)
        assert(
          typeof r.startTime === 'string' && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(r.startTime),
          'Check start time.',
        )
      if (r.qty != null) {
        num('qty', true)
        need('unit')
      }
      if (['Fertilizer', 'Herbicide'].includes(r.activity)) {
        need('input', 'unit')
        num('qty', true)
      }
      if (r.activity === 'Emergence') {
        assert(r.season !== 'between', 'Select a planting for emergence.')
        assert(
          !rows.some((x) => x.kind === 'fieldwork' && x.season === r.season && x.activity === 'Emergence'),
          'Emergence already logged.',
        )
      }
      r.name = r.activity
      break
    case 'soil':
      ref('plot')
      choice('method', ['Lab test', 'Field test', 'Observation'])
      choice('fertility', ['Low', 'Adequate', 'High', 'Unknown'])
      choice('drainage', ['Well drained', 'Slow', 'Waterlogged', 'Unknown'])
      if (r.method !== 'Observation') {
        num('ph', true)
        assert(r.ph <= 14, 'Check the soil pH.')
      } else assert(r.ph == null, 'Use a test to record measured pH.')
      if (r.organic != null) {
        num('organic')
        assert(r.organic <= 100, 'Check organic matter percentage.')
      }
      r.name = 'Soil assessment'
      break
    case 'seasonEnd': {
      const season = cropLink(rows, r)
      assert(!season.end, 'Season already closed.')
      choice('outcome', ['Harvested', 'Crop loss', 'Terminated'])
      const events = rows.filter((x) => linkedCrop(x, season) && ['harvest', 'fieldwork'].includes(x.kind))
      assert(
        events.every((x) => x.date <= r.date),
        'Choose a date after the last field activity.',
      )
      assert(r.outcome !== 'Harvested' || events.some((x) => x.kind === 'harvest'), 'Log a harvest first.')
      r.name = 'Season closed'
      break
    }
    case 'cropSale': {
      const s = cropLink(rows, r)
      const batch = rows.find((x) => x.kind === 'harvest' && x.id === r.batch && linkedCrop(x, s))
      assert(batch && batch.date <= r.date, 'Choose a harvest from this season on or before the sale date.')
      num('qty', true)
      num('price', true)
      assert(r.qty <= inStore(rows, batch), 'Sale exceeds the stored harvest.')
      r.name = batch.product + ' sale'
      break
    }
    case 'harvest':
      choice('enterprise', ['Apiary', 'Crops'])
      need('product')
      if (r.enterprise === 'Apiary') {
        ref('hive')
        delete r.plot
        delete r.season
        delete r.stored
      } else {
        cropLink(rows, r)
        if (r.stored != null) num('stored')
        delete r.hive
      }
      assert(r.home + r.sold + (r.stored || 0) > 0, 'Enter the harvest quantities.')
      break
    case 'task':
    case 'draft':
      need('name')
      if (kind === 'draft') r.review = 'Pending'
      break
    case 'labour':
      need('name')
      num('days', true)
      num('wage', true)
      break
    case 'stock':
      need('unit')
      num('opening')
      num('threshold')
      num('cost')
      break
    case 'movement': {
      const item = ref('stock')
      num('qty', true)
      choice('direction', ['Use', 'Restock'])
      if (!owner) assert(r.direction === 'Use', 'Only owners can restock.')
      if (r.direction === 'Use' && r.plot && numeric(item.cost)) r.unitCost = item.cost
      if (r.direction === 'Use') assert(stockLevel(rows, item) >= r.qty, 'Insufficient stock.')
      break
    }
  }
  return r
}

export const cowPhotoLimits = { front: 160000, side: 760000 }

// Only a revision goes in the register. The actual images travel with the queued edit.
function cowPhotoRefs(previous, edit) {
  const photos = edit.cowPhotos
  assert(photos && typeof photos === 'object' && !Array.isArray(photos), 'Choose a cow photo.')
  const refs = { ...previous }
  for (const [view, data] of Object.entries(photos)) {
    assert(
      Object.hasOwn(cowPhotoLimits, view) &&
        typeof data === 'string' && data.length <= cowPhotoLimits[view] &&
        /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(data),
      'Choose a smaller, readable front or side photo.',
    )
    refs[view] = edit.id
  }
  return refs
}

// Apply the same checks to a local draft and to the authoritative SQLite transaction.
export function change(all, m, owner) {
  const rows = visible(all)
  if (m.cowPhotos !== undefined)
    assert(owner && m.op === 'amend' && rows.some((r) => r.id === m.target && r.kind === 'cow'),
      'Only owners can edit animal photos.')
  if (m.op === 'update_rates') {
    assert(owner,'Only the owner may do this.')
    const centre=pluckerCentre(m.centre)
    assert(centre && validDate(m.effective_from) && m.effective_from>='1900-01-01','Choose a centre and valid effective date.')
    assert(numeric(m.rate_per_kg,true) && m.rate_per_kg<=10000,'Enter a rate from 0.01 to 10,000 with up to two decimal places.')
    assert(!rows.some(x=>x.kind==='teaRate' && x.centre===centre && x.effective_from===m.effective_from),'A rate already exists for this centre and date.')
    return {id:m.id,kind:'teaRate',date:today(),centre,effective_from:m.effective_from,rate_per_kg:m.rate_per_kg,updated_by:'Owner'}
  }
  if (m.op === 'add') return { ...add(m.data, rows, owner), id: m.id }
  const r = all.find((x) => x.id === m.target && !x.void)
  assert(r, 'Record no longer available.')
  if (m.op === 'complete') {
    assert(r.kind === 'task' && !r.review && !r.done, 'Task already closed.')
    return { ...r, done: today() }
  }
  assert(owner, 'Only the owner may do this.')
  if(m.op==='correct_treatment'){
    assert(r.kind==='event' && r.until && !r.review,'Choose a treatment with a withdrawal date.')
    assert((r.version||0)===m.version,'Treatment changed. Reopen the latest record.')
    assert(typeof m.reason==='string' && m.reason.trim() && m.reason.length<=500,'Enter a correction reason.')
    checkWithdrawal(m.date,m.until)
    const revised={...r, date:m.date,until:m.until,version:m.version+1,correction_reason:m.reason.trim()}
    for(const k of ['product','notes'])if(Object.hasOwn(m,k)){
      assert(typeof m[k]==='string' && m[k].length<=500,'Check product and notes.')
      revised[k]=m[k].trim()
    }
    return revised
  }
  if (m.op === 'amend') {
    assert(
      ['cow', 'hive', 'block', 'plot', 'contact'].includes(r.kind),
      'Only registry details can be changed.',
    )
    assert((r.version || 0) === m.version, 'Someone else updated this record. Reopen it to make changes.')
    const data = add(
      { ...m.data, kind: r.kind, date: r.date || today() },
      rows.filter((x) => x.id !== r.id),
      true,
      r,
    )
    if(r.kind==='plot'){
      if (all.some(x=>!x.void && x.plot===r.id)) {
        assert(r.variety===data.variety && r.planted===data.planted && r.maturityDays===data.maturityDays,
          'Keep the original planting. Use Start season for another crop.')
      }
      assert(!data.acres || !rows.some(x=>x.kind==='planting' && x.plot===r.id && x.acres>data.acres),'Check the recorded season areas.')
    }
    const result = { ...r, version: m.version + 1 }
    if (m.cowPhotos !== undefined) result.photoRefs = cowPhotoRefs(r.photoRefs, m)
    for (const key of [...keys[r.kind].split(' '), 'notes']) delete result[key]
    return { ...result, ...data, date: r.date }
  }
  if (m.op === 'approve' || m.op === 'reject') {
    assert(isReview(r), 'Already reviewed.')
    return {
      ...r,
      kind: r.kind === 'draft' ? 'task' : r.kind,
      review: m.op === 'approve' ? null : 'Rejected',
      reviewed: today(),
    }
  }
  if (m.op === 'allocate') {
    assert(
      r.enterprise === 'Crops' &&
        !r.review &&
        ['expense', 'labour', 'movement'].includes(r.kind) &&
        (r.kind !== 'movement' || r.direction === 'Use'),
      'Choose a crop cost.',
    )
    assert((r.version || 0) === m.version, 'Allocation changed. Refresh this entry.')
    const result = { ...r, plot: m.plot, season: m.season, version: m.version + 1 }
    cropLink(rows, result)
    return result
  }
  if (m.op === 'settle') {
    assert(
      r.kind === 'expense' &&
        !r.review &&
        r.status !== 'Paid' &&
        numeric(m.amount, true) &&
        validDate(m.date) &&
        m.date <= today(),
      'Check payment details.',
    )
    assert(enterprises.includes(m.enterprise), 'Choose the enterprise.')
    if(m.enterprise==='Crops')cropLink(rows,{kind:'expense',plot:m.plot,season:m.season})
    return {
      ...r,
      amount: m.amount,
      enterprise: m.enterprise,
      plot:m.enterprise==='Crops'?m.plot:undefined,
      season:m.enterprise==='Crops'?m.season:undefined,
      paidOn: m.date,
      status: 'Paid',
      originalStatus: r.status,
    }
  }
  if (m.op === 'price') {
    assert(
      ['milk', 'harvest'].includes(r.kind) && !r.price && r.sold > 0 && numeric(m.price, true),
      'Check the sale price.',
    )
    return { ...r, price: m.price }
  }
  if (m.op === 'void') {
    assert(
      !r.imported && r.kind!=='teaRate' && !registries.includes(r.kind) && !r.until && !r.review,
      'This record cannot be voided.',
    )
    if(r.kind==='planting')assert(!all.some(x=>!x.void && x.review!=='Rejected' && x.season===r.id),'This season has linked records.')
    if(r.kind==='harvest'){
      assert(!rows.some(x=>x.batch===r.id),'Void the linked sales first.')
      assert(!rows.some(x=>x.kind==='seasonEnd' && x.outcome==='Harvested' && x.season===seasonOf(r)) ||
        rows.some(x=>x.kind==='harvest' && x.id!==r.id && seasonOf(x)===seasonOf(r)),'Reopen the season before voiding its last harvest.')
    }
    if (r.kind === 'movement' && r.direction === 'Restock')
      assert(
        stockLevel(
          rows,
          rows.find((i) => i.id === r.stock),
        ) >= r.qty,
        'Stock is already in use.',
      )
    return { ...r, void: true }
  }
  throw new Error('Unknown operation.')
}

export function reminders(rows, now = today()) {
  const list = []
  const planned = byKind(rows, 'task')
  function push(date, name, enterprise, detail = '', target, crop) {
    if (!target && planned.some((t) => t.date === date && t.name === name && t.enterprise === enterprise && (!crop || !t.plot || (crop.plot===t.plot && crop.id===t.season))))
      return
    list.push({ date, name, enterprise, detail, target, ...(crop?{plot:crop.plot,season:crop.id}:{}) })
  }
  for (const t of planned) if (!t.done) {
    const cow = t.enterprise === 'Dairy' && t.assigned ? rows.find(c => c.kind === 'cow' && c.id === t.assigned) : null
    const detail = cow || (t.enterprise === 'Dairy' && uuidText.test(t.assigned)) ? cowTag(cow) : t.assigned
    push(t.date, t.name, t.enterprise, detail, t.id)
  }
  for (const c of byKind(rows, 'cow')) {
    const events = rows.filter((x) => x.cow === c.id).sort((a, b) => b.date.localeCompare(a.date))
    const service = events.find((e) => ['Insemination', 'Bull service', 'Calving'].includes(e.event))
    if (service?.due && service.due >= now) {
      for (const [d, label] of [
        [day(service.date, 21), 'Heat check'],
        [service.check || day(service.date, 60), 'Pregnancy check'],
        [day(service.due, -60), 'Dry off'],
        [service.due, 'Expected calving'],
      ]) {
        if (d >= now && !events.some((e) => e.date >= service.date && e.event === label))
          push(d, label + ' · ' + c.name, 'Dairy', cowTag(c))
      }
    }
    for (const e of events)
      if (e.until >= now)
        push(e.until, 'Hold milk · ' + c.name, 'Dairy', 'DO NOT SELL MILK through this date')
  }
  for (const block of byKind(rows, 'block')) {
    const last = rows
      .filter((x) => x.block === block.id)
      .map((x) => x.date)
      .sort()
      .at(-1)
    if (last) push(day(last, block.interval), 'Pluck ' + capitalized(block.name), 'Tea', block.interval + '-day round')
  }
  for (const farm of byKind(rows, 'plot'))
    for (const s of seasons(rows, farm.id)) {
      if (s.end) continue
      const picked = rows.some((x) => x.kind === 'harvest' && linkedCrop(x, s))
      const detail = farm.name + ' / ' + s.variety
      const first = harvestEstimate(s)?.first
      if (!picked && first && first < s.harvest && now <= s.harvest)
        push(first, 'Check maturity - ' + farm.name, 'Crops', s.variety, undefined, s)
      if (!picked) push(s.harvest, 'Harvest ' + s.variety, 'Crops', farm.name, undefined, s)
      else if (s.kind === 'planting' || farm.zone)
        push(s.harvest, 'Review final harvest - ' + s.variety, 'Crops', farm.name, undefined, s)
      if (s.harvest >= now)
        for (const w of careWindows(rows, s))
          if (!w.done && w.date && w.date >= now) push(w.date, w.name + ' - ' + detail, 'Crops', w.basis, undefined, s)
    }
  return list.sort((a, b) => a.date.localeCompare(b.date))
}

export function alerts(rows) {
  const out = []
  for (const i of byKind(rows, 'stock')) {
    const n = stockLevel(rows, i)
    if (n <= i.threshold) out.push(i.name + ' is low · ' + n + ' ' + i.unit + ' left')
  }
  const logs = byKind(rows, 'milk')
  for (const c of byKind(rows, 'cow')) {
    if (withheld(rows, c.id, today())) out.push(c.name + ' · DO NOT SELL MILK')
    for (const log of logs.filter(
      (r) => r.yields.some((y) => y.cow === c.id) && withheld(rows, c.id, r.date),
    )) {
      if (log.discard < sum(log.yields, (y) => (withheld(rows, y.cow, log.date) ? y.litres : 0)))
        out.push(
          c.name +
            ' · Review the ' +
            log.session +
            ' allocation on ' +
            log.date +
            ' against the withdrawal record.',
        )
    }
    for (const session of ['AM', 'PM']) {
      const history = logs
        .filter((r) => r.session === session && r.yields.some((y) => y.cow === c.id))
        .sort((a, b) => b.date.localeCompare(a.date))
      const [latest, ...older] = history
      if (!latest) continue
      const prev = older.filter((r) => r.date >= day(latest.date, -7))
      const value = (r) => r.yields.find((y) => y.cow === c.id).litres
      const avg = sum(prev, value) / prev.length
      if (prev.length && value(latest) < 0.8 * avg)
        out.push(
          c.name +
            ' · ' +
            session +
            ' yield down ' +
            Math.round(100 * (1 - value(latest) / avg)) +
            '% on ' +
            latest.date,
        )
    }
  }
  return out
}

export function finances(rows, month) {
  const data = [...enterprises, 'Unassigned'].map((enterprise) => ({
    enterprise,
    income: 0,
    cost: 0,
    labour: 0,
    stock: 0,
    home: 0,
    net: 0,
  }))
  const entries = []
  for (const r of rows) {
    const date = r.paidOn || r.date
    if (date?.slice(0, 7) !== month) continue
    const a = data.find((x) => x.enterprise === r.enterprise)
    if (!a) continue
    function book(field, total, name) {
      if (!total) return
      a[field] = round(a[field] + round(total))
      entries.push({ date, enterprise: r.enterprise, name, field, total: round(total), id: r.id })
    }
    if (r.kind === 'expense' && r.status === 'Paid')
      book(/labou?r|worker/i.test(r.category) ? 'labour' : 'cost', r.amount, r.name)
    if (r.kind === 'income' || r.kind === 'payout') book('income', r.amount, r.name || r.centre + ' payout')
    if (r.kind === 'cropSale') book('income', r.qty * r.price, r.name)
    if (r.kind === 'labour') book('labour', r.wage * r.days, r.name)
    if (r.kind === 'movement' && r.direction === 'Use') {
      const i = rows.find((x) => x.id === r.stock)
      if (i) book('stock', (r.unitCost??i.cost) * r.qty, i.name)
    }
    if (['milk', 'harvest'].includes(r.kind)) {
      book('income', r.sold * r.price, r.product || 'Milk sales')
      book('home', r.home * r.homePrice, r.product || 'Milk for home')
    }
  }
  for (const a of data) a.net = round(a.income - a.cost - a.labour)
  return { data, entries: entries.sort((a, b) => b.date.localeCompare(a.date)) }
}
