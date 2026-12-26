import { createRequire } from 'node:module'
import { createFarm } from '../server.mjs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { copyFileSync, unlinkSync, readFileSync } from 'node:fs'
import { once } from 'node:events'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright')
const path = join(tmpdir(), 'tiltich-' + randomUUID() + '.sqlite')
copyFileSync(process.argv[2], path)
const server = createFarm(path)
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 970 } })
const p = await ctx.newPage()
const base = 'http://127.0.0.1:' + server.address().port
const errors = []
p.on('pageerror', (e) => {
  console.error(e)
  errors.push(e)
})
p.on('console', (m) => {
  if (m.type() === 'error') console.error(m.text().slice(0, 350))
})
p.setDefaultTimeout(4200)
const shot = async (name) => {
  await p.evaluate(() => document.fonts.ready)
  await p.screenshot({ path: join(tmpdir(), 'tiltich-' + name + '.png') })
}
const button = (name) => p.getByRole('button', { name, exact: true }).first().click()
const pass = randomUUID()
const fill = (name, v) => p.locator('[name="' + name + '"]').fill(v)
const waitFor = (label) =>
  p
    .getByText(label, { exact: true })
    .first()
    .waitFor({ state: label === 'Synced' ? 'attached' : 'visible' })
try {
  await p.goto(base)
  await waitFor('Create account')
  await shot('login')
  await fill('password', pass)
  await fill('confirm', pass)
  await button('Create account')
  await waitFor('Farm overview')
  await shot('main')
  await p.setViewportSize({ width: 390, height: 844 })
  await shot('phone')
  await p.setViewportSize({ width: 1280, height: 800 })
  await shot('laptop')
  console.log('Initial desktop and mobile views loaded')
  if (process.env.TEST_MORE) {
    await waitFor('1,217.2 kg')
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
    await button('Log activity')
    await button('Log milk')
    await p.getByLabel('Nehema', { exact: true }).fill('10')
    await fill('home', '2')
    await button('Allocate balance to sales')
    await fill('price', '45')
    await button('Save session')
    await p.locator('dialog').waitFor({ state: 'detached' })
    await waitFor('Synced')
    await button('Reports')
    await waitFor('KES 360')
    const pendingDownload = p.waitForEvent('download')
    await button('CSV')
    const exported = await pendingDownload
    assert.match(readFileSync(await exported.path(), 'utf8'), /Milk sales/)
    const pdf = await p.pdf({ format: 'A4' })
    assert.equal(pdf.toString('ascii', 0, 4), '%PDF')
    console.log('CSV content and PDF print rendering verified')
    await button('Overview')
    await ctx.setOffline(true)
    await button('Log activity')
    await button('New task')
    await fill('name', 'Offline check')
    await button('Save')
    await waitFor('Offline check')
    await p.reload()
    await waitFor('Offline check')
    await ctx.setOffline(false)
    await waitFor('Synced')
    await p.reload()
    await waitFor('Offline check')
    console.log('Milk cash, service worker reload and offline sync passed')
    await button('Settings')
    await button('Set up worker')
    await fill('name', 'Test worker')
    await fill('password', pass)
    await button('Create worker login')
    await waitFor('Change login')
    await p.getByRole('button', { name: 'Sign out' }).click()
    await p.getByLabel('Account type').selectOption('Worker')
    await fill('password', pass)
    await button('Sign in')
    await waitFor('Log milk')
    await p.setViewportSize({ width: 390, height: 844 })
    await shot('worker')
    assert.equal(await p.getByText('Finance').count(), 0)
    await button('Log expense')
    await fill('name', 'Worker test')
    await fill('amount', '205')
    await button('Send for review')
    await waitFor('Synced')
    await button('Menu')
    await button('Settings')
    await button('Sign out')
    await fill('password', pass)
    await button('Sign in')
    await waitFor('Farm overview')
    await button('Menu')
    await p.getByText('Review queue').click()
    await p.getByText('Worker test').click()
    await button('Approve')
    await waitFor('Synced')
    await waitFor('No suggestions or expenses are waiting for approval.')
    console.log('Worker role and staged expense approved')
    for (const section of [
      'Dairy herd',
      'Tea plantation',
      'Apiary',
      'Crops & plots',
      'Inventory',
      'Finance',
      'Reports',
      'Contacts',
      'Tasks',
      'Activity records',
    ]) {
      await button('Menu')
      await p.locator('aside').getByText(section, { exact: true }).click()
      await p.waitForTimeout(100)
      assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth), section + ' overflows')
    }
    console.log('Mobile navigation verified')
    const menu = async (name) => {
      await button('Menu')
      await p.locator('aside').getByText(name, { exact: true }).click()
    }
    const save = async () => {
      await button('Save')
      await p.locator('dialog').waitFor({ state: 'detached' })
      await waitFor('Synced')
    }
    await menu('Dairy herd')
    await p.getByText('Nehema', { exact: true }).click()
    await button('Edit details')
    await fill('tag', 'T-07')
    await save()
    await p.getByText('Friesian · T-07').waitFor()
    await menu('Tea plantation')
    await button('Add tea block')
    await fill('name', 'Test plot')
    await fill('acres', '1.5')
    await save()
    await button('Tea weigh-in')
    await fill('kg', '24.5')
    await fill('receipt', 'R001')
    await p
      .locator('input[type=file]')
      .setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: await p.screenshot() })
    await save()
    await p.getByText('Tea delivery · KTDA').click()
    await button('View receipt')
    await p.locator('img.photo').waitFor()
    await button('Close')
    await menu('Apiary')
    await button('Add hive')
    await fill('name', 'H-11')
    await fill('site', 'East')
    await save()
    await button('Hive inspection')
    for (const key of ['brood', 'stores', 'pests']) await fill(key, 'Test')
    await save()
    await menu('Crops & plots')
    await button('Add plot')
    await fill('name', 'Bed A')
    await fill('variety', 'Potatoes')
    const date = await p.locator('[name=date]').inputValue()
    await fill('planted', date)
    await p.locator('.harvest-estimate strong').waitFor()
    assert.equal(await p.locator('[name=harvest]').count(), 0)
    await save()
    await button('Log harvest')
    await fill('product', 'Potatoes')
    await fill('sold', '3')
    await fill('home', '4')
    await fill('homePrice', '20')
    await save()
    await menu('Inventory')
    await button('Add stock item')
    await fill('name', 'Test stock')
    await fill('unit', 'bags')
    await fill('opening', '5')
    await fill('cost', '44')
    await save()
    await button('Stock movement')
    await fill('qty', '5')
    await save()
    await waitFor('Low stock')
    await menu('Reports')
    await waitFor('KES 80')
    console.log(
      'Registry edits, tea receipts, hive inspections, crops, domestic value and stock workflows passed',
    )
  }
  assert.equal(errors.length, 0)
} catch (e) {
  console.log((await p.locator('body').innerText()).slice(-650))
  await shot('error')
  throw e
} finally {
  await browser.close()
  server.close()
  await once(server, 'close')
  unlinkSync(path)
}
