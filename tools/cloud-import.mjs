// Deploy-time transfer only. The secret and local DB contents never enter the Site repository.
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
const target = new URL(process.argv[2])
if (target.protocol !== 'https:' || target.hostname !== 'tiltich-smart-farm.nosh-6705.chatgpt.site')
  throw Error('Unexpected destination')
if (!process.stdin.isTTY) throw Error('Requires a terminal')
const credentials = await new Promise((resolve) => {
  let line = ''
  process.stdin.setRawMode(true)
  process.stdin.setEncoding('utf8')
  const read = (chunk) => {
    line += chunk
    if (!/[\r\n]/.test(line)) return
    process.stdin.off('data', read)
    process.stdin.setRawMode(false)
    process.stdin.pause()
    resolve(JSON.parse(line.trim()))
  }
  process.stdin.on('data', read)
  console.error('Waiting for private import authorization on hidden stdin.')
})
const headers = { 'Content-Type': 'application/json', 'X-Tiltich-Import': credentials.secret }
if (credentials.service) headers['OAI-Sites-Authorization'] = 'Bearer ' + credentials.service
async function call(url, body) {
  const r = await fetch(new URL(url, target), {
    headers,
    redirect: 'error',
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
  })
  console.log('Response', r.status)
  if (!r.ok) throw Error('Request failed')
  return r.json()
}
if (process.argv[3] === 'verify') {
  delete headers['X-Tiltich-Import']
  for (const path of [
    '/',
    '/sw.js',
    '/app.js',
    '/api/v1/session',
    '/api/v1/state',
    '/api/v1/photo?id=unavailable',
  ]) {
    const res = await fetch(new URL(path, target), { headers, redirect: 'error' })
    console.log(
      path,
      res.status,
      res.headers.get('content-type'),
      res.headers.get('content-security-policy')?.slice(0, 280),
    )
    if (path === '/api/v1/session') console.log(JSON.stringify(await res.json()))
    if ((path.includes('state') || path.includes('photo')) && res.status !== 401)
      throw Error('Check private data authorization')
  }
  process.exit(0)
}
const before = await call('/api/v1/initialize')
console.log('Cloud counts', before.records, before.imported)
if (process.argv[3] === 'check') process.exit(0)
const db = new DatabaseSync(join(process.env.LOCALAPPDATA, 'Tiltich', 'farm.sqlite'), { readOnly: true })
const rows = db
  .prepare('SELECT body FROM records ORDER BY rowid')
  .all()
  .map((x) => JSON.parse(x.body))
if (rows.some((r) => r.photo) || !rows.length)
  throw Error('Recheck data and attachments before continuing.')
db.close()
const digest = createHash('sha256').update(JSON.stringify(rows)).digest('hex')
if (before.records === 0 && process.argv[3] === 'transfer') await call('/api/v1/initialize', { rows })
const after = await call('/api/v1/initialize')
if (after.imported !== rows.length || after.checksum !== digest)
  throw Error('Source and import differ. No records overwritten.')
console.log('Full data comparison passed.', rows.length, 'source rows verified.')
