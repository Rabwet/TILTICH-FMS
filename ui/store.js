import { confirmation, exchange } from './registration'
import { change } from '../domain.mjs'
import { actor, api, local, lock, key, pending, project, drain, registerRetry, clearCowPhotos, annotate, discardFailed, payloadOf, pauseKey } from './queue'
export { api }

export function farmStore(update) {
  let state,
    queue = [],
    offline = false,
    error = '',
    fetching = false,
    again = false,
    cloud = false,
    ready = false
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('tiltich') : null
  const expired = () => state?.expires < Date.now()
  function emit() {
    const issues = queue.filter((m) => m.problem)
    const issue = issues.length
      ? issues.length + ' ' + (issues.length === 1 ? 'entry needs' : 'entries need') + ' attention.'
      : ''
    update(
      state
        ? { ...state, rows: project(state, queue), offline, queue, error: error || issue, fetching, ready }
        : { login: true, cloud, offline, error },
    )
  }
  async function boot() {
    try {
      state = await local('state')
      cloud = !!state?.cloud
      if (confirmation()) {
        cloud = true
        if (state && !expired()) {
          history.replaceState(null, '', '/')
          error = 'This device is already signed in. Sign out before switching accounts.'
        } else {
          state = null
          try {
            const jwt = await exchange()
            const result = await login({ role: 'Owner', jwt })
            if (result?.pending)
              update({
                login: true,
                cloud,
                notice:
                  'Your Google account is waiting for the primary owner’s approval. Sign in again after approval.',
              })
          } catch (e) {
            update({
              login: true,
              cloud,
              error: e.status ? e.message : 'Open Google sign-in again in this browser.',
            })
          }
          return
        }
      }
      if (state && !expired()) {
        queue = await pending(state)
        offline = !navigator.onLine
        emit()
        await sync()
      } else {
        state = null
        const info = await api('session')
        cloud = !!info.cloud
        if (info.role) {
          await refresh(info.role, true)
          sync()
        } else {
          if (cloud) await local('device', null)
          update({ login: true, ...info })
        }
      }
    } catch (e) {
      update({
        login: true,
        cloud,
        error: e.status ? e.message : 'Reconnect once to sign in and prepare this phone for offline use.',
      })
    }
  }
  async function refresh(role, login = false) {
    const previous = state
    const query = previous?.build18
      ? '?role=' + role + '&actor=' + encodeURIComponent(actor(previous)) + '&since=' + previous.rev
      : ''
    const fresh = await api('state' + query)
    if (fresh.role !== role || (previous && actor(fresh) !== actor(previous)))
      throw Object.assign(Error('Account changed. Sign in again.'), { status: 401 })
    await lock(async () => {
      const stored = await local('state')
      if (!login && actor(stored) !== actor(fresh))
        throw Object.assign(Error('Account changed.'), { status: 401 })
      state = { ...(login ? {} : stored), ...fresh, build18:true, lastSync: Date.now() }
      if (!state.rows) throw Error('Missing farm records.')
      await local('state', state)
      queue = await pending(state)
    })
    offline = false
    error = ''
    emit()
  }
  let retryTimer
  function schedule(at) {
    clearTimeout(retryTimer)
    if (!Number.isFinite(at)) return
    retryTimer = setTimeout(sync, Math.max(0, Math.min(2147483647, at - Date.now())))
  }
  async function sync() {
    if (!state) return
    if (fetching) {
      again = true
      return
    }
    schedule()
    if (expired()) {
      state = null
      error = 'Sign in again to continue. Pending entries are stored on this device.'
      emit()
      return
    }
    fetching = true
    try {
      const role = state.role
      const due = await drain(state)
      schedule(due)
      if (due <= Date.now() + 8000) registerRetry()
      await refresh(role)
    } catch (e) {
      if (e.status === 401) {
        state = null
        error = 'Sign in again to sync. Pending entries are stored on this device.'
        await local('state', null)
        await local('device', null)
        await local('herd-photos', null)
        await clearCowPhotos()
      } else if (e.status === 429 || e.status === 403) {
        error = e.message
        schedule(e.until ?? Date.now() + (e.retryAfter || 60000))
      } else if (e.status && e.status < 500) error = e.message
      else {
        offline = true
        if (queue.length) registerRetry()
      }
    } finally {
      if (state) queue = await pending(state)
      fetching = false
      emit()
      if (again) {
        again = false
        setTimeout(sync, 0)
      }
    }
  }
  async function submit(payload, replaceId) {
    if (!state || expired()) throw Error('Sign in again to continue.')
    await lock(async () => {
      const base = await local('state')
      if (!base || actor(base) !== actor(state)) throw Error('Reload to refresh your account.')
      const m = {
        ...payload,
        // A correction keeps the local ID and ordering so references stay valid.
        id: replaceId || crypto.randomUUID(),
        role: base.role,
        actor: actor(base),
        savedAt: Date.now(),
      }
      const before = await pending(base)
      if (replaceId && !before.some((m) => m.id === replaceId && m.problem))
        throw Error('This entry has already been handled.')
      change(project(base, before), m, base.role === 'Owner')
      const updated = annotate(replaceId ? before.map((x) => x.id === replaceId ? m : x) : [...before, m])
      await local(key(base), updated)
      state = base
      queue = updated
    })
    emit()
    registerRetry()
    sync()
  }
  async function retry(id) {
    if (!state || expired()) return
    await lock(async () => {
      const latest = await pending(state)
      queue = annotate(latest.map((x) =>
        x.id === id && x.problem && !x.missing_parent ? payloadOf(x) : x))
      await local(key(state), queue)
    })
    error = ''
    emit()
    registerRetry()
    return sync()
  }
  async function discard(id) {
    await lock(async () => {
      queue = discardFailed(await pending(state), id)
      await local(key(state), queue)
    })
    error = ''
    emit()
    sync()
  }
  async function login(data) {
    if (cloud) {
      const result =
        data.role === 'Worker'
          ? await api('pin', { slot: data.slot, pin: data.pin }, '')
          : await api('account', { jwt: data.jwt }, '')
      if (result.pending) return result
      if (!result.code) throw Error('Check your sign-in details.')
      await local('device', result.code)
    } else await api('login', data)
    let target='/'
    try {
      if(data.jwt && sessionStorage.getItem('tiltich-approval-review')==='Settings') target='/#Settings'
      sessionStorage.removeItem('tiltich-approval-review')
    } catch {}
    history.replaceState(null, '', target)
    state = null
    await refresh(data.role, true)
    const pause = await local(pauseKey(state))
    if (pause?.status === 403) await local(pauseKey(state), null)
    channel?.postMessage('account')
    navigator.storage?.persist?.().catch(() => {})
    sync()
  }
  async function logout() {
    if ((await pending(state)).length) throw Error('Sync pending entries before signing out.')
    const owner = cloud && state.role === 'Owner' && !state.account
    await api('logout', {})
    schedule()
    await lock(async () => {
      await local('state', null)
      await local('device', null)
      await local('herd-photos', null)
      await clearCowPhotos()
    })
    channel?.postMessage('account')
    if (owner) location.replace('/signout-with-chatgpt?return_to=%2F')
    else {
      history.replaceState(null, '', '/')
      location.reload()
    }
  }
  if (channel) channel.onmessage = () => location.reload()
  window.addEventListener('online', sync)
  window.addEventListener('offline', () => {
    offline = true
    if (state) emit()
  })
  window.addEventListener('focus', sync)
  window.addEventListener('pageshow', sync)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) sync()
  })
  navigator.serviceWorker?.addEventListener('message', (ev) => {
    if (ev.data === 'tiltich:sync') sync()
  })
  navigator.serviceWorker?.ready.then(() => {
    ready = true
    if (state) {
      emit()
      if (queue.length) registerRetry()
    }
  })
  setInterval(() => {
    if (!document.hidden) sync()
  }, 20000)
  return { boot, login, logout, submit, sync, discard, retry }
}
