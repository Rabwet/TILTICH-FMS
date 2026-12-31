import { change, cowPhotoLimits, workerView, workerKinds, flagWithdrawals, reminders, alerts } from './domain.mjs'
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

function ownerEmail(env) {
  return typeof env.OWNER_EMAIL === 'string' ? env.OWNER_EMAIL.trim().toLowerCase() : ''
}
function isOwnerEmail(email, env) {
  return !!ownerEmail(env) && typeof email === 'string' && email.trim().toLowerCase() === ownerEmail(env)
}
function recoveryEnabled(env) { return env.OWNER_RECOVERY_ENABLED !== 'false' }
function ownerIdentity(request, env) {
  const email = request.headers.get('oai-authenticated-user-email')
  const id = request.headers.get('oai-authenticated-user-id')
  return recoveryEnabled(env) && !!id && isOwnerEmail(email, env)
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
async function notifyApproval(env, db, uid, contact) {
  // Pending users stay denied regardless of email service availability.
  const provider = env.BREVO_API_KEY ? 'brevo' : env.RESEND_API_KEY ? 'resend' : null
  if (!provider || !env.APPROVAL_FROM || !ownerEmail(env)) return 'unconfigured'
  try {
    const claim = await db('claim_approval_notice', { uid, contact })
    if (!claim.claimed) return claim.sent ? 'sent' : 'queued'
    const review = 'https://tiltich-smart-farm.nosh-6705.chatgpt.site/#Settings'
    const key = 'tiltich-approval/' + await digest(uid + ':' + claim.requested + ':' + contact)
    const subject='Tiltich Smart Farm: owner access approval requested'
    const text='A verified account (' + contact + ') has requested owner access. No farm data is available to this account yet. Review the pending request at ' + review + '\nSign in with your primary owner email, then use Farm accounts to Approve or Dismiss. Approval grants access to farm records and finances. Do not approve anyone you do not trust.'
    const response = provider === 'brevo'
      ? await fetch('https://api.brevo.com/v3/smtp/email', {
          method:'POST',redirect:'manual',
          headers:{'api-key':env.BREVO_API_KEY,'Content-Type':'application/json',accept:'application/json'},
          body:JSON.stringify({sender:{name:'Tiltich Smart Farm',email:env.APPROVAL_FROM},to:[{email:ownerEmail(env)}],subject,textContent:text}),
          signal:AbortSignal.timeout(8000)
        })
      : await fetch('https://api.resend.com/emails', {
          method:'POST',redirect:'manual',
          headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':key},
          body:JSON.stringify({from:env.APPROVAL_FROM,to:[ownerEmail(env)],subject,text}),
          signal:AbortSignal.timeout(8000)
        })
    if (!response.ok) return 'queued'
    const result = await response.json(), id = provider==='brevo' ? result.messageId : result.id
    if (typeof id !== 'string' || id.length > 200) return 'queued'
    const marked = await db('mark_approval_notice', { uid, contact, requested:claim.requested, id })
    return marked.ok ? 'sent' : 'queued'
  } catch { return 'queued' }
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
// The auth service verifies the JWT and the resulting account before this check.
// Reject OTP/magic-link/password tokens, including linked Google accounts that used email.
function verifiedGoogleMethod(jwt, user) {
  try {
    const parts = jwt.split('.')
    if (parts.length !== 3 || !parts[1]) return false
    const str = parts[1].replace(/-/g,'+').replace(/_/g,'/')
    const claims = JSON.parse(atob(str.padEnd(Math.ceil(str.length/4)*4,'=')))
    const providers = user.app_metadata?.providers
    const google = (Array.isArray(providers) && providers.includes('google')) ||
      user.identities?.some(i=>i.provider==='google')
    return claims.iss === base + '/auth/v1' && claims.sub === user.id && !!google &&
      Array.isArray(claims.amr) && claims.amr.some(a=>a && a.method==='oauth') &&
      !claims.amr.some(a=>a && ['magiclink','otp','password','recovery','email/signup','email_change'].includes(a.method))
  } catch { return false }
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
  if (role !== 'Owner') {
    const allowedAdd = m.op === 'add' && workerKinds.includes(m.data?.kind) &&
      !(m.data.kind === 'movement' && m.data.direction !== 'Use')
    if (role !== 'Worker' || (!allowedAdd && m.op !== 'complete') || m.cowPhotos !== undefined)
      deny(403, 'Owner required.')
  }
  if (
    typeof m.id !== 'string' ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(m.id)
  )
    deny(400, 'Invalid activity ID.')
  const { photo, cowPhotos, ...rest } = m
  if (JSON.stringify(rest).length > 65000) deny(413, 'Activity too large.')
  for (let attempt = 0; attempt < 4; attempt++) {
    const { seen, rev, rows } = await db('read', { id: m.id, v18:true })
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
    if (m.op === 'correct_treatment') row.edited_by = user.uid || 'Primary owner'
    if (m.op === 'update_rates') row.updated_by = user.uid || 'Primary owner'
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
    if(row.kind==='milk'){ delete row.withdrawal_conflict;delete row.treatment_ids }
    const result = await db('append', { id: m.id, actor, rev, row, path, ...session })
    if (result.expired) deny(401, 'Sign in again to sync.')
    if (result.ok) return send({ ok: true, id: m.id })
  }
  deny(503, 'Sync is busy. Retrying automatically.')
}
const uuid = (x) => typeof x === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x)
// Web Push uses an empty payload, so notifications cannot reveal farm records on the lock screen.
const pushOrigin = 'https://tiltich-smart-farm.nosh-6705.chatgpt.site'
const webPushBytes = (x) => btoa(String.fromCharCode(...new Uint8Array(x))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
function pushEndpoint(value) {
  if(typeof value !== 'string' || value.length>2048) return null
  try {
    const u=new URL(value)
    if(u.protocol!=='https:' || u.username || u.password || u.port || u.search || u.hash) return null
    const ok=(u.hostname==='fcm.googleapis.com' && (/^\/fcm\/send\/[A-Za-z0-9:_-]+$/.test(u.pathname)||/^\/wp\/[A-Za-z0-9:_-]+$/.test(u.pathname))) ||
      (u.hostname==='updates.push.services.mozilla.com' && /^\/wpush\/v[12]\/[A-Za-z0-9:_-]+$/.test(u.pathname)) ||
      (u.hostname==='web.push.apple.com' && /^\/[^/]+(?:\/[^/]+)*$/.test(u.pathname))
    return ok?u:null
  } catch {return null}
}
async function pushSend(env, endpoint, fetcher=fetch, clock=Date.now()) {
  const u=pushEndpoint(endpoint)
  if(!u || !env.PUSH_PUBLIC_KEY || !env.PUSH_PRIVATE_JWK) return {ok:false,status:400}
  const header=webPushBytes(new TextEncoder().encode(JSON.stringify({typ:'JWT',alg:'ES256'})))
  const claims=webPushBytes(new TextEncoder().encode(JSON.stringify({aud:u.origin,exp:Math.floor(clock/1000)+3600,sub:pushOrigin})))
  const unsigned=header+'.'+claims
  const key=await crypto.subtle.importKey('jwk',JSON.parse(env.PUSH_PRIVATE_JWK),{name:'ECDSA',namedCurve:'P-256'},false,['sign'])
  const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,new TextEncoder().encode(unsigned))
  const jwt=unsigned+'.'+webPushBytes(sig)
  try{
    const r=await fetcher(u.href,{method:'POST',redirect:'manual',headers:{Authorization:'vapid t='+jwt+', k='+env.PUSH_PUBLIC_KEY,TTL:'600',Urgency:'high'},signal:AbortSignal.timeout(8000)})
    return {ok:r.ok,status:r.status}
  }catch{return {ok:false,status:503}}
}
function localFarmDate(date=new Date()) { return new Date(date.getTime()+3*3600000).toISOString().slice(0,10) }
async function importantPushKeys(rows, members, device, date=localFarmDate()) {
  const owner=device.role==='Owner', own=owner&&device.primary===true
  // No record names, email addresses, or other app data are transmitted to the device push service.
  const view=owner?rows.filter(r=>!r.void&&!r.review):workerView(rows)
  const raw=[]
  for(const alert of alerts(view)) if(/DO NOT SELL MILK|withdrawal/i.test(alert)) raw.push('safety:'+date+':'+alert)
  if(own) for(const m of members) if(m.approved===false) raw.push('approval:'+m.uid)
  const since=new Date(Date.parse(date)-7*86400000).toISOString().slice(0,10)
  for(const r of reminders(view,date)) {
    if(!r.date||r.date>date) continue
    if(!r.target && r.date<since) continue
    if(/^Hold milk/.test(r.name)) continue // already covered by the milk safety alert
    const task=r.target?view.find(x=>x.id===r.target&&x.kind==='task'):null
    if(!owner&&task?.assigned&&device.name&&task.assigned!==device.name&&task.assigned!==device.actor&&!view.some(x=>x.kind==='cow'&&x.id===task.assigned)) continue
    raw.push('due:'+date+':'+(r.target||[r.enterprise,r.plot,r.season,r.name,r.date].join('|')))
  }
  return Array.from(new Set(await Promise.all(raw.slice(0,100).map(digest)))).sort()
}
async function dispatchPush(env, db) {
  if(!env.PUSH_PUBLIC_KEY||!env.PUSH_PRIVATE_JWK)return {ok:false,reason:'not configured'}
  const devices=await db('push_list')
  if(!Array.isArray(devices)||devices.length===0)return {ok:true,devices:0,sent:0}
  const [state,managed]=await Promise.all([db('read',{v18:true}),db('manage',{primary:true})])
  if(!Array.isArray(state.rows))return {ok:false,reason:'no records'}
  let sent=0,failed=0
  const rows=flagWithdrawals(state.rows)
  for(const d of devices.slice(0,100)) {
    const primary=d.role==='Owner'&&isOwnerEmail(d.contact,env)
    const keys=await importantPushKeys(rows,managed.members||[],{...d,primary})
    const claimId=crypto.randomUUID()
    const claim=await db('push_claim',{hash:d.hash,claim:claimId,keys})
    if(!claim.claimed) continue
    let result
    try {result=await pushSend(env,d.endpoint)}catch{result={ok:false,status:500}}
    if(result.ok){await db('push_mark',{hash:d.hash,claim:claimId,keys});sent++}
    else if([404,410].includes(result.status)){await db('push_drop',{hash:d.hash,claim:claimId})}
    else failed++
  }
  return {ok:true,devices:devices.length,sent,failed}
}

function scheduleUrgentPush(ctx,env,db) {
  if(ctx?.waitUntil && env.PUSH_PRIVATE_JWK && env.PUSH_PUBLIC_KEY) ctx.waitUntil(dispatchPush(env,db).catch(()=>{}))
}
async function route(request, env, db, getAccount, ctx) {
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
  if(op==='push-dispatch') {
    const proof=request.headers.get('X-Tiltich-Push-Cron')
    if(!post||!env.PUSH_CRON_SECRET||!proof||proof.length>200||await digest(proof)!==await digest(env.PUSH_CRON_SECRET))
      deny(403,'Not authorized.')
    return send(await dispatchPush(env,db))
  }
  if (post && request.headers.has('Origin') && request.headers.get('Origin') !== url.origin)
    deny(403, 'Use the Tiltich address.')
  if (post && (op === 'pin' || op === 'account')) {
    const body = await loadBody(request)
    const code = newCode()
    const token = { digest: await digest(code) }
    if (op === 'pin') {
      const client = request.headers.get('CF-Connecting-IP') || 'unknown'
      const client_hash = await digest('tiltich-client:' + env.PIN_PEPPER + ':' + client)
      const result = await db('pin', { ...(await verifier(env, body)), ...token, client_hash })
      if(result.retry_after) return Response.json(
        { error:'Too many incorrect PINs. Try again later.' },
        { status:429, headers:{...headers,'Retry-After':String(result.retry_after)} })
      if (!result.ok)
        deny(401, 'Check your worker number and PIN. After five incorrect attempts, wait 15 minutes.')
    } else {
      if (typeof body.jwt !== 'string' || body.jwt.length > 16000) deny(401, 'Verify your account first.')
      const u = await getAccount(body.jwt)
      if (!verifiedGoogleMethod(body.jwt, u)) deny(403, 'Use Continue with Google to sign in as owner.')
      // Authentication is not authorization. A confirmed phone alone is never an owner.
      // Use only server-verified identity, never the email supplied by a browser.
      if (!u.email_confirmed_at || !uuid(u.id) || u.is_anonymous ||
          typeof u.email !== 'string' || u.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email))
        deny(403, 'Confirm your email before requesting owner access. Workers use their assigned PIN.')
      // A verified Google/email identity is not automatically authorized. Existing approved contacts must match exactly.
      const contact = u.email.trim().toLowerCase()
      const result = await db('account', { uid: u.id, contact, ...token })
      if (result.pending) { scheduleUrgentPush(ctx,env,db); return send({ pending: true, notification: await notifyApproval(env, db, u.id, contact) }) }
      if (!result.ok) deny(403, 'Request access from the farm owner.')
    }
    return send({ code })
  }
  const access = request.headers.get('X-Tiltich-Access')
  const session = access && /^[A-Z2-9]{24}$/.test(access) ? { digest: await digest(access) } : {}
  let user = access
    ? session.digest
      ? await db('session', session)
      : {}
    : ownerIdentity(request, env)
      ? { role: 'Owner', actor: 'Owner', name: 'Farm owner', primary: true }
      : {}
  // Existing account sessions must still belong to a currently approved verified owner.
  // The current RPC supplies an immutable account UID; manage is server-only and
  // contains the current owner-approved members. No schema or gateway change.
  if (access && user.role === 'Owner') {
    const managed = await db('manage', { primary: true })
    const match = managed.members?.find(m => m.uid === user.uid && m.approved === true && typeof m.contact === 'string' && m.contact.includes('@'))
    user = match ? { ...user, primary: isOwnerEmail(match.contact, env) } : {}
  }
  if (op === 'session' && !post)
    return send({
      app: 'Tiltich',
      cloud: true,
      recoveryEnabled: recoveryEnabled(env),
      role: user.role || null,
      wrongAccount: !user.role && !!request.headers.get('oai-authenticated-user-id'),
    })
  if (!user.role) deny(401, 'Please sign in to sync this device.')
  if(op==='push-config'&&!post) {
    return send({enabled:!!(env.PUSH_PUBLIC_KEY&&env.PUSH_PRIVATE_JWK&&env.PUSH_CRON_SECRET),publicKey:env.PUSH_PUBLIC_KEY||null})
  }
  if(['push-register','push-status','push-remove','push-test'].includes(op)&&post) {
    if(!session.digest)deny(403,'Sign in using Google or Worker PIN first.')
    const body=await loadBody(request),endpoint=pushEndpoint(body.endpoint)
    if(!endpoint)deny(422,'Unsupported browser notification service.')
    const params={digest:session.digest,hash:await digest(endpoint.href)}
    if(op==='push-register') {
      if(!env.PUSH_PUBLIC_KEY||!env.PUSH_PRIVATE_JWK||!env.PUSH_CRON_SECRET)deny(503,'Phone notifications are not configured.')
      const out=await db('push_register',{...params,endpoint:endpoint.href})
      if(!out.ok)deny(401,'Sign in again to enable notifications.')
      return send(out)
    }
    if(op==='push-status')return send(await db('push_status',params))
    if(op==='push-remove')return send(await db('push_remove',params))
    const claim=await db('push_test_claim',params)
    if(!claim.ok)deny(429,'Enable phone alerts first, or wait one minute before another test.')
    const sent=await pushSend(env,claim.endpoint)
    if(!sent.ok)deny(503,'Phone alert not accepted by your browser push service. Try disabling and enabling phone alerts again.')
    return send({ok:true,message:'Test alert accepted. Check this device for a Tiltich notification.'})
  }
  if (op === 'herd-photos' && request.method === 'GET') return send(assets[path])
  if (op === 'herd-photo' && request.method === 'GET') {
    const key = await cowPhotoPath(url.searchParams.get('version'), url.searchParams.get('view'))
    return send(await db('get', { path: key }))
  }
  const owner = user.role === 'Owner'
  if (op === 'state' && !post) {
    const since = url.searchParams.get('actor') === user.actor ? url.searchParams.get('since') : null
    const [state, admin] = await Promise.all([
      db('read', { since, v18:true }),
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
    delete info.uid
    if (state.rows) {
      const rows=flagWithdrawals(state.rows)
      info.rows = owner ? rows.filter((r) => !r.void && r.review !== 'Rejected') : workerView(rows)
      if(owner && rows.some(r=>r.kind==='event' && r.correction_reason))info.treatmentAudit=await db('audit')
    }
    return send(info)
  }
  if (op === 'sync' && post) { const result=await sync(db, await loadBody(request), user, session); if(result.ok)scheduleUrgentPush(ctx,env,db); return result }
  if (op === 'logout' && post) {
    if (session.digest) await db('logout', session)
    return send({})
  }
  if (!owner) deny(403, 'Owner access required.')
  if (op === 'approval-mail-test' && post) {
    if (!user.primary) deny(403, 'Only the primary owner can test approval email.')
    if (!env.BREVO_API_KEY || !env.APPROVAL_FROM || !ownerEmail(env))
      deny(503, 'Approval email sender is not configured.')
    let response
    try {
      response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method:'POST', redirect:'manual',
        headers:{'api-key':env.BREVO_API_KEY,'Content-Type':'application/json',accept:'application/json'},
        body:JSON.stringify({
          sender:{name:'Tiltich Smart Farm',email:env.APPROVAL_FROM},to:[{email:ownerEmail(env)}],
          subject:'Tiltich Smart Farm: live approval email test',
          textContent:'This is a test from the live Tiltich server. No applicant has been approved and no farm data has changed. Review access requests: https://tiltich-smart-farm.nosh-6705.chatgpt.site/#Settings.'
        }),signal:AbortSignal.timeout(8000)
      })
    } catch { deny(503, 'Live email connection unavailable. No delivery confirmed.') }
    if (!response.ok) {
      let detail = {}
      try { detail = await response.json() } catch {}
      const ip = String(detail.message||'').match(/unrecognised IP address ([a-f0-9:.]+)/i)?.[1]
      if (response.status === 401 && ip) deny(503, 'Brevo blocked the live server IP: '+ip+'. Authorize only that IP in Brevo, then retry.')
      deny(503, 'Brevo did not accept the live email test. Check sender configuration.')
    }
    return send({ok:true,message:'Test email accepted. Check your Gmail inbox to confirm receipt.'})
  }
  if (op === 'weather' && !post) {
    const sites = await db('weather')
    return send(sites.map(({ name, target, kind, status, observed_at, conditions, forecast }) =>
      ({ name, target, kind, status, observed_at, conditions, forecast })))
  }
  if (op === 'worker' && post) {
    if (!user.primary) deny(403, 'Only the primary owner may manage worker passes.')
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
    if (!user.primary) deny(403, 'Verified owner access required.')
    const { uid, approve, contact } = await loadBody(request)
    if (!uuid(uid) || typeof approve !== 'boolean' || typeof contact !== 'string')
      deny(422, 'Select a verified account.')
    const managed = await db('manage', { primary: true })
    const target = managed.members?.find(m => m.uid === uid && m.contact === contact)
    if (!target) deny(409, 'Account changed. Refresh the pending request.')
    if (!approve && isOwnerEmail(target.contact, env)) deny(403, 'The primary owner cannot be removed here.')
    if (approve && (typeof target.contact !== 'string' || !target.contact.includes('@')))
      deny(403, 'Only verified email accounts may receive owner access.')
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
export async function handle(request, env, db = (op, p) => gateway(env, op, p), getAccount = accountUser, ctx) {
  try {
    return await route(request, env, db, getAccount, ctx)
  } catch (err) {
    if (!err.status) console.error('Farm request failed', err?.name)
    return send({ error: err.status ? err.message : 'Server busy. Retrying sync.' }, err.status || 503)
  }
}
export default { fetch: (request, env, ctx) => handle(request, env, undefined, undefined, ctx) }
