import React, {useState} from 'react'
import {day,today,validDate,maxWithdrawalDays,cowTag} from '../domain.mjs'
import {Modal, Panel, fmt, num, named} from './common'
export function TreatmentCorrection({ctx,record:r}) {
 const [date,setDate]=useState(r.date),[busy,setBusy]=useState(false),[error,setError]=useState('')
 if(!ctx.owner||!r.until)return null
 async function save(event){
   event.preventDefault()
   if(busy)return
   setBusy(true)
   const fields=Object.fromEntries(new FormData(event.currentTarget))
   try { await ctx.submit({op:'correct_treatment',target:r.id,version:r.version||0,...fields}) }
   catch(e){setError(e.message)}
   finally{setBusy(false)}
 }
 return <Modal title="Correct treatment" close={ctx.close}>
  <p>{named(ctx.rows,r.cow)} · {r.event}</p>
  <p>Original withdrawal ends {fmt(r.until)}. Every correction is recorded in the treatment history.</p>
  <form onSubmit={save}>
   <div className="formgrid">
    <label>Treatment date<input type="date" name="date" required max={today()} value={date} onChange={e=>setDate(e.target.value)}/></label>
    <label>Last withdrawal day<input type="date" name="until" required min={date} max={validDate(date)?day(date,maxWithdrawalDays):undefined} defaultValue={r.until}/></label>
    <label className="full">Treatment product<input name="product" defaultValue={r.product||''} maxLength={500}/></label>
    <label className="full">Notes<textarea name="notes" defaultValue={r.notes||''} maxLength={500}/></label>
    <label className="full">Reason for correction<textarea name="reason" required maxLength={500}/></label>
   </div>
   <p>Enter the full withdrawal period. If it exceeds {maxWithdrawalDays} days, do not shorten it to fit.</p>
   {error&&<p role="alert" className="error">{error}</p>}
   {ctx.offline&&<p className="warn">Reconnect before saving a correction.</p>}
   <footer><button type="button" className="secondary" onClick={ctx.close}>Cancel</button>
    <button type="submit" className="primary" disabled={busy||ctx.offline}>Save correction</button></footer>
  </form>
 </Modal>
}
export function MilkReview({ctx}){
 if(!ctx.owner||!ctx.conflicts?.length)return null
 return <Panel title="High priority · Milk sold during withdrawal" cls="withdrawal-review">
 <p>Review the milk allocation and sales for each affected session. Sales figures cover the entire session.</p>
 {ctx.conflicts.map(({t,m,cow,litres})=>
 <article key={t.id+'-'+m.id}>
 <b>{cow?.name || 'Animal'} · {cowTag(cow)}</b>
 <p>{fmt(m.date)} · {m.session} · {num(litres)} L from this cow · {num(m.sold)} L sold in session</p>
 <p>{t.event} {t.product ? '· '+t.product : ''} · {fmt(t.date)} – {fmt(t.until)}</p>
 <div className="actions">
 <button type="button" className="secondary" onClick={()=>ctx.open('detail',m)}>Milk session</button>
 <button type="button" className="secondary" onClick={()=>ctx.open('detail',t)}>Treatment</button>
 </div>
 </article>)}
 </Panel>
}
