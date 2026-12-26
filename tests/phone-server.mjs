// Disposable loopback farm, separate from the live Supabase database.
import { PGlite } from '@electric-sql/pglite'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { handle } from '../tiltich-online/src/cloud.mjs'
const pg = new PGlite()
await pg.exec(
  'create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);',
)
await pg.exec(readFileSync('supabase/migrations/202612200001_tiltich.sql', 'utf8'))
const uid = '990135c3-0f52-4226-8232-928586c48234'
await pg.query('insert into auth.users(id) values($1)', [uid])
await pg.exec('set role service_role')
for (const [idx, r] of [
  { id: 'C1', kind: 'cow', name: 'Alpha', status: 'Milking', enterprise: 'Dairy' },
  { kind: 'contact', name: 'Private supplier', id: 'X1' },
].entries())
  await pg.query(
    "insert into public.farm_log(seq,mutation,actor,target,body,recorded) values($1,$2,'import',$2,$3,0)",
    [idx + 1, r.id, r],
  )
const files = new Map()
async function db(op, p = {}) {
  if (op === 'weather') return []
  if (op === 'put') {
    files.set(p.path, 'data:image/' + p.path.split('.').pop() + ';base64,' + p.bytes)
    return { ok: true }
  }
  if (op === 'get') return { data: files.get(p.path) }
  try {
    return (await pg.query('select public.tiltich_api($1,$2) as result', [op, p])).rows[0].result
  } catch (e) {
    console.error(e.message, e.where)
    throw e
  }
}
const env = { OWNER_EMAIL: 'owner@example.test', PIN_PEPPER: randomBytes(32).toString('hex') }
async function user(jwt) {
  if (jwt === 'fixture-verified')
    return { email: 'example@example.test', email_confirmed_at: '2026-12-01', id: uid }
  if (jwt === 'fixture-phone') return { phone: '254700000000', phone_confirmed_at: '2026-12-02', id: uid }
  return { email: 'fake@example.test', id: uid }
}
let suspended = ''
createServer(async (req, res) => {
  // Block sync from the simulated device at the server too. Chrome may keep its
  // background worker online when only the page is emulating airplane mode.
  if (req.url === '/testing/suspend' && req.method === 'POST' && req.headers['x-fixture']) {
    suspended = req.headers['x-fixture']
    res.writeHead(204)
    res.end()
    return
  }
  const body = []
  for await (const c of req) body.push(c)
  if (req.url === '/api/v1/sync' && suspended && JSON.parse(Buffer.concat(body)).actor === suspended) {
    res.writeHead(503, { 'content-type': 'application/json' })
    res.end('{}')
    return
  }
  const request = new Request('http://127.0.0.1:8793' + req.url, {
    method: req.method,
    headers: req.headers,
    body: body.length ? Buffer.concat(body) : undefined,
  })
  const result = await handle(request, env, db, user)
  res.writeHead(result.status, Object.fromEntries(result.headers))
  res.end(Buffer.from(await result.arrayBuffer()))
}).listen(8793, '127.0.0.1', () => console.log('Disposable farm ready at http://127.0.0.1:8793'))
