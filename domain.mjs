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
export function workerView(rows) {
  return visible(rows)
    .filter(
      (r) =>
        !['expense', 'income', 'contact', 'payout', 'labour', 'draft', 'weight', 'teaMonth'].includes(
          r.kind,
        ),
    )
    .map((r) =>
      Object.fromEntries(
        Object.entries(r).filter(
          ([k]) =>
            !(r.imported && k === 'notes') &&
            ![
              'owner',
              'fee',
              'price',
              'homePrice',
              'cost',
              'amount',
              'method',
              'reference',
              'photo',
              'rates',
              'author',
              'submittedBy',
              'completedBy',
              'source',
              'serial',
            ].includes(k),
        ),
      ),
    )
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
const keys = {
  cow: 'name tag breed birth lactation lineage status',
  event: 'cow event sire provider due until',
  milk: 'session yields sold home calf discard price homePrice',
  block: 'name acres bushes variety pruned interval',
  plucking: 'block kg centre receipt plucker',
  payout: 'billing centre amount method reference payment',
  hive: 'name type site strength',
  inspection: 'hive strength queen brood stores pests',
  plot: 'name variety planted maturityDays harvest',
  harvest: 'plot hive product sold home price homePrice',
  stock: 'name unit opening threshold cost',
  movement: 'stock direction qty',
  labour: 'name days wage',
  task: 'name assigned',
  draft: 'name assigned',
  income: 'name amount method reference category',
  expense: 'name amount method reference category',
  contact: 'name role phone email location account',
}
function add(input, rows, owner) {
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
  }
  if (fixed[kind]) r.enterprise = fixed[kind]
  if (!['contact', 'stock'].includes(kind)) choice('enterprise', enterprises)
  else delete r.enterprise
  assert(validDate(r.date), 'Choose a valid date.')
  for (const k of ['birth', 'pruned', 'until', 'due', 'planted', 'harvest'])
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
  switch (kind) {
    case 'cow':
      need('status', 'breed')
      if (r.lactation !== undefined) num('lactation')
      if (r.tag)
        assert(!rows.some((x) => x.kind === 'cow' && x.tag === r.tag), 'Ear tag already registered.')
      break
    case 'event':
      ref('cow')
      need('event')
      if (['Insemination', 'Bull service'].includes(r.event)) r.due = day(r.date, 280)
      if (r.event === 'Antibiotic treatment') assert(r.until >= r.date, 'Enter the last withdrawal day.')
      else delete r.until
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
      assert(r.acres || r.bushes, 'Enter acreage or bush count.')
      if (r.acres != null) num('acres', true)
      if (r.bushes != null) num('bushes', true)
      num('interval', true)
      assert(Number.isInteger(r.interval) && r.interval >= 7 && r.interval <= 14, 'Choose 7 to 14 days.')
      break
    case 'plucking':
      ref('block')
      num('kg', true)
      need('centre', 'receipt')
      assert(
        !rows.some((x) => x.kind === 'plucking' && x.receipt === r.receipt && x.centre === r.centre),
        'This receipt already exists.',
      )
      break
    case 'payout':
      need('centre', 'payment')
      assert(validMonth(r.billing), 'Choose a delivery month.')
      break
    case 'hive':
      need('type', 'site')
      if (!r.strength && input.status === 'Inactive') r.strength = 'Inactive'
      choice('strength', [...colonyStrengths, 'Inactive', 'Absconded'])
      r.status = hiveStatus(r)
      if (r.strength === 'Inactive') delete r.strength
      break
    case 'inspection':
      ref('hive')
      need('queen', 'strength', 'brood', 'stores', 'pests')
      break
    case 'plot': {
      need('variety', 'planted')
      if (cropProfile(r.variety)) delete r.maturityDays
      const estimate = harvestEstimate(r)
      if (estimate) r.harvest = estimate.harvest
      else {
        // Preserve queued plots from older phones if the crop has no profile.
        assert(!cropProfile(r.variety) && r.maturityDays == null && r.harvest >= r.planted,
          'Choose a listed crop or enter the days to maturity from the seed label.')
      }
      break
    }
    case 'harvest':
      choice('enterprise', ['Apiary', 'Crops'])
      need('product')
      if (r.enterprise === 'Apiary') {
        ref('hive')
        delete r.plot
      } else {
        ref('plot')
        delete r.hive
      }
      assert(r.home + r.sold > 0, 'Enter the harvest quantities.')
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
  if (m.op === 'add') return { ...add(m.data, rows, owner), id: m.id }
  const r = all.find((x) => x.id === m.target && !x.void)
  assert(r, 'Record no longer available.')
  if (m.op === 'complete') {
    assert(r.kind === 'task' && !r.review && !r.done, 'Task already closed.')
    return { ...r, done: today() }
  }
  assert(owner, 'Only the owner may do this.')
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
    )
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
    return {
      ...r,
      amount: m.amount,
      enterprise: m.enterprise,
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
      !r.imported && !registries.includes(r.kind) && !r.until && !r.review,
      'This record cannot be voided.',
    )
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
  function push(date, name, enterprise, detail = '', target) {
    if (!target && planned.some((t) => t.date === date && t.name === name && t.enterprise === enterprise))
      return
    list.push({ date, name, enterprise, detail, target })
  }
  for (const t of planned) if (!t.done) push(t.date, t.name, t.enterprise, t.assigned, t.id)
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
          push(d, label + ' · ' + c.name, 'Dairy', c.id)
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
    if (last) push(day(last, block.interval), 'Pluck ' + block.name, 'Tea', block.interval + '-day round')
  }
  for (const p of byKind(rows, 'plot')) {
    if (rows.some((x) => x.plot === p.id)) continue
    const estimate = harvestEstimate(p)
    if (estimate && estimate.harvest === p.harvest && estimate.first < p.harvest && now <= p.harvest)
      push(estimate.first, 'Check maturity · ' + p.name, 'Crops', p.variety)
    push(p.harvest, 'Harvest ' + p.variety, 'Crops', p.name)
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
    if (r.kind === 'labour') book('labour', r.wage * r.days, r.name)
    if (r.kind === 'movement' && r.direction === 'Use') {
      const i = rows.find((x) => x.id === r.stock)
      if (i) book('stock', i.cost * r.qty, i.name)
    }
    if (['milk', 'harvest'].includes(r.kind)) {
      book('income', r.sold * r.price, r.product || 'Milk sales')
      book('home', r.home * r.homePrice, r.product || 'Milk for home')
    }
  }
  for (const a of data) a.net = round(a.income - a.cost - a.labour)
  return { data, entries: entries.sort((a, b) => b.date.localeCompare(a.date)) }
}
