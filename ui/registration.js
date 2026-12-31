import { base, publishable } from '../tiltich-online/src/config.mjs'
const redirect = () => {
  try{ if(location.hash==='#Settings')sessionStorage.setItem('tiltich-approval-review','Settings') }catch{}
  return location.origin+'/'
}
let client
// PKCE confirmation links must survive navigation. Keep provider tokens in memory only.
const memory = new Map()
const storage = {
  getItem: (k) => (k.endsWith('-code-verifier') ? localStorage.getItem(k) : (memory.get(k) ?? null)),
  setItem: (k, v) => {
    if (k.endsWith('-code-verifier')) localStorage.setItem(k, v)
    else memory.set(k, v)
  },
  removeItem: (k) => {
    memory.delete(k)
    if (k.endsWith('-code-verifier')) localStorage.removeItem(k)
  },
}
// Workers sign in through the farm API. Load the provider SDK only for a
// Google sign-in, including a return from the PKCE callback.
export async function auth() {
  if (client) return client
  const { AuthClient } = await import('@supabase/auth-js')
  return (client ||= new AuthClient({
    url: base + '/auth/v1',
    headers: { apikey: publishable },
    flowType: 'pkce',
    storageKey: 'tiltich-auth',
    autoRefreshToken: false,
    detectSessionInUrl: false,
    persistSession: true,
    storage,
  }))
}
const googleEnabled = typeof TILTICH_ENABLE_GOOGLE === 'undefined' || TILTICH_ENABLE_GOOGLE === true
export async function providers(signal) {
  if (!googleEnabled) return { google: false }
  const r = await fetch(base + '/auth/v1/settings', {
    headers: { apikey: publishable },
    cache: 'no-store',
    signal,
  })
  if (!r.ok) throw Error('Unable to check sign-in options.')
  const { external } = await r.json()
  return {
    google: googleEnabled && external?.google === true,
  }
}
export function confirmation() {
  const query = new URLSearchParams(location.search)
  return query.has('code') || query.has('error_description') || location.hash.startsWith('#error=')
}
export async function exchange() {
  const code = new URLSearchParams(location.search).get('code')
  history.replaceState(null, '', '/')
  if (!code) throw Error('Sign-in unavailable.')
  const client = await auth()
  return verified(await client.exchangeCodeForSession(code))
}
export async function verified({ data, error }) {
  if (error || !data?.session?.access_token) throw error || Error('Complete Google sign-in.')
  // A verified access token is exchanged for a revocable device session by the server.
  const jwt = data.session.access_token
  memory.clear()
  return jwt
}
export async function startGoogle() {
  const client = await auth()
  const { error } = await client.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: redirect() },
  })
  if (error) throw error
}
