import React, { useState, useEffect } from 'react'
import {
  Camera,
  Check,
  Trash2,
  ArrowRight,
  ClipboardList,
  Milk,
  Sprout,
  Package,
  Wallet,
  CalendarPlus,
  HeartPulse,
  UserRound,
  Coins,
  Plus,
} from 'lucide-react'
import { TeaShoot, Bee } from './art'
import {
  byKind,
  round,
  sum,
  today,
  validDate,
  validMonth,
  numeric,
  withheld,
  enterprises,
  registries,
  workerKinds,
  stockLevel,
  colonyStrengths,
  cropNames,
  day, maxWithdrawalDays,
  dairyBreeds,
  farmZones, workTypes, cropCategories, seasons, seasonOf, inStore,
  cropProfile,
  harvestEstimate,
} from '../domain.mjs'
import {
  Modal,
  kinds,
  titles,
  fmt,
  num,
  kes,
  named,
  quantity,
  label,
  Panel,
  Empty,
  Records,
  Filter,
  order,
  monthName,
} from './common'
import { api } from './store'
import { accountErrors, EntryForm, Field } from './fields'
import { CowPhotoFields } from './cow-photo-fields'
import { TeaFields, TeaIntro, teaDelivery } from './tea-fields'

const date = (key, title, value) => [key, title, 'date', value]
const text = (key, title, value) => [key, title, 'text', value]
const number = (key, title, value) => [key, title, 'number', value]
const options = (key, title, o) => [key, title, o]
const name = text('name', 'Name')
const enterprise = options('enterprise', 'Enterprise', enterprises)
const amount = number('amount', 'Amount (KES)')
const payment = [
  amount,
  options('method', 'Payment method', ['Cash', 'M-Pesa', 'Bank']),
  text('reference?', 'Reference'),
]
function paymentErrors(data) {
  const errors = {}
  const { date, name, category, billing, method, reference } = Object.fromEntries(data)
  if (date !== undefined && !validDate(date)) errors.date = 'Choose a valid date.'
  else if (date > today()) errors.date = 'Choose today or an earlier date.'
  if (name !== undefined && !name.trim()) errors.name = 'Enter a short description.'
  if (category !== undefined && !category.trim()) errors.category = 'Enter an income category.'
  if (billing !== undefined && !validMonth(billing)) errors.billing = 'Choose a delivery month.'
  for (const key of ['amount', 'price']) {
    if (!data.has(key)) continue
    const value = Number(data.get(key))
    const label = key === 'amount' ? 'an amount' : 'a sale price'
    if (!data.get(key)) errors[key] = 'Enter ' + label + ' in KES.'
    else if (value <= 0) errors[key] = 'Enter ' + label + ' greater than zero.'
    else if (value > 1e9) errors[key] = 'Enter ' + label + ' of KES 1,000,000,000 or less.'
    else if (!numeric(value, true)) errors[key] = 'Use up to two decimal places.'
  }
  if (method && method !== 'Cash' && !reference?.trim())
    errors.reference = 'Enter the ' + method + ' transaction reference.'
  return errors
}
const strength = options('strength', 'Colony strength', [...colonyStrengths, 'Absconded'])
const fields = {
  cow: [
    text('name', 'Name or animal ID'),
    text('tag?', 'Ear tag'),
    options('breed', 'Breed', [['', 'Choose breed'], ...dairyBreeds]),
    options('status', 'Status', ['Milking', 'Dry', 'Heifer', 'Calf', 'Pregnant', 'Active', 'Unspecified']),
    date('birth?', 'Birth date'),
    number('lactation?', 'Lactation number'),
    text('lineage?', 'Lineage'),
  ],
  event: [
    options('cow', 'Animal', 'cow'),
    options('event', 'Event', [
      'Insemination',
      'Bull service',
      'Heat',
      'Heat check',
      'Pregnancy check',
      'Dry off',
      'Calving',
      'Vaccination',
      'Deworming',
      'Tick control',
      'Antibiotic treatment',
      'Feeding',
      'Other treatment',
    ]),
  ],
  block: [
    text('name', 'Block name'),
    number('acres?', 'Acres'),
    number('bushes?', 'Bush count'),
    text('variety?', 'Clone or variety'),
    date('pruned?', 'Last pruned'),
    number('interval', 'Plucking interval (days)', 10),
  ],
  plucking: [options('block', 'Tea block', 'block')],
  payout: [
    options('centre', 'Buying centre', ['KTDA', 'Green leaf']),
    options('payment', 'Type', ['Monthly', 'Annual bonus']),
    ['billing', 'Delivery month', 'month'],
    ...payment,
  ],
  hive: [
    text('name', 'Hive ID'),
    options('type', 'Type', ['Langstroth', 'Kenya Top Bar']),
    text('site', 'Site'),
    options('strength', 'Colony status', ['Inactive', ...colonyStrengths, 'Absconded']),
  ],
  inspection: [
    options('hive', 'Hive', 'hive'),
    strength,
    options('queen', 'Queen', ['Present', 'Absent', 'Uncertain']),
    text('brood', 'Brood pattern'),
    text('stores', 'Honey and pollen stores'),
    text('pests', 'Pests or none'),
  ],
  plot: [
    text('name', 'Plot or bed'),
    text('variety', 'Crop and variety'),
    date('planted', 'Planting date'),
  ],
  stock: [
    text('name', 'Item name'),
    text('unit', 'Unit (kg, bags, etc.)'),
    number('opening', 'Opening quantity', 0),
    number('threshold', 'Reorder level', 0),
    number('cost', 'Cost per unit (KES)'),
  ],
  movement: [
    options('stock', 'Stock item', 'stock'),
    options('direction', 'Movement', ['Use', 'Restock']),
    number('qty', 'Quantity'),
    enterprise,
  ],
  labour: [name, enterprise, number('days', 'Days worked', 1), number('wage', 'Daily wage paid (KES)')],
  task: [text('name', 'Task'), enterprise, text('assigned?', 'Assigned to')],
  draft: [text('name', 'Suggested task'), enterprise, text('assigned?', 'Assigned to')],
  contact: [
    name,
    text('role', 'Role'),
    text('phone?', 'Phone'),
    text('email?', 'Email'),
    text('location?', 'Location'),
    text('account?', 'Account reference'),
  ],
  expense: [
    text('name', 'Description'),
    enterprise,
    options('category', 'Category', [
      'Dairy Meal',
      'Hay',
      'Mineral / Lick',
      'Calf Pellets',
      'Labor / Workers',
      'Transport',
      'Fertilizer & Planting',
      'Veterinary',
      'Equipment',
      'Co-op / Other',
    ]),
    ...payment,
  ],
  income: [text('name', 'Description'), enterprise, text('category', 'Category'), ...payment],
  worker: [text('name', 'Worker name'), ['password', 'New password (10+ characters)', 'password']],
  price: [number('price', 'Sale price per unit (KES)')],
  settle: [enterprise, amount],
}
const cropFields = {
  planting: [
    text('variety', 'Crop and variety'),
    date('planted', 'Planted or transplanted'),
    number('acres?', 'Planted acres'),
  ],
  fieldwork: [
    options('activity', 'Work completed', workTypes),
    ['startTime?', 'Start time (EAT)', 'time'],
    number('hours?', 'Hours worked'),
    text('input?', 'Product or material'),
    number('qty?', 'Quantity used'),
    text('unit?', 'Unit (kg, L, bags)'),
    text('conditions?', 'Weather and ground conditions'),
  ],
  soil: [
    options('method', 'Assessment', ['Lab test', 'Field test', 'Observation']),
    options('fertility', 'Fertility', ['Unknown', 'Low', 'Adequate', 'High']),
    options('drainage', 'Drainage', ['Unknown', 'Well drained', 'Slow', 'Waterlogged']),
    number('organic?', 'Organic matter (%)'),
  ],
  seasonEnd: [options('outcome', 'Season result', ['Harvested', 'Crop loss', 'Terminated'])],
  cropSale: [number('qty', 'Sold from storage (kg)'), number('price', 'Price received (KES/kg)')],
  allocate: [],
}
function cropInputs(list, kind, v, rows) {
  if (kind === 'plot') {
    if (v.id && !v.variety) list.splice(1)
    else if (!v.id) {
      list.splice(1, 0, options('landOnly', 'First season', ['Plant now', 'Register land only']))
      if (v.landOnly === 'Register land only') list.splice(2)
    }
    list.push(
      text('location?', 'Locality and county'),
      options('zone?', 'Growing region', [['', 'Choose a region'], ...farmZones]),
      number('acres?', 'Farm area (acres)'),
    )
  }
  if (kind === 'planting' || (kind === 'plot' && list.some(([k]) => k === 'variety'))) {
    if (v.variety?.trim() && !cropProfile(v.variety))
      list.push(number('maturityDays', 'Days to maturity on seed label'))
    list.push(date('weedOn?', 'First weed check'), date('feedOn?', 'Fertilizer review'))
  }
  if (kind === 'soil' && v.method !== 'Observation') list.splice(1, 0, number('ph', 'Measured soil pH'))
  if (kind === 'fieldwork' && ['Fertilizer', 'Herbicide'].includes(v.activity)) {
    list = list.map(([k, ...rest]) => [['input?', 'unit?', 'qty?'].includes(k) ? k.slice(0, -1) : k, ...rest])
  }
  const crop = kind === 'harvest' ? v.enterprise !== 'Apiary' : v.enterprise === 'Crops'
  const scoped =
    Object.hasOwn(cropFields, kind) ||
    (crop &&
      (['expense', 'labour', 'harvest', 'settle'].includes(kind) ||
        (kind === 'movement' && v.direction !== 'Restock') ||
        (['task', 'draft'].includes(kind) && v.plot)))
  if (!scoped) return list
  if (kind === 'expense') {
    list[list.findIndex(([key]) => key === 'category')] = options('category', 'Crop cost', cropCategories)
    list.splice(
      list.findIndex(([key]) => key === 'amount'),
      0,
      number('inputQty?', 'Quantity bought'),
      text('inputUnit?', 'Unit (bag, kg, L)'),
      number('unitPrice?', 'Price per unit (KES)'),
    )
  }
  const farms = byKind(rows, 'plot')
  const choices = seasons(rows, v.plot)
  const fields = [options('plot', 'Crop farm', [['', 'Select farm'], ...farms.map((f) => [f.id, f.name])])]
  if (!['soil', 'planting'].includes(kind)) {
    const select = [
      ['', 'Select a season'],
      ...choices
        .filter((s) => kind !== 'seasonEnd' || !s.end)
        .map((s) => [s.id, s.variety + ' / ' + s.planted + (s.end ? ' (closed)' : '')]),
    ]
    if (!['harvest', 'seasonEnd', 'cropSale'].includes(kind)) select.push(['between', 'Between seasons'])
    fields.push(options('season', 'Crop season', select))
  }
  if (kind === 'cropSale')
    fields.push(
      options('batch', 'Stored harvest', [
        ['', 'Choose harvest'],
        ...rows
          .filter(
            (r) =>
              r.kind === 'harvest' && r.plot === v.plot && seasonOf(r) === v.season && inStore(rows, r) > 0,
          )
          .map((r) => [r.id, r.date + ' / ' + r.product + ' / ' + inStore(rows, r) + ' kg']),
      ]),
    )
  if (kind === 'harvest') list.push(number('stored', 'Stored for later sale (kg)', 0))
  const i = list.findIndex(([key]) => key === 'enterprise')
  list.splice(i + 1, 0, ...fields)
  return list
}
function makeFields(kind, v, owner, rows) {
  let list = [...(fields[kind] || cropFields[kind] || [])]
  if (v.method && v.method !== 'Cash')
    list = list.map((field) =>
      field[0] === 'reference?' ? text('reference', 'Transaction reference') : field,
    )
  if (kind === 'event') {
    if (['Insemination', 'Bull service'].includes(v.event || 'Insemination'))
      list.push(text('sire?', 'Sire'), text('provider?', 'Provider'))
    if (['Antibiotic treatment','Other treatment'].includes(v.event)) list.push(text('product?', 'Treatment product'),date(v.event==='Antibiotic treatment'?'until':'until?', 'Last withdrawal day'))
  }
  if (kind === 'movement' && !owner) list[1] = options('direction', 'Movement', ['Use'])
  if (kind === 'harvest') {
    list.push(options('enterprise', 'Enterprise', ['Crops', 'Apiary']))
    if (v.enterprise === 'Apiary')
      list.push(options('hive', 'Hive', 'hive'), options('product', 'Product', ['Honey', 'Beeswax']))
    else list.push(text('product', 'Crop'))
  }
  if (kind === 'milk') list.push(options('session', 'Session', ['AM', 'PM']))
  if (['harvest', 'milk'].includes(kind)) {
    const u = kind === 'milk' ? 'L' : 'kg'
    list.push(number('sold', 'Sold (' + u + ')', 0), number('home', 'Home (' + u + ')', 0))
    if (kind === 'milk')
      list.push(number('calf', 'Calves (L)', 0), number('discard', 'Set aside (L)', 0))
    if (owner)
      list.push(
        number('price?', 'Sale price (KES/' + u + ')'),
        number('homePrice?', 'Home value (KES/' + u + ')'),
      )
  }
  return cropInputs(list,kind,v,rows)
}
function Input({ field, rows, values, update, kind }) {
  const [code, title, type, initial] = field
  const key = code.replace('?', ''),
    v = values[key] ?? initial
  const attrs = {
    name: key,
    required: !code.endsWith('?'),
    value: v ?? '',
    onChange: (e) => update(key, e.target.value),
  }
  if(kind==='expense' && values.enterprise==='Crops' && key==='amount' && Number(values.inputQty)>0 && Number(values.unitPrice)>0){
    attrs.value=round(Number(values.inputQty)*Number(values.unitPrice))
    attrs.readOnly=true
  }
  const choices = Array.isArray(type)
    ? key === 'breed' && v && !dairyBreeds.includes(v) ? [...type, v] : type
    : registries.includes(type)
      ? byKind(rows, type).map((r) => [r.id, r.name])
      : null
  if (choices && !v && choices.length)
    attrs.value = Array.isArray(choices[0]) ? choices[0][0] : choices[0]
  if (['plot','planting'].includes(kind) && key === 'variety')
    return (
      <div>
        <Field label={title}>
          <input {...attrs} type="text" list="crop-names" placeholder="Choose or type a crop" maxLength={500} />
        </Field>
        <datalist id="crop-names">
          {cropNames.map((crop) => <option value={crop} key={crop} />)}
        </datalist>
      </div>
    )
  if (key === 'maturityDays')
    return (
      <Field label={title} hint="This crop has no preset. Enter a whole number of days.">
        <input {...attrs} type="number" min="1" max="3650" step="1" inputMode="numeric" />
      </Field>
    )
  return (
    <Field label={title} optional={!attrs.required}>
      {choices ? (
        <select {...attrs}>
          {choices.map((item) => (
            <option key={String(item)} value={Array.isArray(item) ? item[0] : item}>
              {Array.isArray(item) ? item[1] : item}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={type}
          {...attrs}
          min={key==='until'?values.date:type === 'number' ? '0' : undefined}
          max={key==='until'&&validDate(values.date)?day(values.date,maxWithdrawalDays):undefined}
          step={type === 'number' ? '.01' : undefined}
          inputMode={type === 'number' ? 'decimal' : undefined}
          minLength={type === 'password' ? 10 : undefined}
          maxLength={type === 'password' ? 128 : kind === 'worker' ? 60 : 500}
          autoComplete={type === 'password' ? 'new-password' : undefined}
        />
      )}
    </Field>
  )
}
function HarvestEstimate({ plot }) {
  const estimate = harvestEstimate({ ...plot, maturityDays: Number(plot.maturityDays) })
  return (
    <div className="full harvest-estimate" aria-live="polite">
      <span>Expected harvest</span>
      {estimate ? (
        <>
          <strong>{fmt(estimate.harvest)}</strong>
          {estimate.min !== estimate.max && (
            <span>Window · {fmt(estimate.first)} – {fmt(estimate.last)}</span>
          )}
          <span>{estimate.crop} · {estimate.min === estimate.max ? estimate.days :
            estimate.min + '–' + estimate.max} days · {estimate.source}</span>
        </>
      ) : (
        <span>{!plot.variety?.trim() || !plot.planted
          ? 'Choose a crop and planting date for an estimate.'
          : 'Enter the days to maturity for an estimate.'}</span>
      )}
    </div>
  )
}
function MilkGrid({ rows, values, update }) {
  const cows = byKind(rows, 'cow')
  const locked = (c) => withheld(rows, c.id, values.date)
  const total = sum(cows, (c) => values[c.id]),
    blocked = sum(cows.filter(locked), (c) => values[c.id])
  const remain = round(total - sum(['sold', 'home', 'calf', 'discard'], (k) => values[k]))
  return (
    <div className="full milk-grid">
      <div className="spread">
        <b>Yield per animal</b>
        <small>Leave unmilked animals blank</small>
      </div>
      {cows.map((c) => (
        <label key={c.id}>
          <span>
            {c.name}
            {locked(c) && <small className="danger"> · DO NOT SELL MILK</small>}
          </span>
          <input
            aria-label={c.name}
            value={values[c.id] ?? ''}
            onChange={(e) => update(c.id, e.target.value)}
            type="number"
            min="0"
            step=".01"
            inputMode="decimal"
            name={'cow-' + c.id}
            placeholder="—"
          />{' '}
          L
        </label>
      ))}
      <div className="spread">
        <b>Total {num(total)} L</b>
        <button
          type="button"
          className="link"
          onClick={() => {
            update(
              'sold',
              Math.max(0, round(total - blocked - (+values.home || 0) - (+values.calf || 0))),
            )
            update('discard', blocked)
          }}
        >
          Allocate balance to sales
        </button>
      </div>
      {blocked > 0 && <p className="danger">Set aside at least {num(blocked)} L under withdrawal.</p>}
      {remain !== 0 && <small>{num(remain)} L left to allocate</small>}
    </div>
  )
}
async function photoString(file) {
  if (!file?.size) return
  if (file.size > 1200000 || !['image/jpeg', 'image/webp', 'image/png'].includes(file.type)) {
    const bitmap = await createImageBitmap(file)
    const canvas = document.createElement('canvas'),
      ratio = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.round(bitmap.width * ratio)
    canvas.height = Math.round(bitmap.height * ratio)
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const photo = canvas.toDataURL('image/jpeg', 0.74)
    if (photo.length > 1800000) throw Error('Take a smaller receipt photo.')
    return photo
  }
  return new Promise((ok, err) => {
    const f = new FileReader()
    f.onload = () => ok(f.result)
    f.onerror = err
    f.readAsDataURL(file)
  })
}
export function Form({ ctx, kind, initial = {} }) {
  const { rows, owner, open, store, close, notify } = ctx
  const [drafts, setDrafts] = useState({})
  const preparing = Object.values(drafts).some((draft) => draft?.loading)
  const [v, set] = useState({
    date: today(),
    session: new Date().getUTCHours() >= 9 && new Date().getUTCHours() < 21 ? 'PM' : 'AM',
    billing: ctx.month,
    ...(kind==='harvest'?{enterprise:'Crops'}:{}),
    ...initial,
    ...(kind === 'hive' && !initial.strength ? { strength: 'Inactive' } : {}),
    ...Object.fromEntries((initial.yields || []).map((y) => [y.cow, String(y.litres)])),
  })
  const [error, fail] = useState(''),
    [busy, setBusy] = useState(false)
  const update = (key, val) => set((old) => ({
    ...old, [key]: val,
    ...(key==='variety'?{maturityDays:''}:{}),
    ...(key==='enterprise'?{plot:'',season:'',batch:'',category:'',product:''}:{}),
    ...(key==='plot'?{season:'',batch:'',product:''}:{}),
    ...(key==='season'?{batch:'',...(kind==='harvest'?{product:seasons(rows,old.plot).find(s=>s.id===val)?.variety||''}:{})}:{}),
  }))
  const list = makeFields(kind, v, owner, rows)
  const action = {
    worker: ctx.worker ? 'Update worker login' : 'Create worker login',
    price: 'Confirm sale price',
    settle: 'Confirm payment',
    expense: owner ? 'Record expense' : 'Send for review',
    income: 'Record income',
    payout: 'Record tea payout',
  }[kind]
  const special = ['worker', 'price', 'settle', 'allocate'].includes(kind)
  const editing = initial.id && registries.includes(kind)
  const title = editing ? 'Edit ' + (kind === 'cow' ? initial.name : kinds[kind].toLowerCase()) : titles[kind]
  if (!editing && !['worker', 'price','allocate','planting'].includes(kind))
    list.unshift(
      date(
        'date',
        ['task', 'draft'].includes(kind) ? 'Due date' : kind === 'settle' ? 'Paid on' : 'Date',
      ),
    )
  const missing =
    kind === 'milk' && !byKind(rows, 'cow').length
      ? 'cow'
      : list.find((f) => registries.includes(f[2]) && !byKind(rows, f[2]).length)?.[2]
  const file = ['plucking', 'income', 'expense', 'payout'].includes(kind)
  async function save(form, report) {
    if (busy || preparing) return
    fail('')
    setBusy(true)
    try {
      const data = { kind }
      for (const [code, , type] of list) {
        const key = code.replace('?', ''),
          val = form.get(key)
        if (key === 'reference' && !val?.trim()) continue
        if (val !== null && val !== '') data[key] = type === 'number' ? Number(val) : val
      }
      if (kind==='planting')data.date=data.planted<=today()?data.planted:today()
      if (kind==='plot' && data.variety || kind==='planting') {
        const estimate = harvestEstimate(data)
        if (!estimate) throw Error('Check the crop, planting date and maturity period.')
        data.harvest = estimate.harvest
      }
      if (form.get('notes')?.trim()) data.notes = form.get('notes')
      if (kind === 'plucking') Object.assign(data, teaDelivery(form, initial.plucker))
      if (kind === 'milk')
        data.yields = byKind(rows, 'cow')
          .filter((c) => v[c.id] !== undefined && v[c.id] !== '')
          .map((c) => ({ cow: c.id, litres: Number(v[c.id]) }))
      if (kind === 'worker') {
        await api('worker', data)
        await store.sync()
      } else if (editing) {
        const edit = { data, op: 'amend', target: initial.id, version: initial.version || 0 }
        const changes = Object.entries(drafts).filter(([, draft]) => draft?.data)
        if (changes.length)
          edit.cowPhotos = Object.fromEntries(changes.map(([view, draft]) => [view, draft.data]))
        await store.submit(edit)
      } else if (special) await store.submit({ ...data, op: kind, target: initial.id, ...(kind==='allocate'?{version:initial.version||0}:{}) })
      else {
        let photo = initial.retry?.photo
        if (form.get('photo')?.size) {
          try {
            photo = await photoString(form.get('photo'))
          } catch {
            report({ photo: 'Choose a smaller, readable JPEG, PNG or WebP receipt photo.' })
            setBusy(false)
            return
          }
        }
        await store.submit({ op: 'add', data, photo }, initial.retry?.id)
      }
      close()
      if (!editing && !special && kind !== 'task' && kind !== 'draft')
        ctx.setMonth(data.date.slice(0, 7))
      notify(
        kind === 'draft' || (!owner && kind === 'expense')
          ? 'Saved for owner review.'
          : ctx.offline
            ? 'Saved on this device.'
            : 'Saved.',
      )
    } catch (e) {
      fail(e.message)
      setBusy(false)
    }
  }
  return (
    <Modal title={title} close={close}>
      {kind === 'plucking' && <TeaIntro owner={owner} />}
      {missing ? (
        <Empty text={'Register a ' + (missing === 'cow' ? 'cow' : missing) + ' first.'}>
          {owner && (
            <button type="button" className="primary" onClick={() => open(missing)}>
              {titles[missing]}
            </button>
          )}
        </Empty>
      ) : (
        <EntryForm
          className={action ? 'single-column' : undefined}
          validate={kind === 'worker' ? accountErrors : action ? paymentErrors : undefined}
          onSave={save}
        >
          {initial.retry && (
            <p className="warn">
              {initial.retry.problem} Save to replace the rejected entry.
              {initial.retry.photo ? ' The original photo will be kept unless you replace it.' : ''}
            </p>
          )}
          {kind === 'worker' && (
            <p>
              Set up or replace the worker login. Changing it signs out the previous worker when they
              reconnect.
            </p>
          )}
          {kind === 'settle' && (
            <p>
              Enter the date and amount you paid for <strong>{initial.name}</strong>.
            </p>
          )}
          {kind === 'price' && (
            <p>
              {initial.sold} {initial.kind === 'milk' ? 'L' : 'kg'} sold. The sale will count as cash
              received on {fmt(initial.date)}.
            </p>
          )}
          {kind==='planting' && <p>Start a new crop without changing earlier seasons. Optional review dates override the scouting calendar.</p>}
          {kind==='fieldwork' && <p>Record the work done. Log its cost once under expenses, labour or stock used.</p>}
          {kind==='seasonEnd' && <p>Close only after the last picking. You can still log costs and sell stored produce.</p>}
          {kind==='soil' && <p>Use a dated result after harvest. Observations alone cannot establish soil pH.</p>}
          {kind==='allocate' && <p>Assign {initial.name || 'this cost'} to one farm and season. This does not create another expense.</p>}
          {kind==='expense' && v.enterprise==='Crops' && <p>Enter an amount or fill all three unit pricing fields. Use Inventory purchase for goods issued through stock. Log wages here or in Labour, once per payment.</p>}
          {kind === 'movement' && (
            <p>
              Usage allocates input cost to an enterprise. Record the cash purchase once under Expenses.
            </p>
          )}
          {['milk', 'harvest'].includes(kind) && owner && (
            <p>Enter a sale price only for money received. Home use is valued separately.</p>
          )}
          {kind === 'expense' && (
            <p>{owner ? 'Log a paid expense.' : 'The owner will review this expense before posting.'}</p>
          )}
          {owner && editing && kind === 'cow' && (
            <CowPhotoFields originals={ctx.herdPhotos[initial.id]} drafts={drafts}
              setDrafts={setDrafts} busy={busy} />
          )}
          <div className="formgrid">
            {list.map((field, i) => (
              <React.Fragment key={field[0]}>
                <Input {...{ field, rows, values: v, update, kind }} />
                {kind === 'milk' && i === 1 && <MilkGrid {...{ rows, values: v, update }} />}
              </React.Fragment>
            ))}
            {kind === 'plucking' && <TeaFields initial={initial} owner={owner} rows={rows} date={v.date}/>}
            {['plot','planting'].includes(kind) && list.some(([k])=>k==='variety') && <HarvestEstimate plot={v} />}
            {!special && (
              <Field className="full" label="Notes" optional>
                <textarea name="notes" maxLength="500" defaultValue={initial.notes} />
              </Field>
            )}
            {file && (
              <Field
                className="full"
                label={
                  <>
                    Receipt photo <small>optional · large images are compressed</small>
                  </>
                }
              >
                <input type="file" accept="image/jpeg,image/png,image/webp" name="photo" />
              </Field>
            )}
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <footer>
            {!action && (
              <button type="button" className="secondary" onClick={close}>
                Cancel
              </button>
            )}
            <button type="submit" className="primary" disabled={busy || preparing}>
              <Check size={17} />
              {action || (kind === 'milk' ? 'Save session' : 'Save')}
            </button>
          </footer>
        </EntryForm>
      )}
    </Modal>
  )
}
const quick = [
  ['milk', Milk],
  ['plucking', TeaShoot],
  ['inspection', Bee],
  ['harvest', Sprout],
  ['event', HeartPulse],
  ['task', CalendarPlus],
  ['expense', Wallet],
  ['income', Coins],
  ['movement', Package],
  ['labour', UserRound],
  ['payout', TeaShoot],
  ['draft', ClipboardList],
]
export function Quick({ ctx }) {
  return (
    <div className="quick">
      {quick
        .filter(([key]) => ctx.owner || workerKinds.includes(key))
        .map(([k, Icon]) => (
          <button type="button" key={k} onClick={() => ctx.open(k)}>
            <Icon />
            {titles[k]}
          </button>
        ))}
    </div>
  )
}
export function Detail({ ctx, item: r }) {
  const { rows, open, close, owner, submit } = ctx
  const side = r.kind === 'cow' && ctx.herdPhotos[r.id]?.side
  const estimated = r.kind === 'plot' && harvestEstimate(r)?.harvest === r.harvest
  const [photo, set] = useState(''),
    [confirm, ask] = useState(false)
  const related = order(
    rows.filter(
      (x) =>
        [x.cow, x.block, x.plot, x.hive, x.stock, x.season, x.batch].includes(r.id) ||
        x.yields?.some((y) => y.cow === r.id),
    ),
  )
  const labels = {
    harvest: 'Expected harvest',
    inputQty:'Quantity bought',inputUnit:'Purchase unit',unitPrice:'Unit price (KES)',startTime:'Start time (EAT)',
    plot:'Crop farm',season:'Season',ph:'Soil pH', stored:'Stored at harvest (kg)',unitCost:'Cost per unit (KES)',
    maturityDays: 'Days to maturity',
    kg: r.kind === 'plucking' ? 'Total (kg)' : 'Weight (kg)',
    plucker: 'Plucker note',
    total_wages: 'Total wages',
    price: 'Unit price (KES)',
    fee: 'Fee (KES)',
    check: 'Check date',
    due: 'Estimated calving',
    homePrice: 'Unit home value (KES)',
    until: 'Last withdrawal day',
    month: 'Period',
    ktda: 'KTDA (kg)',
    green: 'Green leaf (kg)',
    home: 'Home use',
    discard: 'Set aside',
    amount: 'Amount (KES)',
    cost: 'Unit cost (KES)',
    id: 'Record ID',
    tag: 'Tag number',
  }
  const fields = Object.entries(r).filter(
    ([k, x]) =>
      x != null && !(estimated && k === 'harvest') &&
      !(r.kind === 'plucking' && (k === 'total_kg' || (!owner && ['plucker', 'total_wages'].includes(k)))) &&
      !['withdrawal_conflict','treatment_ids','edited_by','correction_reason','photo', 'photoRefs', 'name', 'kind', 'rates', 'yields', 'pluckers', 'imported', 'day'].includes(k),
  )
  function detail([k, x]) {
    let value = registries.includes(k) ? named(rows, x) : String(x)
    if (r.kind === 'task' && k === 'date' && !r.done && x < today()) value = fmt(x) + ' · Overdue'
    if (r.kind === 'plucking' && k === 'total_wages') value = 'KSh ' + num(x)
    if(k==='season'){
      const s=seasons(rows,r.plot).find(x=>x.id===r.season)
      value=s?s.variety+' / '+s.planted:'Between seasons'
    }
    if (r.kind === 'cow' && k === 'uploadedAt') value = new Date(x).toLocaleString('en-KE')
    return (
      <React.Fragment key={k}>
        <dt>{labels[k] || k.replace(/[A-Z]/g, (s) => ' ' + s.toLowerCase())}</dt>
        <dd>{value}</dd>
      </React.Fragment>
    )
  }
  return (
    <Modal title={label(r, rows)} close={close}>
      {r.withdrawal_conflict && <p className="warn" role="alert">Withdrawal conflict · Check this milk session against the treatment history.</p>}
      {estimated && <HarvestEstimate plot={r} />}
      {side && <figure className="animal-profile"><img src={side} alt={`Side profile of ${r.name || r.tag || "animal"}`} /></figure>}
      <dl className={side ? "cow-details" : undefined}>
        {fields.map(detail)}
        {owner && r.kind === 'plucking' && r.pluckers?.map((entry, index) => (
          <React.Fragment key={index}>
            <dt>{entry.name}</dt>
            <dd>{num(entry.kg)} kg × KSh {num(entry.rate_per_kg)} = KSh {num(entry.wage)}</dd>
          </React.Fragment>
        ))}
        {r.kind === 'stock' && (
          <>
            <dt>Available</dt>
            <dd>
              {stockLevel(rows, r)} {r.unit}
            </dd>
          </>
        )}
        {r.yields?.map((y) => (
          <React.Fragment key={y.cow}>
            <dt>{named(rows, y.cow)}</dt>
            <dd>{num(y.litres)} L</dd>
          </React.Fragment>
        ))}
      </dl>
      {r.imported && <p>Imported from the farm workbook.</p>}
      {r.photo &&
        (photo.startsWith('data:') ? (
          <img className="photo" src={photo} alt="Receipt" />
        ) : (
          <button type="button"
            className="link"
            onClick={() =>
              api('photo?id=' + r.id)
                .then((x) => set(x.data))
                .catch(() => set('Photo unavailable offline'))
            }
          >
            <Camera />
            {photo || 'View receipt'}
          </button>
        ))}
      {owner && r.until && (ctx.treatmentAudit||[]).filter(a=>a.record_id===r.id).map(a=>
        <details key={a.mutation} className="audit-detail">
          <summary>Correction · {new Date(a.edited_at).toLocaleString('en-KE')}</summary>
          <p>{a.edited_by} · {a.reason}</p>
          {[['Before',a.previous_values],['After',a.new_values]].map(([label,v])=>
            <p key={label}><b>{label}</b> {fmt(v.date)} – {fmt(v.until)} · {v.product || '—'} · {v.notes || '—'}</p>)}
        </details>)}
      {related.length > 0 && (
        <>
          <h3>History</h3>
          <Records ctx={ctx} items={related} />
        </>
      )}
      <footer>
        {owner && r.kind==='event' && r.until && !r.review && (
          <button type="button" className="primary" onClick={()=>open('correct_treatment',r)}>Correct treatment</button>
        )}
        {owner && registries.includes(r.kind) && r.kind !== 'stock' && (
          <button type="button" className="primary" onClick={() => open(r.kind, r)}>
            Edit details
          </button>
        )}
        {r.kind === 'task' && !r.done && (
          <button type="button" className="primary" onClick={() => submit({ op: 'complete', target: r.id })}>
            Mark complete
          </button>
        )}
        {owner && r.enterprise==='Crops' && !r.review && (['expense','labour'].includes(r.kind)||r.kind==='movement' && r.direction==='Use') &&
          <button type="button" className="secondary" onClick={()=>open('allocate',r)}>{r.plot?'Change allocation':'Assign to farm'}</button>}
        {owner && r.kind === 'expense' && r.status !== 'Paid' && !r.review && (
          <button type="button"
            className="primary"
            onClick={() =>
              open('settle', {
                ...r,
                date: today(),
                enterprise: r.enterprise === 'Unassigned' ? 'Dairy' : r.enterprise,
              })
            }
          >
            Confirm payment
          </button>
        )}
        {owner && ['milk', 'harvest'].includes(r.kind) && r.sold > 0 && !r.price && (
          <button type="button" className="primary" onClick={() => open('price', r)}>
            Confirm sale
          </button>
        )}
        {owner && !r.imported && r.kind!=='teaRate' && !registries.includes(r.kind) && !r.until && !r.review && (
          <button type="button"
            className="secondary danger"
            onClick={() => (confirm ? submit({ op: 'void', target: r.id }) : ask(true))}
          >
            <Trash2 size={16} />
            {confirm ? 'Confirm void' : 'Void entry'}
          </button>
        )}
        {r.review && owner && (
          <>
            <button type="button" className="secondary" onClick={() => submit({ op: 'reject', target: r.id })}>
              Reject
            </button>
            <button type="button" className="primary" onClick={() => submit({ op: 'approve', target: r.id })}>
              Approve
            </button>
          </>
        )}
      </footer>
    </Modal>
  )
}
