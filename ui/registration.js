import { AuthClient } from '@supabase/auth-js'
import { base, publishable } from '../tiltich-online/src/config.mjs'
const redirect = () => location.origin + '/'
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
export function auth() {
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
export async function providers() {
  const r = await fetch(base + '/auth/v1/settings', { headers: { apikey: publishable }, cache: 'no-store' })
  if (!r.ok) throw Error('Unable to check sign-in options.')
  return (await r.json()).external
}
export function confirmation() {
  const query = new URLSearchParams(location.search)
  return query.has('code') || query.has('error_description') || location.hash.startsWith('#error=')
}
export async function exchange() {
  const code = new URLSearchParams(location.search).get('code')
  history.replaceState(null, '', '/')
  if (!code) throw Error('Link unavailable.')
  return verified(await auth().exchangeCodeForSession(code))
}
export async function verified({ data, error }) {
  if (error || !data?.session?.access_token) throw error || Error('Confirm your account first.')
  // A verified access token is exchanged for a revocable device session by the server.
  const jwt = data.session.access_token
  memory.clear()
  return jwt
}
export async function startEmail(email) {
  const { error } = await auth().signInWithOtp({
    email,
    options: { emailRedirectTo: redirect(), shouldCreateUser: true },
  })
  if (error) throw error
}
export async function startGoogle() {
  const { error } = await auth().signInWithOAuth({
    provider: 'google',
    options: { redirectTo: redirect() },
  })
  if (error) throw error
}
export async function startPhone(phone) {
  const { error } = await auth().signInWithOtp({
    phone,
    options: { channel: 'sms', shouldCreateUser: true },
  })
  if (error) throw error
}
export async function confirmPhone(phone, token) {
  return verified(await auth().verifyOtp({ phone, token, type: 'sms' }))
}
