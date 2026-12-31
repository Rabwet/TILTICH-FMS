import http from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { mkdirSync, readFileSync, existsSync, readdirSync, unlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { execFile } from 'node:child_process'
import { change, cowPhotoLimits, workerView } from './domain.mjs'
import { herdPhotos } from './herd-photos/index.mjs'

const root = dirname(fileURLToPath(import.meta.url))
const types = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  woff2: 'font/woff2',
  svg: 'image/svg+xml',
  webmanifest: 'application/manifest+json',
  png: 'image/png',
  webp: 'image/webp',
  wav: 'audio/wav',
}
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const token = () => randomBytes(32).toString('hex')
const dataPath = join(process.env.LOCALAPPDATA || homedir(), 'Tiltich', 'farm.sqlite')
function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}
async function json(req) {
  let bytes = 0,
    body = []
  if (!req.headers['content-type']?.startsWith('application/json')) fail(415, 'JSON required.')
  for await (const b of req) {
    bytes += b.length
    if (bytes > 3000000) fail(413, 'Choose a smaller image.')
    body.push(b)
  }
  try {
    return JSON.parse(Buffer.concat(body))
  } catch {
    fail(400, 'Invalid data.')
  }
}
export function createFarm(path = dataPath) {
  mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS users(role TEXT PRIMARY KEY, name TEXT, salt TEXT, hash BLOB);
    CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY, role TEXT, expires INTEGER);
    CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS mutations(id TEXT PRIMARY KEY, role TEXT, target TEXT, op TEXT, previous TEXT, created INTEGER);
    CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY, data TEXT);`)
  const query = (sql) => db.prepare(sql)
  function snapshot() {
    const folder = join(dirname(path), 'backups')
    mkdirSync(folder, { recursive: true })
    const file = join(folder, 'farm-' + new Date().toISOString().slice(0, 10) + '.sqlite')
    if (!existsSync(file)) query('VACUUM INTO ?').run(file)
    for (const old of readdirSync(folder)
      .filter((s) => /^farm-\d{4}-\d\d-\d\d\.sqlite$/.test(s))
      .sort()
      .slice(0, -30))
      unlinkSync(join(folder, old))
  }
  if (path === dataPath) {
    snapshot()
    setInterval(() => {
      try {
        snapshot()
      } catch (e) {
        console.error('Backup failed', e.message)
      }
    }, 3600000).unref()
  }
  const user = (role) => query('SELECT * FROM users WHERE role=?').get(role)
  const records = () =>
    query('SELECT body FROM records ORDER BY rowid')
      .all()
      .map((r) => JSON.parse(r.body))
  const version = () => query('SELECT count(*) AS n FROM mutations').get().n
  function account(role, name, password) {
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      name.length > 60 ||
      typeof password !== 'string' ||
      password.length < 10 ||
      password.length > 128
    )
      fail(400, 'Enter a name and a password of 10 to 128 characters.')
    const salt = token()
    query('INSERT OR REPLACE INTO users VALUES (?,?,?,?)').run(
      role,
      name.trim(),
      salt,
      scryptSync(password, salt, 64),
    )
    query('DELETE FROM sessions WHERE role=?').run(role)
  }
  let failures = []
  function write(m, role) {
    if (!uuid.test(m.id)) fail(400, 'Missing activity identifier.')
    db.exec('BEGIN IMMEDIATE')
    try {
      if (!query('SELECT id FROM mutations WHERE id=?').get(m.id)) {
        const all = records()
        const r = change(all, m, role === 'Owner')
        if (m.cowPhotos) {
          for (const [view, data] of Object.entries(m.cowPhotos))
            query('INSERT INTO photos VALUES (?,?)').run('herd:' + m.id + ':' + view, data)
        }
        if (m.photo) {
          if (
            m.op !== 'add' ||
            !['expense', 'income', 'plucking', 'payout'].includes(r.kind) ||
            !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(m.photo)
          )
            fail(400, 'Choose a JPEG, PNG or WebP photo.')
          query('INSERT INTO photos VALUES (?,?)').run(r.id, m.photo)
          r.photo = true
        }
        if (m.op === 'add') r.author = role
        const previous = query('SELECT body FROM records WHERE id=?').get(r.id)?.body
        query('INSERT OR REPLACE INTO records VALUES (?,?)').run(r.id, JSON.stringify(r))
        query('INSERT INTO mutations VALUES (?,?,?,?,?,?)').run(
          m.id,
          role,
          r.id,
          m.op,
          previous || null,
          Date.now(),
        )
      }
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      if (e.code) throw e
      fail(e.status || 422, e.message)
    }
  }
  const server = http.createServer(async (req, res) => {
    const send = (data, status = 200, type = 'application/json') => {
      let b = Buffer.isBuffer(data) ? data : Buffer.from(JSON.stringify(data))
      if (b.length > 1000 && req.headers['accept-encoding']?.includes('gzip') && !type.includes('woff')) {
        b = gzipSync(b)
        res.setHeader('Content-Encoding', 'gzip')
      }
      res.writeHead(status, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy':
          "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
        'Referrer-Policy': 'no-referrer',
      })
      res.end(b)
    }
    try {
      const port = server.address().port
      const host = req.headers.host?.toLowerCase()
      const allowed = ['127.0.0.1:' + port, 'localhost:' + port, '[::1]:' + port]
      if (
        !allowed.includes(host) ||
        (req.headers.origin && req.headers.origin.toLowerCase() !== 'http://' + host)
      )
        fail(403, 'Open Tiltich on this computer.')
      const url = new URL(req.url, 'http://' + host)
      if (!url.pathname.startsWith('/api/v1/')) {
        const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
        const type = types[file.split('.').at(-1)]
        if (
          req.method !== 'GET' ||
          !type ||
          !/^(?:[\w.-]+|chunks\/[\w-]+\.js)$/.test(file) ||
          !existsSync(join(root, 'dist', file))
        )
          fail(404, 'Not found.')
        return send(readFileSync(join(root, 'dist', file)), 200, type)
      }
      const route = url.pathname.slice(8)
      const post = req.method === 'POST'
      const body = post ? await json(req) : {}
      const key = req.headers.cookie?.match(/(?:^|; )tiltich=([a-f0-9]+)/)?.[1] || ''
      const session = query('SELECT role, expires FROM sessions WHERE key=? AND expires>?').get(
        key,
        Date.now(),
      )
      if (route === 'session' && !post)
        return send({ app: 'Tiltich', setup: !user('Owner'), role: session?.role })
      if (route === 'login' && post) {
        const { role, password, name } = body
        if (!['Owner', 'Worker'].includes(role) || typeof password !== 'string' || password.length > 128)
          fail(400, 'Check your details.')
        failures = failures.filter((t) => Date.now() - t < 60000)
        if (failures.length >= 10) fail(429, 'Try again in one minute.')
        if (role === 'Owner' && !user('Owner') && body.setup === true) account('Owner', name, password)
        const u = user(role)
        if (!u || !timingSafeEqual(scryptSync(password, u.salt, 64), u.hash)) {
          failures.push(Date.now())
          fail(401, 'Check the role and password.')
        }
        const cookie = token()
        query('DELETE FROM sessions WHERE expires<=? OR key=?').run(Date.now(), key)
        query('INSERT INTO sessions VALUES (?,?,?)').run(cookie, role, Date.now() + 7 * 86400000)
        res.setHeader(
          'Set-Cookie',
          'tiltich=' + cookie + '; HttpOnly; SameSite=Strict; Max-Age=604800; Path=/',
        )
        return send({ role })
      }
      if (route === 'logout' && post) {
        query('DELETE FROM sessions WHERE key=?').run(key)
        res.setHeader('Set-Cookie', 'tiltich=; HttpOnly; SameSite=Strict; Max-Age=0; Path=/')
        return send({})
      }
      if (!session) fail(401, 'Sign in again to sync.')
      if (route === 'herd-photos' && req.method === 'GET') return send(herdPhotos)
      if (route === 'herd-photo' && req.method === 'GET') {
        const version = url.searchParams.get('version'), view = url.searchParams.get('view')
        if (!uuid.test(version) || !Object.hasOwn(cowPhotoLimits, view)) fail(404, 'Photo unavailable.')
        const image = query('SELECT data FROM photos WHERE id=?').get('herd:' + version + ':' + view)
        if (!image) fail(404, 'Photo unavailable.')
        return send(image)
      }
      const { role, expires } = session,
        owner = role === 'Owner'
      if (route === 'state' && !post) {
        const rev = version()
        const info = {
          role,
          name: user(role).name,
          expires,
          rev,
          worker: owner ? user('Worker')?.name : undefined,
        }
        if (url.searchParams.get('since') === String(rev) && url.searchParams.get('role') === role)
          return send(info)
        const all = records()
        return send({
          ...info,
          rows: owner ? all.filter((r) => !r.void && r.review !== 'Rejected') : workerView(all),
        })
      }
      if (route === 'sync' && post) {
        if (body.role !== role) fail(403, 'Sign in with the original role.')
        if (!owner && !['add', 'complete'].includes(body.op)) fail(403, 'Owner access required.')
        write(body, role)
        return send({ ok: true })
      }
      if (!owner) fail(403, 'Owner access required.')
      if (route === 'worker' && post) {
        account('Worker', body.name, body.password)
        return send({})
      }
      if (route === 'photo' && !post) {
        const row = query('SELECT data FROM photos WHERE id=?').get(url.searchParams.get('id') || '')
        if (!row) fail(404, 'No photo found.')
        return send(row)
      }
      fail(404, 'Unknown route.')
    } catch (e) {
      if (!e.status) console.error(e.message)
      send({ error: e.status ? e.message : 'Could not save. Check the local server.' }, e.status || 500)
    }
  })
  server.on('close', () => db.close())
  return server
}
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = createFarm()
  const port = Number(process.env.PORT || 4317)
  const address = 'http://127.0.0.1:' + port + '/'
  const launch = () => {
    if (process.platform === 'win32' && process.argv.includes('--open')) {
      execFile('rundll32.exe', ['url.dll,FileProtocolHandler', address], { windowsHide: true }, (e) => {
        if (e) console.log('Open ' + address + ' in your browser.')
      })
    }
  }
  app.on('error', async (e) => {
    if (e.code === 'EADDRINUSE') {
      try {
        const info = await (
          await fetch(address + 'api/v1/session', { redirect: 'error', signal: AbortSignal.timeout(2000) })
        ).json()
        if (info.app === 'Tiltich') {
          launch()
          return
        }
      } catch {}
    }
    console.error('Could not start Tiltich. ' + e.message)
    process.exitCode = 1
  })
  app.listen(port, '127.0.0.1', () => {
    console.log('Tiltich Smart Farm at ' + address + ' · Press Ctrl+C to stop.')
    launch()
  })
}
