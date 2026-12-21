// Exercise account and payment forms in Chrome with a disposable local farm.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { unlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { day, today } from '../domain.mjs'
import { createFarm } from '../server.mjs'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright')
const path = join(tmpdir(), 'tiltich-forms-' + randomUUID() + '.sqlite')
const server = createFarm(path)
const db = new DatabaseSync(path)
for (const row of [
  { kind: 'expense', name: 'Feed invoice', status: 'Unpaid', enterprise: 'Dairy' },
  { kind: 'harvest', product: 'Honey', sold: 5, home: 0, enterprise: 'Apiary' },
]) {
  const id = randomUUID()
  db.prepare('INSERT INTO records VALUES (?, ?)').run(id, JSON.stringify({ id, date: today(), ...row }))
}
db.close()
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, serviceWorkers: 'block' })
page.setDefaultTimeout(6500)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const field = (name) => page.locator('form [name="' + name + '"]')
const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
const invalid = async (name, pattern) => {
  await page.locator('form [name="' + name + '"][aria-invalid=true]:focus').waitFor()
  const feedback = await field(name).evaluate((el) => {
    const error = el.nextElementSibling
    return error.id === el.getAttribute('aria-describedby') && error.textContent
  })
  assert.match(feedback, pattern)
}
async function layout() {
  await page.locator('form').waitFor()
  assert.equal(await page.locator('form button').count(), 1)
  assert(
    await page.locator('form').evaluate((form) => {
      let bottom = 0
      for (const el of form.querySelectorAll('input, select, textarea')) {
        const label = el.labels[0]?.getBoundingClientRect()
        const box = el.getBoundingClientRect()
        if (!label?.width || label.bottom > box.top || label.top < bottom) return false
        bottom = box.bottom
      }
      const container = form.closest('dialog') || document.documentElement
      return container.scrollWidth <= container.clientWidth
    }),
  )
}
async function shot(name) {
  if (process.env.FORM_SCREENSHOTS)
    await page.screenshot({ path: join(tmpdir(), 'tiltich-form-' + name + '.png') })
}
try {
  await page.goto(base)
  await layout()
  await field('password').fill('short')
  assert(
    await field('password').evaluate((el) => {
      const style = getComputedStyle(el)
      return style.outlineWidth === '2px' && style.boxShadow !== 'none'
    }),
  )
  await shot('setup')
  await field('confirm').fill('mismatch')
  await click('Create account')
  await invalid('password', /10 characters/)
  const password = randomUUID()
  await field('password').fill(password)
  await click('Create account')
  await invalid('confirm', /match/)
  await field('confirm').fill(password)
  await click('Create account')
  await click('Settings')
  await click('Set up worker')
  await layout()
  await click('Create worker login')
  await invalid('name', /worker/)
  await field('name').fill('Field worker')
  await field('password').fill(randomUUID())
  await click('Create worker login')
  await page.getByText('Change login', { exact: true }).waitFor()
  await click('Sign out')
  await field('password').fill(randomUUID())
  await click('Sign in')
  await invalid('password', /account type/)
  await field('password').fill(password)
  await click('Sign in')
  await click('Finance')
  await page.getByText('Feed invoice', { exact: true }).click()
  await click('Confirm payment')
  await layout()
  await field('date').fill(day(today(), 1))
  await click('Confirm payment')
  await invalid('date', /today/)
  await shot('payment')
  await field('date').fill(today())
  await field('amount').fill('0')
  await click('Confirm payment')
  await invalid('amount', /greater than zero/)
  await field('amount').fill('105.25')
  await click('Confirm payment')
  await page
    .locator('.record')
    .filter({ hasText: 'Feed invoice' })
    .getByText(/· Paid/)
    .waitFor()
  await click('Sales')
  await page.locator('.record').filter({ hasText: 'Honey' }).click()
  await click('Confirm sale')
  await field('price').fill('0.123')
  await click('Confirm sale price')
  await invalid('price', /decimal/)
  await field('price').fill('40')
  await click('Confirm sale price')
  await page.locator('dialog').waitFor({ state: 'detached' })
  await click('Log expense')
  await page.setViewportSize({ width: 360, height: 780 })
  await layout()
  await field('name').fill('Transport')
  await field('amount').fill('230')
  await field('method').selectOption('M-Pesa')
  await click('Record expense')
  await invalid('reference', /M-Pesa/)
  await shot('expense')
  await field('method').selectOption('Cash')
  assert.equal(await field('reference').getAttribute('aria-invalid'), null)
  await field('method').selectOption('Bank')
  await field('reference').fill('REC-1')
  await click('Record expense')
  await page.locator('dialog').waitFor({ state: 'detached' })
  await page.setViewportSize({ width: 1280, height: 860 })
  await click('Log income')
  await layout()
  await field('name').fill('Farm tour')
  await field('amount').fill('100')
  await click('Record income')
  await invalid('category', /category/)
  await field('category').fill('Visitors')
  await click('Record income')
  await page.locator('dialog').waitFor({ state: 'detached' })
  await page.goto(base + '/#Tea')
  await click('Tea payout')
  await layout()
  await field('amount').fill('200')
  await field('billing').fill('')
  await click('Record tea payout')
  await invalid('billing', /delivery month/)
  await field('billing').fill(today().slice(0, 7))
  await click('Record tea payout')
  await page.locator('dialog').waitFor({ state: 'detached' })
  await page.waitForFunction(async () => {
    const { rows } = await (await fetch('/api/v1/state')).json()
    return (
      rows.some((r) => r.reference === 'REC-1') &&
      rows.some((r) => r.amount === 105.25 && r.status === 'Paid') &&
      rows.some((r) => r.price === 40) &&
      rows.some((r) => r.category === 'Visitors') &&
      rows.some((r) => r.kind === 'payout' && r.amount === 200)
    )
  })
  assert.deepEqual(errors, [])
  console.log(
    'Account setup, password sign-in, payment, sale, mobile expense, income and payout forms passed.',
  )
} finally {
  await browser.close()
  server.close()
  await once(server, 'close')
  unlinkSync(path)
}
