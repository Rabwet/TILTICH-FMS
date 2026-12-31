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
export const pending = async (s) => annotate((await local(key(s))) || [])
export const pauseKey = (s) => 'sync-pause-' + actor(s)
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
    // A proxy may return an HTML error page. Keep its status but never persist that page.
    const json = resp.headers.get('content-type')?.includes('application/json')
    if (!resp.ok) {
      const result = json ? await resp.json().catch(() => null) : null
      const after = resp.headers.get('retry-after')
      const delay = after && /^\d+$/.test(after) ? Number(after) * 1000 : Date.parse(after) - Date.now()
      const message = typeof result?.error === 'string' && result.error.trim()
        ? result.error.trim().slice(0, 300) : 'Sync interrupted (HTTP ' + resp.status + ').'
      throw Object.assign(new Error(message), {
        status: resp.status,
        retryAfter: Number.isFinite(delay) && delay > 0 ? delay : undefined,
      })
    }
    if (resp.redirected || !json) throw Error('Reconnect to Tiltich.')
    return await resp.json()
  } finally {
    clearTimeout(timer)
  }
}

const localFields = new Set([
  'problem', 'status', 'last_http_status', 'last_error', 'next_retry_at', 'retry_count',
  'blocked_by', 'missing_parent',
])
export function payloadOf(m) {
  return Object.fromEntries(Object.entries(m).filter(([name]) => !localFields.has(name)))
}

// References may be nested, e.g. data.yields[].cow. Match complete IDs, never text fragments.
function dependencies(m, ids) {
  const refs = new Set()
  function visit(value) {
    if (typeof value === 'string' && ids.has(value) && value !== m.id) refs.add(value)
    else if (value && typeof value === 'object') Object.values(value).forEach(visit)
  }
  for (const [field, value] of Object.entries(payloadOf(m))) {
    if (!['id', 'actor', 'role', 'op', 'photo', 'cowPhotos', 'savedAt'].includes(field)) visit(value)
  }
  return [...refs]
}

export function annotate(queue) {
  const ids = new Set(queue.map((m) => m.id))
  return queue.map((m) => {
    const { blocked_by, ...entry } = m
    if (entry.problem) return { ...entry, status: 'failed' }
    const refs = dependencies(entry, ids)
    if (refs.length) return { ...entry, status: 'blocked', blocked_by: refs }
    if (entry.status === 'blocked') entry.status = entry.next_retry_at ? 'retrying' : 'pending'
    return entry
  })
}

export function retryAt(queue) {
  let earliest = Infinity
  for (const m of queue)
    if (!m.problem && !m.blocked_by && m.next_retry_at) earliest = Math.min(earliest, m.next_retry_at)
  return earliest
}

export function discardFailed(queue, id) {
  const annotated = annotate(queue)
  if (!annotated.some((m) => m.id === id && m.problem)) return annotated
  return annotate(annotated.filter((m) => m.id !== id).map((m) => {
    if (!m.blocked_by?.includes(id)) return m
    const problem = 'A linked entry was discarded. Correct this entry before syncing.'
    return { ...payloadOf(m), status: 'failed', missing_parent: true, problem, last_error: problem }
  }))
}

export function project(state, queue) {
  let rows = state.rows
  // Still project unacknowledged local parents while offline. Quarantined subtrees stay hidden.
  const unavailable = new Set(queue.filter((m) => m.problem).map((m) => m.id))
  if (unavailable.size) {
    const linked = annotate(queue)
    let count
    do {
      count = unavailable.size
      for (const m of linked)
        if (m.blocked_by?.some((id) => unavailable.has(id))) unavailable.add(m.id)
    } while (unavailable.size !== count)
  }
  for (const m of queue) {
    if (unavailable.has(m.id)) continue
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
// Serialize drains across tabs and service workers without holding the UI write lock over fetch.
let drainChain = Promise.resolve()
export function drain(state) {
  if (navigator.locks) return navigator.locks.request('tiltich-drain', () => flush(state))
  const job = drainChain.then(() => flush(state))
  drainChain = job.catch(() => {})
  return job
}

async function flush(state) {
  const pause = await local(pauseKey(state))
  if (pause?.until > Date.now())
    throw Object.assign(new Error(pause.message), { status: pause.status, until: pause.until })
  const sent = new Set()
  for (;;) {
    const queue = await pending(state)
    const m = queue.find((x) => !x.problem && !x.blocked_by &&
      !(x.next_retry_at > Date.now()) && !sent.has(x.id))
    if (!m) return retryAt(queue)
    sent.add(m.id)
    if (actor(m) !== actor(state) || actor(await local('state')) !== actor(state))
      throw Error('The signed-in account changed.')
    try {
      const ack = await api('sync', payloadOf(m))
      if (!ack.ok || (state.cloud && ack.id !== m.id)) throw Error('No receipt for this entry.')
    } catch (e) {
      if (e.status === 429 || e.status === 403) {
        e.until = Date.now() + (e.retryAfter || 60000)
        await local(pauseKey(state), { until: e.until, message: e.message, status: e.status })
        throw e
      }
      const transient = e.status === 404 || (e.status >= 500 && e.status < 600)
      // Transport failures, expired sessions and account-wide failures never consume row retries.
      if (!transient && ![400, 409, 413, 415, 422].includes(e.status)) throw e
      await lock(async () => {
        const q = await pending(state)
        const updated = q.map((x) => {
          if (x.id !== m.id) return x
          const retry_count = (x.retry_count || 0) + (transient ? 1 : 0)
          const failure = { ...payloadOf(x), retry_count, last_http_status: e.status, last_error: e.message }
          if (!transient || retry_count >= 5)
            return { ...failure, status: 'failed', problem: e.message }
          const delay = Math.max(1000 * 2 ** (retry_count - 1), e.retryAfter || 0)
          return { ...failure, status: 'retrying', next_retry_at: Date.now() + delay }
        })
        await local(key(state), annotate(updated))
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
        annotate(q.filter((x) => x.id !== m.id)),
      )
    })
  }
}
