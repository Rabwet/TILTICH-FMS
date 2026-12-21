// Auth provider responses stay in this browser test. No email or SMS is sent.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright')
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const base = 'http://127.0.0.1:8793/'
const session = {
  access_token: 'fixture-verified',
  refresh_token: 'dummy',
  expires_in: 3600,
  token_type: 'bearer',
  user: {
    id: '990135c3-0f52-4226-8232-928586c48234',
    aud: 'authenticated',
    email: 'example@example.test',
  },
}
try {
  const ctx = await browser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 375, height: 812 },
  })
  const page = await ctx.newPage()
  let events = []
  page.setDefaultTimeout(6500)
  await page.route('https://*.supabase.co/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url())
    const op = url.pathname.split('/').pop()
    const body = req.postDataJSON()
    events.push([op, body, url])
    if (op === 'settings')
      return route.fulfill({ json: { external: { phone: true, google: true, email: true } } })
    if (op === 'authorize')
      return route.fulfill({ body: 'Google authorization fixture', contentType: 'text/html' })
    if (op === 'verify' && body.token === '999999')
      return route.fulfill({
        status: 403,
        json: { code: 'otp_expired', message: 'Token has expired or is invalid' },
      })
    if (op === 'token' || op === 'verify')
      return route.fulfill({
        json: { ...session, access_token: op === 'token' ? 'fixture-verified' : 'fixture-phone' },
      })
    return route.fulfill({ json: {} })
  })
  await page.goto(base)
  const method = page.getByLabel('Sign-in method')
  const emailField = page.getByLabel('Email address')
  await emailField.fill('missing-domain')
  await page.getByText('Send email link').click()
  await page.getByRole('alert').filter({ hasText: 'name@example.com' }).waitFor()
  await page.locator('[name=email]:focus[aria-invalid=true]').waitFor()
  assert.equal(await page.locator('form button').count(), 1)
  assert.equal(
    events.some(([op]) => op === 'otp'),
    false,
  )
  await page.fill('[name=email]', 'example@example.test')
  assert.equal(await emailField.getAttribute('aria-invalid'), null)
  await page.getByText('Send email link').click()
  await page.getByText(/Check your inbox/).waitFor()
  const email = events.find(([op]) => op === 'otp')
  assert(
    email[1].code_challenge && email[1].create_user && email[2].searchParams.get('redirect_to') === base,
  )
  await page.goto(base + '?code=example-code')
  await page.getByText(/Account confirmed/).waitFor()
  assert(events.find(([op, b]) => op === 'token' && b.code_verifier))
  await method.selectOption('phone')
  await page.fill('[name=phone]', '030')
  await page.getByText('Send SMS code').click()
  await page.locator('[name=phone]:focus[aria-invalid=true]').waitFor()
  await page.fill('[name=phone]', '0700000000')
  await page.getByText('Send SMS code').click()
  await page.fill('[name=token]', '999999')
  await page.getByText('Confirm phone').click()
  await page.locator('[name=token]:focus[aria-invalid=true]').waitFor()
  await page.getByRole('alert').filter({ hasText: 'expired' }).waitFor()
  await page.fill('[name=token]', '123456')
  await page.getByText('Confirm phone').click()
  await page.getByText(/Phone confirmed/).waitFor()
  assert(events.find(([op, b]) => op === 'verify' && b.phone === '+254700000000' && b.type === 'sms'))
  await method.selectOption('google')
  await page.getByText('Continue with Google').click()
  await page.getByText('Google authorization fixture').waitFor()
  const google = events.find(([op]) => op === 'authorize')[2]
  assert.equal(google.searchParams.get('provider'), 'google')
  assert(google.searchParams.get('code_challenge'))
  assert.equal(google.searchParams.get('redirect_to'), base)
  console.log(
    'Registration UI passed simulated email PKCE, SMS verification, approval gate and Google OAuth redirect.',
  )
} finally {
  await browser.close()
}
