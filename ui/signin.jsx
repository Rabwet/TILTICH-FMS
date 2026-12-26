import React, { useState, useEffect } from 'react'
import { ArrowRight, ShieldCheck } from 'lucide-react'
import { providers, startEmail, startPhone, startGoogle, confirmPhone } from './registration'
import { accountErrors, EntryForm, Field, phoneNumber } from './fields'

export const slots = [1, 2, 3, 4, 5]
export function PIN({ label = '4-digit PIN', name = 'pin' }) {
  return (
    <Field label={label}>
      <input
        name={name}
        type="password"
        inputMode="numeric"
        required
        pattern="[0-9]{4}"
        minLength={4}
        maxLength={4}
        autoComplete="off"
      />
    </Field>
  )
}

export function CloudSignIn({ account, store }) {
  const [method, choose] = useState('email'),
    [available, set] = useState({}),
    [error, fail] = useState(account.error || ''),
    [notice, say] = useState(account.notice || ''),
    [busy, wait] = useState(false),
    [number, remember] = useState('')
  const worker = method === 'worker',
    phone = method === 'phone'
  const action = {
    email: 'Send email link',
    phone: number ? 'Confirm phone' : 'Send SMS code',
    worker: 'Open field log',
    google: 'Continue with Google',
  }
  useEffect(() => {
    providers()
      .then(set)
      .catch(() => set({ unknown: true }))
  }, [])
  function select(value) {
    choose(value)
    fail('')
    say('')
    remember('')
  }
  async function submit(data, report) {
    const fields = Object.fromEntries(data)
    fail('')
    say('')
    wait(true)
    try {
      if (worker) {
        await store.login({ role: 'Worker', pin: fields.pin, slot: Number(fields.slot) })
      } else if (method === 'google') {
        await startGoogle()
      } else if (phone && !number) {
        const value = phoneNumber(fields.phone)
        await startPhone(value)
        remember(value)
      } else if (phone) {
        const jwt = await confirmPhone(number, fields.token)
        const result = await store.login({ role: 'Owner', jwt })
        if (result?.pending) {
          remember('')
          say('Phone confirmed. Ask the farm owner to approve your account, then sign in again.')
        }
      } else {
        await startEmail(fields.email.trim())
        say('Check your inbox. Open the confirmation link in this browser to finish signing in.')
      }
    } catch (e) {
      const msg = e.message || ''
      if (e.status === 429) fail('Please wait a minute before trying again.')
      else if (worker && e.status === 401) report({ pin: msg })
      else if (
        number &&
        (e.code === 'otp_expired' || /invalid.*(token|code)|token.*(invalid|expired)/i.test(msg))
      )
        report({
          token: 'This code is invalid or has expired. Check the latest text or request a new code.',
        })
      else if (phone && !number && /invalid.*phone|phone.*invalid/i.test(msg))
        report({ phone: 'Check the phone number and country code, then try again.' })
      else if (method === 'email' && /authorized|sending.*email|email.*not allowed/i.test(msg))
        report({
          email: 'Email delivery is limited to Supabase project team addresses. Contact the farm owner.',
        })
      else if (method === 'email' && /invalid.*email|email.*invalid/i.test(msg))
        report({ email: 'Check the email address for typos and try again.' })
      else fail(e.status ? msg : 'Reconnect to the internet and try again.')
    } finally {
      wait(false)
    }
  }
  return (
    <EntryForm className="cloud-login" validate={accountErrors} onSave={submit}>
      <h1>Sign in to Tiltich</h1>
      <p>
        {worker
          ? 'Sign in online once to prepare this phone for offline use.'
          : 'Use your farm account or select Worker PIN to open the field log.'}
      </p>
      {!worker && (
        <>
          <a className="owner-entry" href="/signin-with-chatgpt?return_to=%2F" target="_top">
            <ShieldCheck size={19} /> Owner sign-in with ChatGPT
          </a>
          <div className="alternative">or</div>
        </>
      )}
      <Field label="Sign-in method">
        <select name="method" value={method} disabled={busy} onChange={(e) => select(e.target.value)}>
          <option value="email">Email link</option>
          <option value="worker">Worker PIN</option>
          <option value="phone" disabled={!available.phone}>
            Phone (SMS){!available.phone && ' · unavailable'}
          </option>
          <option value="google" disabled={!available.google}>
            Google{!available.google && ' · unavailable'}
          </option>
        </select>
      </Field>
      {worker ? (
        <>
          <Field label="Worker number">
            <select name="slot" required defaultValue="">
              <option disabled value="">
                Select your number
              </option>
              {slots.map((i) => (
                <option key={i} value={i}>
                  Worker {i}
                </option>
              ))}
            </select>
          </Field>
          <PIN />
        </>
      ) : phone ? (
        number ? (
          <Field label="SMS verification code" hint={'Enter the code sent to ' + number + '.'}>
            <input
              key="sms"
              autoFocus
              required
              name="token"
              inputMode="numeric"
              pattern="[0-9]{4,10}"
              autoComplete="one-time-code"
            />
          </Field>
        ) : (
          <Field label="Phone number" hint="For example, 0700 000 000 or +254 700 000 000.">
            <input key="phone" required name="phone" type="tel" autoComplete="tel" />
          </Field>
        )
      ) : method === 'email' ? (
        <Field label="Email address">
          <input
            key="email"
            required
            name="email"
            type="email"
            autoComplete="email"
            onChange={() => say('')}
          />
        </Field>
      ) : null}
      {notice && (
        <div className="confirm-note" role="status">
          {notice}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="primary" disabled={busy}>
        {busy ? 'Connecting…' : action[method]} <ArrowRight size={17} />
      </button>
      {number && (
        <button className="link more" type="button" disabled={busy} onClick={() => select('phone')}>
          Change number or request a new code
        </button>
      )}
      {available.unknown && !worker && <p>Reconnect to check available sign-in methods.</p>}
      {!worker && !notice && <p className="access-help">New farm accounts need the owner’s approval.</p>}
      {!worker && account.wrongAccount && (
        <p className="error" role="alert">
          Choose the original owner account.{' '}
          <a href="/signout-with-chatgpt?return_to=%2F" target="_top">
            Switch account
          </a>
        </p>
      )}
    </EntryForm>
  )
}
