import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from '../tiltich-online/src/cloud.mjs'
import manifest from '../tiltich-online/public-v30.json' with {type:'json'}
import { createHash } from 'node:crypto'

const request = (path, options) => new Request('https://preview.invalid' + path, options)
const unavailable = async () => { throw Error('Unexpected database or provider call') }
const session = async (env, headers) => {
  const res = await handle(request('/api/v1/session',{headers}), env, unavailable, unavailable)
  assert.equal(res.status, 200)
  return res.json()
}

test('v30 worker serves all public assets with pinned hashes', async () => {
  assert.equal(manifest.version, 30)
  assert.equal(Object.keys(manifest.files).length, 24)
  for (const [path, {sha256}] of Object.entries(manifest.files)) {
    const res = await handle(request(path), {}, unavailable, unavailable)
    assert.equal(res.status, 200, path)
    const digest = createHash('sha256').update(new Uint8Array(await res.arrayBuffer())).digest('hex')
    assert.equal(digest, sha256, path)
  }
})
test('recovery respects the configured owner and the recovery switch', async () => {
  const env = { OWNER_EMAIL: 'owner@example.test' }
  const headers = {'oai-authenticated-user-email': env.OWNER_EMAIL, 'oai-authenticated-user-id':'fixture'}
  assert.equal((await session(env, {})).role, null)
  assert.equal((await session(env, headers)).role, 'Owner')
  const disabled = await session({...env, OWNER_RECOVERY_ENABLED:'false'}, headers)
  assert.equal(disabled.role, null)
  assert.equal(disabled.recoveryEnabled, false)
  assert.equal((await session(env, {...headers,'oai-authenticated-user-email':'other@example.test'})).role, null)
})
test('anonymous requests cannot access protected state, photos or push configuration', async () => {
  for(const path of ['state','herd-photos','push-config']) {
    const res = await handle(request('/api/v1/'+path), {}, unavailable, unavailable)
    assert.equal(res.status, 401, path)
  }
})
test('a verified email alone cannot create a Google owner session', async () => {
  const user = {id:'990135c3-0f52-4226-8232-928586c48234',email:'member@example.test',
    email_confirmed_at:'2026-12-30',app_metadata:{provider:'email'}}
  const res = await handle(request('/api/v1/account', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({jwt:'synthetic'})
  }), {}, unavailable, async () => user)
  assert.equal(res.status,403)
  assert.match((await res.json()).error,/Google/)
})
test('push remains disabled without complete server configuration', async () => {
  const env = {OWNER_EMAIL:'owner@example.test'}
  const headers = {'oai-authenticated-user-email':env.OWNER_EMAIL,'oai-authenticated-user-id':'fixture'}
  const res = await handle(request('/api/v1/push-config',{headers}), env, unavailable, unavailable)
  assert.equal(res.status,200)
  assert.deepEqual(await res.json(),{enabled:false,publicKey:null})
})
