import { change, workerView } from '../domain.mjs'
const database = new Promise((resolve, reject) => {
  const req = indexedDB.open('tiltich', 1)
  req.onupgradeneeded = () => req.result.createObjectStore('local')
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
})
export async function local(key, value) {
  const tx = (await database).transaction('local', value === undefined ? 'readonly' : 'readwrite')
  const store = tx.objectStore('local')
  const req =
    value === undefined ? store.get(key) : value === null ? store.delete(key) : store.put(value, key)
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(req.result)
    tx.onabort = () => reject(tx.error)
  })
}

export const actor = (s) => s?.actor || s?.role
export const key = (s) => 'queue-' + actor(s)
export const pending = async (s) => (await local(key(s))) || []
export const cowPhotoKey = (id, view) => 'cow-photo/' + id + '/' + view
export const clearCowPhotos = () => local(IDBKeyRange.bound('cow-photo/', 'cow-photo/\uffff'), null)
let serialized = Promise.resolve()
export const lock = (fn) => {
  if (navigator.locks) return navigator.locks.request('tiltich-write', fn)
  const job = serialized.then(fn, fn)
  serialized = job.catch(() => {})
  return job
}
export async function api(route, body, code) {
  const access = code ?? (await local('device'))
  const headers = access ? { 'X-Tiltich-Access': access } : {}
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), body?.photo || body?.cowPhotos ? 60000 : 15000)
  try {
    const resp = await fetch('/api/v1/' + route, {
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
      headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) },
      credentials: 'same-origin',
      cache: 'no-store',
      signal: ctrl.signal,
    })
    if (resp.redirected || !resp.headers.get('content-type')?.includes('application/json'))
      throw Error('Reconnect to Tiltich.')
    const result = await resp.json()
    if (!resp.ok)
      throw Object.assign(new Error(result.error || 'Sync interrupted.'), { status: resp.status })
    return result
  } finally {
    clearTimeout(timer)
  }
}
export function project(state, queue) {
  let rows = state.rows
  for (const m of queue) {
    if (m.problem) continue
    try {
      const r = change(rows, m, state.role === 'Owner')
      rows = rows.filter((x) => x.id !== r.id)
      if (!r.void && r.review !== 'Rejected') rows = [...rows, r]
    } catch {
      continue
    }
  }
  return state.role === 'Worker' ? workerView(rows) : rows
}
export async function registerRetry() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg?.active && reg.sync) await reg.sync.register('tiltich-outbox')
  } catch {}
}
// Commit only the acknowledged ID. The server deduplicates a replay after interruptions.
export async function drain(state) {
  const sent = new Set()
  for (;;) {
    const queue = await pending(state)
    const m = queue.find((x) => !x.problem && !sent.has(x.id))
    if (!m) break
    sent.add(m.id)
    if (actor(m) !== actor(state)) throw Error('The signed-in account changed.')
    try {
      const { problem, ...payload } = m
      const ack = await api('sync', payload)
      if (!ack.ok || (state.cloud && ack.id !== m.id)) throw Error('No receipt for this entry.')
    } catch (e) {
      if (![400, 409, 413, 415, 422].includes(e.status)) throw e
      await lock(async () => {
        const q = await pending(state)
        await local(
          key(state),
          q.map((x) => (x.id === m.id ? { ...x, problem: e.message } : x)),
        )
      })
      continue
    }
    await lock(async () => {
      const latest = await local('state')
      if (actor(latest) !== actor(state)) throw Error('Session changed.')
      const q = await pending(state)
      if (!q.find((r) => r.id === m.id)) return
      // A full device cache must not prevent acknowledging a successful upload.
      for (const [view, data] of Object.entries(m.cowPhotos || {}))
        await local(cowPhotoKey(m.target, view), { version: m.id, data }).catch(() => {})
      // The revision remains unchanged until we fetch the authoritative version.
      await local('state', { ...latest, rows: project(latest, [m]) })
      await local(
        key(state),
        q.filter((x) => x.id !== m.id),
      )
    })
  }
}
