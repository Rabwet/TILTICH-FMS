import React, { useState, useEffect } from 'react'
import { ArrowRight } from 'lucide-react'
import { providers, startGoogle } from './registration'
import { accountErrors, EntryForm, Field } from './fields'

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

export function CloudSignIn({account,store}){
  const [method,choose]=useState('google')
  const [available,set]=useState({checking:true})
  const [error,fail]=useState(account.error || '')
  const [busy,wait]=useState(false)
  const worker=method==='worker'
  useEffect(()=>{
    const c=new AbortController()
    providers(c.signal).then(({google})=>{
      if(c.signal.aborted)return
      set({google})
      if(!google)choose('worker')
    }).catch(()=>{if(!c.signal.aborted){set({google:false});choose('worker')}})
    return ()=>c.abort()
  },[])
  async function save(data,report){
    const fields=Object.fromEntries(data)
    fail('');wait(true)
    try{
      if(worker)await store.login({role:'Worker',slot:Number(fields.slot),pin:fields.pin})
      else if(available.google)await startGoogle()
      else fail('Reconnect to check Google sign-in.')
    }catch(e){
      if(e.status===429){
        const minutes=Math.max(1,Math.ceil((e.retryAfter||900000)/60000))
        fail('Too many attempts. Try again in '+minutes+(minutes===1?' minute.':' minutes.'))
      }else if(worker && e.status===401)report({pin:e.message})
      else fail(e.status?e.message:'Reconnect to the internet and try again.')
    }finally{wait(false)}
  }
  return <EntryForm className="cloud-login" validate={accountErrors} onSave={save}>
    <h1>Sign in to Tiltich</h1>
    <p>{worker?'Sign in online once to prepare this device for offline use.':'Owners can continue with Google. New Google accounts need primary owner approval. Workers use their assigned PIN.'}</p>
    <Field label="Sign-in method">
      <select name="method" value={method} disabled={busy} onChange={e=>{choose(e.target.value);fail('')}}>
        {(available.google||available.checking)&&<option value="google">Google</option>}
        <option value="worker">Worker PIN</option>
      </select>
    </Field>
    {worker&&<>
      <Field label="Worker number"><select name="slot" required defaultValue="">
        <option disabled value="">Select your number</option>
        {slots.map(n=><option key={n} value={n}>Worker {n}</option>)}
      </select></Field><PIN/>
    </>}
    {account.notice&&<p className="confirm-note" role="status">{account.notice}</p>}
    {error&&<p className="error" role="alert">{error}</p>}
    <button type="submit" className="primary" disabled={busy||!worker&&available.checking}>
      {busy?'Connecting…':worker?'Open field log':available.checking?'Checking Google sign-in…':'Continue with Google'} <ArrowRight size={17}/>
    </button>
    {!available.checking&&!available.google&&<p className="access-help">Google sign-in is unavailable. Reconnect and reopen the app to try again.</p>}
    {!worker&&<p className="access-help">New Google accounts stay pending until the primary owner approves access.</p>}
  </EntryForm>
}
