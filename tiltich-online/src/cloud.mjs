import { change, cowPhotoLimits, workerView } from './domain.mjs'
import assets from './assets.json' with { type: 'json' }
import { base, publishable } from './config.mjs'
const encoder = new TextEncoder()
const digest = async (s) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(s))), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
const headers = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'Content-Security-Policy':
    "default-src 'self'; connect-src 'self' https://bwtlgsdlayafxletkvja.supabase.co; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
}
const send = (data, status = 200) => Response.json(data, { status, headers })
function deny(code, message) {
  throw Object.assign(new Error(message), { status: code })
}

function ownerIdentity(request, env) {
  const email = request.headers.get('oai-authenticated-user-email')
  const id = request.headers.get('oai-authenticated-user-id')
  return !!(env.OWNER_EMAIL && id && email && email.toLowerCase() === env.OWNER_EMAIL)
}
function newCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (i) => alphabet[i % 32]).join('')
}
async function loadBody(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) deny(415, 'Use JSON.')
  if (Number(request.headers.get('content-length')) > 1900000) deny(413, 'Image too large.')
  const txt = await request.text()
  if (txt.length > 1900000) deny(413, 'Image too large.')
  try {
    const obj = JSON.parse(txt)
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj
  } catch {}
  deny(400, 'Invalid data.')
}

async function gateway(env, op, p = {}) {
  const r = await fetch(base + '/functions/v1/tiltich-farm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tiltich-server': env.FARM_BRIDGE },
    body: JSON.stringify({ op, p }),
    redirect: 'manual',
  })
  if (!r.ok) deny(503, 'Sync unavailable. Your entries stay on this phone.')
  return r.json()
}
async function accountUser(jwt) {
  const response = await fetch(base + '/auth/v1/user', {
    headers: { apikey: publishable, Authorization: 'Bearer ' + jwt },
    redirect: 'manual',
  })
  if (response.status >= 500) deny(503, 'Reconnect to verify this account.')
  if (!response.ok) deny(401, 'Please sign in again.')
  return response.json()
}
async function verifier(env, body) {
  if (
    !Number.isInteger(body.slot) ||
    body.slot < 1 ||
    body.slot > 5 ||
    typeof body.pin !== 'string' ||
    !/^\d{4}$/.test(body.pin)
  )
    deny(422, 'Select a worker number and enter four digits.')
  if (!env.PIN_PEPPER) deny(503, 'Worker sign-in is unavailable.')
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(env.PIN_PEPPER),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode('tiltich:' + body.slot + ':' + body.pin))
  return {
    slot: body.slot,
    verifier: Array.from(new Uint8Array(mac), (n) => n.toString(16).padStart(2, '0')).join(''),
  }
}
// Derive a separate object key for each photo and edit. Clients never supply storage paths.
async function cowPhotoPath(version, view) {
  if (!uuid(version) || !Object.hasOwn(cowPhotoLimits, view)) deny(404, 'Photo unavailable.')
  return version + '/' + await digest('tiltich:herd:' + version + ':' + view) + '.jpeg'
}
async function sync(db, m, user, session) {
  const { actor, role, name } = user
  if (m.role !== role || m.actor !== actor) deny(403, 'Reconnect with the account that logged this entry.')
  if (role !== 'Owner' && !['add', 'complete'].includes(m.op)) deny(403, 'Owner required.')
  if (
    typeof m.id !== 'string' ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(m.id)
  )
    deny(400, 'Invalid activity ID.')
  const { photo, cowPhotos, ...rest } = m
  if (JSON.stringify(rest).length > 65000) deny(413, 'Activity too large.')
  for (let attempt = 0; attempt < 4; attempt++) {
    const { seen, rev, rows } = await db('read', { id: m.id })
    if (seen) {
      if (seen !== actor) deny(409, 'Activity ID is already in use.')
      return send({ ok: true, id: m.id })
    }
    let path
    if (!rev) deny(503, 'Waiting for initial farm import.')
    let row
    try {
      row = change(rows, m, role === 'Owner')
    } catch (err) {
      deny(422, err instanceof TypeError ? 'Invalid activity.' : err.message)
    }
    if (m.op === 'add') {
      row.author = name
      row.submittedBy = actor
      row.uploadedAt = Date.now()
    }
    if (m.op === 'complete') row.completedBy = name
    if (photo) {
      if (
        m.op !== 'add' ||
        !['expense', 'income', 'plucking', 'payout'].includes(row.kind) ||
        typeof photo !== 'string' ||
        photo.length > 1800000 ||
        !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(photo)
      )
        deny(422, 'Choose a smaller JPEG, PNG or WebP.')

      const [, ext, bytes] = photo.match(/^data:image\/(jpeg|png|webp);base64,(.+)$/)
      path = m.id + '/' + (await digest(photo)) + '.' + ext
      if (!attempt) {
        const put = await db('put', { path, bytes })
        if (!put.ok) deny(503, 'Receipt upload interrupted.')
      }
      row.photo = true
    }
    if (!attempt && cowPhotos) {
      for (const [view, data] of Object.entries(cowPhotos)) {
        const path = await cowPhotoPath(m.id, view)
        const put = await db('put', { path, bytes: data.split(',')[1] })
        if (!put.ok) deny(503, 'Animal photo upload interrupted.')
      }
    }
    const result = await db('append', { id: m.id, actor, rev, row, path, ...session })
    if (result.expired) deny(401, 'Sign in again to sync.')
    if (result.ok) return send({ ok: true, id: m.id })
  }
  deny(503, 'Sync is busy. Retrying automatically.')
}
const uuid = (x) => typeof x === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x)
async function route(request, env, db, getAccount) {
  const url = new URL(request.url),
    path = url.pathname,
    post = request.method === 'POST'
  if (!post && !['GET', 'HEAD'].includes(request.method)) deny(405, 'Method unavailable.')
  if (!path.startsWith('/api/v1/')) {
    const asset = Object.hasOwn(assets, path) && assets[path]
    if (!asset || post) deny(404, 'Not found.')
    const [type, encoded] = asset
    const data = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
    return new Response(request.method === 'HEAD' ? null : data, {
      headers: { ...headers, 'Content-Type': type },
    })
  }

  const op = path.slice(8)
  if (post && request.headers.has('Origin') && request.headers.get('Origin') !== url.origin)
    deny(403, 'Use the Tiltich address.')
  if (post && (op === 'pin' || op === 'account')) {
    const body = await loadBody(request)
    const code = newCode()
    const token = { digest: await digest(code) }
    if (op === 'pin') {
      const result = await db('pin', { ...(await verifier(env, body)), ...token })
      if (!result.ok)
        deny(401, 'Check your worker number and PIN. After five incorrect attempts, wait 15 minutes.')
    } else {
      if (typeof body.jwt !== 'string' || body.jwt.length > 16000) deny(401, 'Verify your account first.')
      const u = await getAccount(body.jwt)
      const contact = (u.email_confirmed_at && u.email) || (u.phone_confirmed_at && u.phone)
      if (!contact || !uuid(u.id) || u.is_anonymous)
        deny(403, 'Confirm your email address or phone number first.')
      const result = await db('account', { uid: u.id, contact, ...token })
      if (result.pending) return send({ pending: true })
      if (!result.ok) deny(403, 'Request access from the farm owner.')
    }
    return send({ code })
  }
  const access = request.headers.get('X-Tiltich-Access')
  const session = access && /^[A-Z2-9]{24}$/.test(access) ? { digest: await digest(access) } : {}
  const user = access
    ? session.digest
      ? await db('session', session)
      : {}
    : ownerIdentity(request, env)
      ? { role: 'Owner', actor: 'Owner', name: 'Farm owner', primary: true }
      : {}
  if (op === 'session' && !post)
    return send({
      app: 'Tiltich',
      cloud: true,
      role: user.role || null,
      wrongAccount: !user.role && !!request.headers.get('oai-authenticated-user-id'),
    })
  if (!user.role) deny(401, 'Please sign in to sync this device.')
  if (op === 'herd-photos' && request.method === 'GET') return send(assets[path])
  if (op === 'herd-photo' && request.method === 'GET') {
    const key = await cowPhotoPath(url.searchParams.get('version'), url.searchParams.get('view'))
    return send(await db('get', { path: key }))
  }
  const owner = user.role === 'Owner'
  if (op === 'state' && !post) {
    const since = url.searchParams.get('actor') === user.actor ? url.searchParams.get('since') : null
    const [state, admin] = await Promise.all([
      db('read', { since }),
      owner ? db('manage', { primary: !!user.primary }) : {},
    ])
    if (!state.rev) deny(503, 'Farm import is pending.')
    const info = {
      ...user,
      ...admin,
      cloud: true,
      expires: user.expires || Date.now() + 30 * 86400000,
      rev: state.rev,
    }
    if (state.rows)
      info.rows = owner
        ? state.rows.filter((r) => !r.void && r.review !== 'Rejected')
        : workerView(state.rows)
    return send(info)
  }
  if (op === 'sync' && post) return sync(db, await loadBody(request), user, session)
  if (op === 'logout' && post) {
    if (session.digest) await db('logout', session)
    return send({})
  }
  if (!owner) deny(403, 'Owner access required.')
  if (op === 'weather' && !post) {
    const sites = await db('weather')
    return send(sites.map(({ name, target, kind, status, observed_at, conditions, forecast }) =>
      ({ name, target, kind, status, observed_at, conditions, forecast })))
  }
  if (op === 'worker' && post) {
    const body = await loadBody(request)
    let input
    if (uuid(body.revoke)) input = { revoke: body.revoke }
    else {
      input = await verifier(env, body)
      if (uuid(body.reset)) input.reset = body.reset
      else {
        if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 60)
          deny(422, 'Enter a worker name.')
        input.name = body.name.trim()
      }
    }
    const r = await db('worker', input)
    if (!r.ok) deny(409, 'Worker access changed. Refresh the list and try again.')
    return send({ ok: true })
  }
  if (op === 'member' && post) {
    if (!user.primary) deny(403, 'Use the original owner sign-in to approve accounts.')
    const { uid, approve, contact } = await loadBody(request)
    if (!uuid(uid) || typeof approve !== 'boolean' || typeof contact !== 'string')
      deny(422, 'Select a verified account.')
    const r = await db('authorize', { uid, approve, contact })
    if (!r.ok) deny(409, 'Account changed. Refresh and try again.')
    return send({ ok: true })
  }
  if (op === 'photo' && !post) {
    const { path } = await db('photo', { id: url.searchParams.get('id') || '' })
    if (!path) deny(404, 'Receipt unavailable.')
    return send(await db('get', { path }))
  }
  deny(404, 'Unknown route.')
}
export async function handle(request, env, db = (op, p) => gateway(env, op, p), getAccount = accountUser) {
  try {
    return await route(request, env, db, getAccount)
  } catch (err) {
    if (!err.status) console.error('Farm request failed', err?.name)
    return send({ error: err.status ? err.message : 'Server busy. Retrying sync.' }, err.status || 503)
  }
}
export default { fetch: (request, env) => handle(request, env) }
