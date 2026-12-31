// Build the client in memory. All traffic, including provider requests, is intercepted.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve, relative } from 'node:path'
import { build } from 'esbuild'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright')
const base = 'https://preview.invalid/'
const provider = 'https://auth.invalid'
async function fixture(define = {}) {
  const outdir = resolve('memory')
  const { outputFiles, metafile } = await build({
    entryPoints: ['ui/app.jsx'], external: ['/tiltich-login-farm.webp'], bundle: true, splitting: true, format: 'esm',
    minify: true, write: false, metafile: true, outdir, loader: { '.woff2': 'file' },
    define: { HERD_PHOTO_VERSION: '"synthetic"', ...define },
    plugins: [{
      name: 'synthetic-provider',
      setup(builder) {
        builder.onLoad({ filter: /[\\/]tiltich-online[\\/]src[\\/]config\.mjs$/ }, () => ({
          contents: 'export const base="https://auth.invalid", publishable="fixture-only"',
        }))
      },
    }],
  })
  const files = new Map(outputFiles.map((f) => ['/' + relative(outdir, f.path).replaceAll('\\', '/'), f.contents]))
  files.set('/tiltich-login-farm.webp', readFileSync('dist/tiltich-login-farm.webp'))
  files.set('/farm.svg', readFileSync('ui/farm.svg'))
  files.set('/', readFileSync('ui/index.html', 'utf8').replace(/<script[^>]*src="\/app\.js"/, '<script type="module" src="/app.js"'))
  const sdk = Object.entries(metafile.outputs)
    .filter(([, info]) => Object.keys(info.inputs).some((p) => p.includes('@supabase/auth-js/')))
    .map(([path]) => '/' + relative(outdir, path).replaceAll('\\', '/'))
  assert(sdk.length && !sdk.includes('/app.js'), 'Provider client must be lazy')
  return { files, sdk }
}
const standard = await fixture()
const disabled = await fixture({ TILTICH_ENABLE_SMS: 'false', TILTICH_ENABLE_GOOGLE: 'false' })
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--host-resolver-rules=MAP * ~NOTFOUND', '--disable-background-networking'],
})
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
    colorScheme: 'dark',
    viewport: { width: 375, height: 812 },
  })
  const page = await ctx.newPage()
  const events = [], unexpected = [], errors = [], loaded = []
  let app = disabled
  let flags = { phone: true, google: true, email: true }
  let attempts = 0
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(6500)
  await ctx.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url())
    if (url.origin + '/' === base) {
      if (url.pathname === '/api/v1/session') return route.fulfill({ json: { app: 'Tiltich', cloud: true } })
      if (url.pathname === '/api/v1/account') return route.fulfill({ json: { pending: true } })
      if (url.pathname === '/api/v1/pin') {
        attempts++
        return route.fulfill(attempts < 5
          ? { status: 401, json: { error: 'Check your worker number and PIN.' } }
          : { status: 429, headers: { 'Retry-After': '900' }, json: { error: 'Worker locked.' } })
      }
      if (app.files.has(url.pathname)) {
        loaded.push(url.pathname)
        const type = { webp: 'image/webp', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2' }
        return route.fulfill({ contentType: type[url.pathname.split('.').at(-1)] || 'text/html', body: Buffer.from(app.files.get(url.pathname)) })
      }
      if (url.pathname === '/app.webmanifest') return route.fulfill({ json: {} })
    }
    if (url.origin !== provider) {
      unexpected.push(url.pathname)
      return route.abort()
    }
    const op = url.pathname.split('/').pop()
    const body = req.postDataJSON()
    events.push([op, body, url])
    if (op === 'settings') return route.fulfill({ json: { external: flags } })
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
  await page.locator('input[name=pin]').waitFor()
  const methods = () => method.locator('option').allTextContents()
  assert.deepEqual(await methods(), ['Worker PIN'])
  assert.equal(events.length, 0)
  await method.selectOption('worker')
  await page.selectOption('[name=slot]', '1')
  for (let n = 1; n <= 5; n++) {
    await page.fill('[name=pin]', '123' + n)
    await page.getByText('Open field log').click()
    await page.getByRole('alert').filter({ hasText: n === 5 ? '15 minutes' : 'Check your worker' }).waitFor()
    assert.equal(attempts, n)
  }
  assert(!loaded.some((file) => disabled.sdk.includes(file)), 'Worker PIN should skip provider SDK')
  console.log('PASS Worker PIN fallback, fifth-attempt guidance and lazy SDK')
  app = standard
  await page.goto(base)
  await page.getByRole('button', {name:'Continue with Google'}).waitFor()
  assert.deepEqual(await methods(), ['Google', 'Worker PIN'])
  await method.selectOption('google')
  await page.getByRole('button', {name:'Continue with Google'}).click()
  await page.getByText('Google authorization fixture').waitFor()
  const google = events.find(([op]) => op === 'authorize')[2]
  assert.equal(google.searchParams.get('provider'), 'google')
  assert(google.searchParams.get('code_challenge'))
  assert.equal(google.searchParams.get('redirect_to'), base)
  await page.goto(base + '?code=example-code')
  await page.getByText(/waiting for the primary owner/).waitFor()
  assert(!events.some(([op]) => ['otp','verify'].includes(op)))
  assert.deepEqual(unexpected, [])
  assert.deepEqual(errors, [])
  console.log('PASS simulated Google PKCE redirect, approval gate and no legacy sign-in methods')
} finally {
  await browser.close()
}
