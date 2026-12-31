import React, { useState } from 'react'
import { api } from './store'
import { Panel, More, Modal, Records } from './common'
import { PIN, slots } from './signin'
import { accountErrors, EntryForm, Field } from './fields'

export function AccessPanel({ ctx }) {
  const [prompt, show] = useState(null),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const [mail,setMail]=useState('')
  async function testMail(){
    if(!confirm('Send a test email to the primary owner?')) return
    wait(true)
    try { const result=await api('approval-mail-test',{}); setMail(result.message||'Test email accepted.') }
    catch(e) {setMail(e.status?e.message:'Reconnect to test email.')}
    finally{wait(false)}
  }
  const workers = ctx.workers || []
  const free = slots.filter((i) => !workers.some((w) => w.slot === i))
  function open(value) {
    fail('')
    show(value)
  }
  async function change(body, route = 'worker') {
    try {
      wait(true)
      fail('')
      await api(route, body)
      await ctx.store.sync()
      show(null)
    } catch (e) {
      fail(e.status ? e.message : 'Reconnect to manage access.')
    } finally {
      wait(false)
    }
  }
  function save(data) {
    const { name, pin, slot } = Object.fromEntries(data)
    change({ name, slot: prompt.slot || Number(slot), pin, reset: prompt.id })
  }
  return (
    <>
      {ctx.owner && (
        <Panel
          title="Worker access"
          action={
            <button type="button" className="primary" disabled={busy || !free.length} onClick={() => open({})}>
              Add worker
            </button>
          }
        >
          <p>
            <strong>{workers.length} of 5 passes assigned.</strong> Give each worker their number and a
            private four-digit PIN. Workers can log activities and submit expenses. Financial records and
            contacts stay private.
          </p>
          <details className="phone-link">
            <summary>Scan to open Tiltich on another phone</summary>
            <img width="220" height="220" alt="QR code for the Tiltich sign-in page" src="/phone.png" />
            <p>{location.origin}</p>
            <small>Choose Worker PIN, select a number, then enter the PIN.</small>
          </details>
          {slots.map((i) => {
            const w = workers.find((x) => x.slot === i)
            return (
              <div className="due pass" key={i}>
                <b className="pass-slot">{i}</b>
                <span className="stretch">
                  <b>{w?.name || 'Available'}</b>
                  <small>{w?.locked ? 'Temporarily locked' : 'Worker ' + i}</small>
                </span>
                <button type="button" className="secondary" disabled={busy} onClick={() => open(w || { slot: i })}>
                  {w ? 'Reset PIN' : 'Assign'}
                </button>
                {w && (
                  <button type="button"
                    className="secondary danger"
                    disabled={busy}
                    onClick={() => {
                      if (
                        confirm(
                          'Revoke access for ' +
                            w.name +
                            '? Sync their phone first. Pending entries will no longer upload.',
                        )
                      )
                        change({ revoke: w.id })
                    }}
                  >
                    Revoke
                  </button>
                )}
              </div>
            )
          })}
          {!prompt && error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </Panel>
      )}
      {ctx.owner && ctx.primary && (
        <Panel title="Farm accounts">
          <button type="button" disabled={busy||ctx.offline} className="secondary" onClick={testMail}>Test approval email</button>
          {mail&&<p role="status">{mail}</p>}
          <p>
            Approve only people you trust with full owner access, including finances, contacts and worker
            passes. Use worker passes for field staff.
          </p>
          {!ctx.members?.length && <p>No verified accounts have requested access.</p>}
          {ctx.members?.map((m) => (
            <div key={m.uid} className="due pass">
              <span className="stretch">
                <b>{m.contact}</b>
                <small>{m.approved ? 'Owner access' : 'Awaiting approval'}</small>
              </span>
              {!m.approved && (
                <button type="button"
                  disabled={busy}
                  className="secondary"
                  onClick={() => {
                    if (
                      confirm(
                        'Give ' +
                          m.contact +
                          ' full owner access to farm records, contacts, finances and worker passes?',
                      )
                    )
                      change({ ...m, approve: true }, 'member')
                  }}
                >
                  Approve
                </button>
              )}
              <button type="button"
                disabled={busy}
                className="secondary danger"
                onClick={() => {
                  if (confirm('Remove farm access for ' + m.contact + '?'))
                    change({ ...m, approve: false }, 'member')
                }}
              >
                {m.approved ? 'Revoke' : 'Dismiss'}
              </button>
            </div>
          ))}
        </Panel>
      )}
      {prompt && (
        <Modal
          title={prompt.id ? 'Reset PIN · Worker ' + prompt.slot : 'Add worker'}
          close={() => open(null)}
        >
          <EntryForm className="single-column" validate={accountErrors} onSave={save}>
            {prompt.id ? (
              <p>
                Resetting the PIN signs {prompt.name} out on all phones. They can reconnect with the new
                PIN to sync pending records.
              </p>
            ) : (
              <>
                <Field label="Worker number">
                  <select required name="slot" defaultValue={prompt.slot || free[0]}>
                    {free.map((i) => (
                      <option key={i} value={i}>
                        Worker {i}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Worker name">
                  <input required maxLength="60" name="name" autoComplete="off" />
                </Field>
              </>
            )}
            <PIN />
            <PIN label="Confirm PIN" name="confirmPin" />
            <p>Give this PIN privately to the worker. You can reset it later.</p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <footer>
              <button type="submit" disabled={busy} className="primary">
                {prompt.id ? 'Save new PIN' : 'Assign pass'}
              </button>
            </footer>
          </EntryForm>
        </Modal>
      )}
      {ctx.owner && (
        <Panel title="Recent worker uploads">
          <Records
            ctx={ctx}
            items={[...ctx.rows, ...ctx.pending]
              .filter((r) => r.submittedBy && r.submittedBy !== 'Owner')
              .sort((a, b) => b.uploadedAt - a.uploadedAt)
              .slice(0, 10)}
          />
        </Panel>
      )}
      <Panel
        title="Phone & offline access"
        action={<More onClick={() => ctx.open('sync')} text="Sync details" />}
      >
        <h3>{ctx.ready ? 'Ready for offline use' : 'Preparing offline access'}</h3>
        <p>
          On Android, choose Install app or Add to Home screen in Chrome. On iPhone, open the Share menu
          in Safari and choose Add to Home Screen. Open the installed app online once and sign in.
        </p>
        <p>
          Entries stay on this device until Tiltich confirms them. Reopen Tiltich when connected if the
          browser pauses background sync. Check the cloud icon before clearing browser data or switching
          phones.
        </p>
      </Panel>
    </>
  )
}
