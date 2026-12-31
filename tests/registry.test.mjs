import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { bundle } from '../tools/registry-bundle.mjs'

const require = createRequire(import.meta.url)
function temp(t) {
  const folder = mkdtempSync('.preview-test-')
  t.after(() => {
    for (const name of readdirSync(folder)) unlinkSync(folder + '/' + name)
    rmdirSync(folder)
  })
  return folder + '/'
}

test('Dairy Herd renders breed only, details keep identifiers, and v30 offers Google and Worker PIN', (t) => {
  const dir = temp(t)
  const wrapper = dir + 'views.cjs'
  bundle('tests/registry-views.jsx', wrapper, [
    '--platform=node',
    '--format=cjs',
    '--packages=external',
    '--define:HERD_PHOTO_VERSION="test"',
  ])
  const old = globalThis.indexedDB
  globalThis.indexedDB = { open: () => ({}) }
  t.after(() => {
    globalThis.indexedDB = old
  })
  const { Group, Detail, CloudSignIn } = require('../' + wrapper)
  const cow = {
    id: 'TEST-01',
    name: 'Demo Clover',
    tag: 'TEST-TAG',
    breed: 'Friesian',
    kind: 'cow',
    status: 'Milking',
  }
  const ctx = {
    owner: true,
    page: 'Dairy',
    tab: 'Herd',
    rows: [cow],
    herdPhotos: {},
    queue: [],
    alerts: [],
    reminders: [],
  }
  const render = (component, props) => renderToStaticMarkup(React.createElement(component, props))
  const herd = render(Group, { ctx })
  assert.ok(herd.includes('Demo Clover') && herd.includes('Friesian'))
  assert.ok(!herd.includes(cow.id) && !herd.includes(cow.tag))
  const detail = render(Detail, { ctx, item: cow })
  for (const text of ['Record ID', 'Tag number', cow.id, cow.tag]) assert.ok(detail.includes(text), text)
  const login = render(CloudSignIn, { account: {}, store: {} })
  assert.ok(login.includes('Google') && login.includes('Worker PIN'))
  assert.ok(!login.includes('/signin-with-chatgpt') && !login.includes('Email link'))
})

test('crop dashboard, allocation, planting and fieldwork forms render for their roles', (t) => {
  const dir = temp(t),
    wrapper = dir + 'ledger.cjs'
  bundle('tests/registry-views.jsx', wrapper, [
    '--platform=node',
    '--format=cjs',
    '--packages=external',
    '--loader:.css=empty',
    '--define:HERD_PHOTO_VERSION="test"',
  ])
  const old = globalThis.indexedDB
  globalThis.indexedDB = { open: () => ({}) }
  t.after(() => {
    globalThis.indexedDB = old
  })
  const { CropFarms, Form } = require('../' + wrapper)
  const farm = {
    id: 'demo',
    name: 'Test pasture',
    kind: 'plot',
    variety: 'Beans',
    planted: '2026-01-01',
    harvest: '2026-03-25',
  }
  const scope = { enterprise: 'Crops', plot: 'demo', season: 'demo' }
  const rows = [
    farm,
    { id: 's', name: 'Feed', kind: 'stock' },
    { id: 'lab', kind: 'labour', ...scope, name: 'Work', days: 2, wage: 50 },
    {
      id: 'yield',
      kind: 'harvest',
      ...scope,
      product: 'Beans',
      date: '2026-03-26',
      home: 2,
      sold: 5,
      stored: 10,
      price: 40,
    },
  ]
  const ctx = { rows, owner: true, cloud: true, tab: '', pending: [], month: '2026-03' }
  const render = (view, props) => renderToStaticMarkup(React.createElement(view, { ctx, ...props }))
  const markup = render(CropFarms)
  for (const field of [
    'Test pasture',
    'Production cost',
    'Profit on sales',
    '50% margin',
    'Sell stored harvest',
    'Close season',
    'Start season',
    'Crop calendar',
    'Log fieldwork',
    'No current plot forecast',
    'Soil &amp; rotation',
  ])
    assert.ok(markup.includes(field), field)
  assert.ok(markup.includes('step-rail'))
  assert.ok(markup.includes('How this is calculated'))
  assert.ok(markup.includes('Money:'))
  const potato = { ...farm, variety: 'Potatoes', planted: '2026-12-01', harvest: '2027-04-01' }
  const waiting = render(CropFarms, { ctx: { ...ctx, rows: [potato], offline: true } })
  for (const field of ['Waiting for emergence', 'Log emergence', 'aria-pressed="true"', 'No current plot forecast'])
    assert.ok(waiting.includes(field), field)
  assert.ok(!waiting.includes('Dry ahead'))
  const worker = render(CropFarms, { ctx: { ...ctx, owner: false, rows: [farm] } })
  for (const field of [
    'Production cost',
    'Profit on sales',
    'Sell stored harvest',
    'Close season',
    'Start season',
    'Soil &amp; rotation',
    'KES',
  ])
    assert.ok(!worker.includes(field), field)
  for (const kind of [
    'planting',
    'seasonEnd',
    'fieldwork',
    'soil',
    'expense',
    'labour',
    'movement',
    'harvest',
    'allocate',
    'cropSale',
  ]) {
    const html = render(Form, { kind, initial: scope })
    assert.ok(html.includes('name="plot"'), kind)
    if (!['planting', 'soil'].includes(kind)) assert.ok(html.includes('name="season"'), kind)
    if (kind === 'expense')
      for (const word of ['Seeds', 'Fertilizer', 'Herbicides', 'Other']) assert.ok(html.includes(word), word)
    if (kind === 'cropSale') assert.ok(html.includes('name="batch"'))
    if (kind === 'harvest') assert.ok(html.includes('name="stored"'))
  }
})
