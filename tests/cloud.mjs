// Uses the disposable local Postgres fixture and simulated identities only.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { today } from '../domain.mjs'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright')
const base = 'http://127.0.0.1:8793'
const owner = {
  'oai-authenticated-user-id': 'test-owner',
  'oai-authenticated-user-email': 'owner@example.test',
}
async function api(path, headers = {}, body, expected = 200) {
  const r = await fetch(base + '/api/v1/' + path, {
    headers: { 'content-type': 'application/json', ...headers },
    ...(body ? { body: JSON.stringify(body), method: 'POST' } : {}),
  })
  const json = await r.json()
  assert.equal(r.status, expected, path + ' returned ' + r.status + ' ' + (json.error || ''))
  return json
}
for (const w of (await api('state', owner)).workers) await api('worker', owner, { revoke: w.id })
const {base: issuer} = await import('../tiltich-online/src/config.mjs')
const provider = method=>'fixture.'+Buffer.from(JSON.stringify({iss:issuer+'/auth/v1',sub:'990135c3-0f52-4226-8232-928586c48234',amr:[{method}]})).toString('base64url')+'.test'
const fake=provider('oauth')
await api('account', {}, {jwt:provider('magiclink')},403)
await api('account', {}, { jwt: 'unverified' }, 403)
let res = await api('account', {}, { jwt: fake })
assert(res.pending && !res.code)
const member = (await api('state', owner)).members.find((x) => x.contact === 'example@example.test')
assert(member && !member.approved)
await api('member', owner, { ...member, approve: true })
const signed = { 'X-Tiltich-Access': (await api('account', {}, { jwt: fake })).code }
assert.equal((await api('state', signed)).role, 'Owner')
await api('member', signed, { ...member, approve: true }, 403)
await api('member', owner, { ...member, approve: false })
await api('state', signed, null, 401)
console.log('Confirmed account, primary-owner approval and revocation passed.')
await api('state', {}, null, 401)
await api(
  'state',
  { 'oai-authenticated-user-id': 'other', 'oai-authenticated-user-email': 'other@example.test' },
  null,
  401,
)
const prefix = randomUUID().slice(0, 8)
const [a, b] = await Promise.all(
  ['One', 'Two'].map(async (name, i) => {
    const slot = i + 1,
      pin = '028' + i
    await api('worker', owner, { name: name + ' ' + prefix, slot, pin })
    const { code } = await api('pin', {}, { slot, pin })
    const auth = { 'X-Tiltich-Access': code }
    const state = await api('state', auth)
    assert.equal(state.role, 'Worker')
    assert(!state.rows.some((r) => r.kind === 'contact'))
    await api('worker', auth, { name: 'Denied' }, 403)
    return { code, auth, state, slot, pin }
  }),
)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--disable-background-networking'] })
const errors = []
async function phone({ slot, pin }) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const p = await context.newPage()
  p.setDefaultTimeout(6500)
  p.on('pageerror', (e) => errors.push(e.message))
  await p.route('https://*.supabase.co/**', (r) => r.abort())
  await p.goto(base)
  await p.getByLabel('Sign-in method').selectOption('worker')
  await p.getByText('Open field log').click()
  await p.locator('[name=slot]:focus[aria-invalid=true]').waitFor()
  assert.equal(await p.locator('form [aria-invalid=true]').count(), 2)
  await p.selectOption('[name=slot]', String(slot))
  await p.fill('[name=pin]', pin)
  await p.getByText('Open field log').click()
  await p.getByRole('heading', { name: 'Field log', exact: true }).waitFor()
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  return { context, p }
}
async function record({ p }, name) {
  await p.getByText('New task', { exact: true }).click()
  await p.fill('[name=name]', prefix + ' ' + name)
  await p.getByRole('button', { name: 'Save', exact: true }).click()
  await p.locator('dialog').waitFor({ state: 'detached' })
}
const count = async () =>
  (await api('state', owner)).rows.filter((r) => r.kind === 'task' && r.name.startsWith(prefix)).length
try {
  const [one, two] = await Promise.all([phone(a), phone(b)])
  await Promise.all([record(one, 'task one'), record(two, 'task two')])
  await one.p.reload()
  const cached = await api('state', a.auth)
  await one.p
    .getByText(prefix + ' task one', { exact: true })
    .first()
    .waitFor()
  await record(one, 'second task')
  await one.p.screenshot({ path: join(tmpdir(), 'tiltich-field-qa.png') })
  assert.equal(await count(), 0)
  console.log('Two independent offline phones saved three entries, one reloaded before reconnect.')
  await Promise.all([one.context.setOffline(false), two.context.setOffline(false)])
  await Promise.all([one, two].map(({ p }) => p.locator('button.status-bar').waitFor({ state: 'detached' })))
  assert.equal(await count(), 3)
  const rows = (await api('state', owner)).rows
  assert.equal(rows.find((r) => r.name === prefix + ' task one').author, a.state.name)
  assert.equal(rows.find((r) => r.name === prefix + ' task two').author, b.state.name)
  console.log('Three entries reached the owner once each with correct worker names.')
  const milk = {
    id: randomUUID(),
    role: 'Worker',
    actor: a.state.actor,
    op: 'add',
    data: { kind: 'task', date: today(), name: 'Retry test', enterprise: 'Tea' },
  }
  await Promise.all([api('sync', a.auth, milk), api('sync', a.auth, milk)])
  assert.equal((await api('state', owner)).rows.filter((r) => r.id === milk.id).length, 1)
  await api('sync', b.auth, milk, 403)
  const image = {
    id: randomUUID(),
    role: 'Worker',
    actor: a.state.actor,
    op: 'add',
    photo: 'data:image/png;base64,AA==',
    data: {
      kind: 'expense',
      date: today(),
      name: 'Test receipt',
      amount: 20,
      category: 'Hay',
      enterprise: 'Dairy',
      method: 'Cash',
    },
  }
  await api('sync', a.auth, image)
  assert.equal((await api('photo?id=' + image.id, owner)).data, image.photo)
  await api('photo?id=' + image.id, a.auth, undefined, 403)
  console.log('Replay, account separation and private receipt tests passed.')
  await one.context.setOffline(true)
  // Finish any older drains and hold the outbox while injecting the synthetic invalid row.
  await one.p.evaluate(()=>new Promise(ready=>{
    navigator.locks.request('tiltich-drain',()=>new Promise(release=>{
      window.releaseTestDrain=release
      ready()
    }))
  }))
  await record(one, 'retry after conflict')
  await record(one, 'independent entry')
  const qname = 'queue-' + a.state.actor
  await one.p.evaluate(
    (k) =>
      new Promise((resolve) => {
        const r = indexedDB.open('tiltich')
        r.onsuccess = () => {
          const tx = r.result.transaction('local', 'readwrite'),
            s = tx.objectStore('local')
          const g = s.get(k)
          g.onsuccess = () => {
            const q = g.result
            q[0].data.enterprise = 'Invalid'
            s.put(q, k)
          }
          tx.oncomplete = resolve
        }
      }),
    qname,
  )
  await one.context.setOffline(false)
  await one.p.evaluate(()=>window.releaseTestDrain())
  await one.p.getByText(/entry needs attention/).waitFor()
  assert.equal(await count(), 4)
  console.log('A rejected change stayed on the phone and did not block a later entry.')
  await one.p.locator('button.status-bar').click()
  await one.p.getByText('Correct entry').click()
  await one.p.locator('[name=enterprise]').selectOption('Tea')
  await one.p.getByRole('button', { name: 'Save', exact: true }).click()
  await one.p.locator('button.status-bar').waitFor({ state: 'detached' })
  assert.equal(await count(), 5)
  console.log('Corrected entry synced.')
  const pc = await browser.newContext({ extraHTTPHeaders: owner, viewport: { width: 390, height: 844 } })
  const page = await pc.newPage()
  page.setDefaultTimeout(6000)
  await page.goto(base + '/#Settings')
  await page.getByRole('button', { name: 'Add worker' }).click()
  await page.fill('dialog [name=name]', 'Phone ' + prefix)
  await page.fill('dialog [name=pin]', '0382')
  await page.fill('dialog [name=confirmPin]', '0383')
  await page.getByText('Assign pass', { exact: true }).click()
  await page.locator('[name=confirmPin]:focus[aria-invalid=true]').waitFor()
  await page.fill('dialog [name=confirmPin]', '0382')
  await page.getByText('Assign pass', { exact: true }).click()
  await page.locator('dialog').waitFor({ state: 'detached' })
  const { code } = await api('pin', {}, { slot: 3, pin: '0382' })
  const third = { 'X-Tiltich-Access': code }
  const worker3 = await api('state', third)
  assert.equal(worker3.role, 'Worker')
  await api('worker', owner, { slot: 3, name: 'Duplicate', pin: '9087' }, 409)
  await api('worker', owner, { slot: 4, name: 'Fourth', pin: '0087' })
  await api('worker', owner, { slot: 5, name: 'Fifth', pin: '9910' })
  await api('worker', owner, { slot: 6, name: 'Exceeds limit', pin: '5927' }, 422)
  await api('worker', owner, { slot: 5, name: 'Bad pin', pin: '941' }, 422)
  assert.equal((await api('state', owner)).workers.length, 5)
  for (let i = 0; i < 5; i++) await api('pin', {}, { slot: 3, pin: '9954' }, i===4?429:401)
  await api('pin', {}, { slot: 3, pin: '0382' }, 429)
  await api('worker', owner, { slot: 3, reset: worker3.actor, pin: '0887' })
  await api('state', third, null, 401)
  await api('pin', {}, { slot: 3, pin: '0382' }, 401)
  const back = { 'X-Tiltich-Access': (await api('pin', {}, { slot: 3, pin: '0887' })).code }
  assert.equal((await api('state', back)).actor, worker3.actor)
  await api('logout', back, {})
  await api('state', back, null, 401)
  console.log(
    'Five-pass limit, leading zero, lockout, reset, sign-out and stable worker attribution passed.',
  )
  const offline = async (actor) =>
    assert.equal(
      (await fetch(base + '/testing/suspend', { method: 'POST', headers: { 'x-fixture': actor } }))
        .status,
      204,
    )
  await offline(b.state.actor)
  await two.context.setOffline(true)
  await record(two, 'background upload')
  await two.p.close()
  assert.equal(await count(), 5)
  await offline('none')
  await two.context.setOffline(false)
  const worker = two.context.serviceWorkers()[0]
  if (worker && (await count()) === 5) {
    await worker.evaluate(async () => {
      let complete
      const e = new Event('sync')
      e.tag = 'tiltich-outbox'
      e.waitUntil = (promise) => {
        complete = promise
      }
      self.dispatchEvent(e)
      await complete
    })
  }
  assert.equal(await count(), 6)
  console.log('Background sync handler uploaded a queued record with the page closed.')
  await api('worker', owner, { revoke: b.state.actor })
  await api('state', b.auth, null, 401)
  assert.equal(errors.length, 0, errors.join('\n'))
  console.log('Revocation verified.')
} finally {
  await browser.close()
}
