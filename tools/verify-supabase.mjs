// Read deployment token from the terminal with echo disabled. Never write it to disk.
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
const token = await new Promise((resolve) => {
  if (!process.stdin.isTTY) throw Error('Interactive input required')
  process.stdin.setRawMode(true)
  process.stdin.resume()
  let input = ''
  process.stdin.on('data', (b) => {
    input += String(b)
    if (/[\r\n]/.test(input)) {
      process.stdin.setRawMode(false)
      process.stdin.pause()
      resolve(input.trim())
    }
  })
  console.log('Ready for private key (hidden).')
})
assert(token.length === 96)
const base = 'https://bwtlgsdlayafxletkvja.supabase.co'
async function call(op, p = {}, secret = token, expected = 200) {
  const r = await fetch(base + '/functions/v1/tiltich-farm', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-tiltich-server': secret },
    body: JSON.stringify({ op, p }),
  })
  const v = await r.json()
  if (r.status !== expected) throw Error(op + ' returned ' + r.status + ' ' + (v.code || v.error || ''))
  return v
}
await call('info', {}, 'invalid', 403)
console.log('Unauthenticated requests denied.')
console.log('Farm totals', await call('info'))
if (process.argv.includes('--data')) {
  const { rows, rev } = await call('read')
  assert.equal(rows.length, 204)
  assert.equal(rev, 204)
  const accounts = await call('manage', { primary: true })
  assert(Array.isArray(accounts.workers) && Array.isArray(accounts.members))
  assert.equal((await call('read', { since: '204' })).rows, undefined)
  console.log(
    'All 204 rows returned through the live backend. Owner access lists and unchanged-revision response validated.',
  )
}
if (process.argv.includes('--setup')) console.log('Create private bucket', await call('createBucket'))
if (process.argv.includes('--storage')) {
  const path = 'probe/' + randomBytes(32).toString('hex') + '.png'
  const bytes =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  assert((await call('put', { path, bytes })).ok)
  try {
    assert.equal((await call('get', { path })).data, 'data:image/png;base64,' + bytes)
    const check = await fetch(base + '/storage/v1/object/public/tiltich-receipts/' + path)
    assert(!check.ok)
    console.log('Private Storage round trip passed. Public object URL denied.')
  } finally {
    assert((await call('clearProbe', { path })).ok)
  }
}
