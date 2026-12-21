// Uses only the loopback test server, whose database is discarded after testing.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { today } from '../domain.mjs'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright')
const base = 'http://127.0.0.1:8793'
const headers = {
  'oai-authenticated-user-id': 'test-owner',
  'oai-authenticated-user-email': 'owner@example.test',
}
const state = async () =>
  (await (await fetch(base + '/api/v1/state', { headers })).json()).rows.filter((r) => r.kind === 'hive')
if (!(await state()).length) {
  for (let i = 1; i <= 39; i++) {
    const strength = ['Moderate', 'Strong', 'Strong', 'Weak'][i - 1] || 'Inactive'
    const result = await fetch(base + '/api/v1/sync', {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({
        op: 'add',
        actor: 'Owner',
        role: 'Owner',
        id: randomUUID(),
        data: {
          date: today(),
          kind: 'hive',
          name: String(i).padStart(3, '0'),
          site: 'home',
          type: 'Langstroth',
          strength,
        },
      }),
    })
    assert.equal(result.status, 200, await result.text())
  }
}
const browser = await chromium.launch({ headless: true, channel: 'chrome' })
try {
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: headers,
  })
  page.setDefaultTimeout(6000)
  await page.goto(base + '/#Apiary')
  const list = page.locator('.registry button')
  const summary = page.locator('.hive-overview button')
  await summary.first().waitFor()
  for (const [i, count] of [39, 4, 35, 2, 1, 1].entries()) {
    assert.equal(await summary.nth(i).locator('b').innerText(), String(count))
    await summary.nth(i).click()
    assert.equal(await list.count(), count)
  }
  await summary.nth(1).click()
  assert.deepEqual(await list.locator('b').allTextContents(), ['001', '002', '003', '004'])
  await page.screenshot({ path: join(tmpdir(), 'tiltich-apiary.png') })
  await summary.nth(2).click()
  await list.first().click()
  await page.getByText('Edit details', { exact: true }).click()
  assert.equal(await page.locator('dialog [name=strength]').inputValue(), 'Inactive')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.locator('dialog').waitFor({ state: 'detached' })
  assert.equal((await state()).filter((h) => h.status === 'Inactive' && !h.strength).length, 35)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
  console.log('Mobile hive counts, filters, active IDs and editing an inactive hive passed.')
} finally {
  await browser.close()
}
