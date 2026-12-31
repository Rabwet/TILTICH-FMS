import React,{useState,useEffect} from 'react'
import {today,day} from '../domain.mjs'
import {api} from './store'
function tiltichNoticeSummary(ctx,date=today()){
 const critical=ctx.alerts.filter(x=>/DO NOT SELL MILK|withdrawal/i.test(x));
 const requests=ctx.primary?(ctx.members||[]).filter(m=>!m.approved):[];
 const due=ctx.reminders.filter(x=>x.date&&x.date<=date&&!/^Hold milk/.test(x.name));
 const upcoming=ctx.reminders.filter(x=>x.date>date&&x.date<=day(date,14)&&!/^Hold milk/.test(x.name));
 const routine=ctx.alerts.filter(x=>!critical.includes(x));
 const reviews=ctx.owner?ctx.pending.length:0;
 const syncIssues=(ctx.queue||[]).filter(x=>x.problem).length;
 const important=critical.length+requests.length+due.length;
 const total=important+upcoming.length+routine.length+reviews+syncIssues;
 const raw=JSON.stringify([critical,requests.map(m=>m.uid),due.map(x=>[x.date,x.name,x.target]),upcoming.map(x=>[x.date,x.name,x.target]),routine,reviews,syncIssues]);
 let fingerprint=2166136261;for(let at=0;at<raw.length;at++)fingerprint=Math.imul(fingerprint^raw.charCodeAt(at),16777619)
 return {important,total,requests:requests.length,due:due.length,upcoming:upcoming.length,reviews,syncIssues,routine:routine.length,critical:critical.length,fingerprint:(fingerprint>>>0).toString(36)}
}
function tiltichPushSupported(){return !!(window.isSecureContext&&'Notification'in window&&'serviceWorker'in navigator&&'PushManager'in window)}
function tiltichB64(str){let x=str.replace(/-/g,'+').replace(/_/g,'/');return Uint8Array.from(atob(x.padEnd(Math.ceil(x.length/4)*4,'=')),c=>c.charCodeAt(0))}
async function tiltichPushReady(){return Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('Service worker is not ready. Reopen the app online.')),10000))])}
async function tiltichEnablePush(){
 if(!tiltichPushSupported())throw Error('This browser does not support phone alerts. Try installing Tiltich in Chrome on Android.')
 const permission=await Notification.requestPermission()
 if(permission!=='granted')throw Error('Notifications were not allowed. Check your browser or phone settings.')
 const cfg=await api('push-config')
 if(!cfg.enabled)throw Error('Phone alerts are not configured.')
 const reg=await tiltichPushReady()
 let sub=await reg.pushManager.getSubscription()
 const key=tiltichB64(cfg.publicKey)
 if(sub&&sub.options.applicationServerKey&&new Uint8Array(sub.options.applicationServerKey).some((v,i)=>v!==key[i])){await sub.unsubscribe();sub=null}
 if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key})
 await api('push-register',{endpoint:sub.endpoint})
 return 'enabled'
}
async function tiltichPushStatus(){if(!tiltichPushSupported()||Notification.permission!=='granted')return 'off';const reg=await tiltichPushReady(),sub=await reg.pushManager.getSubscription();if(!sub)return 'off';return (await api('push-status',{endpoint:sub.endpoint})).enabled?'enabled':'off'}
async function tiltichDisablePush(){if(!tiltichPushSupported())return 'off';const reg=await tiltichPushReady(),sub=await reg.pushManager.getSubscription();if(sub){try{await api('push-remove',{endpoint:sub.endpoint})}finally{await sub.unsubscribe()}}return 'off'}
async function tiltichTestPush(){const reg=await tiltichPushReady(),sub=await reg.pushManager.getSubscription();if(!sub)throw Error('Enable phone alerts first.');return api('push-test',{endpoint:sub.endpoint})}

export function useNotices(ctx){
 const summary=tiltichNoticeSummary(ctx)
 const [pop,show]=useState(false)
 const [sound,setSound]=useState(()=>{try{return localStorage.getItem('tiltich-sound-v1')==='on'}catch{return false}})
 const [status,setStatus]=useState('off')
 const [busy,setBusy]=useState(false)
 const [message,setMessage]=useState('')
 const connected=ctx.cloud&&ctx.ready&&!ctx.offline
 function play(){try{new Audio('/notification-chime.wav').play().catch(()=>{})}catch{}}
 function toggle(){
   try{localStorage.setItem('tiltich-sound-v1',sound?'off':'on')}catch{}
   setSound(!sound)
   if(!sound)play()
 }
 useEffect(()=>{
   if(!connected){setStatus('off');return}
   let current=true
   tiltichPushStatus().then(s=>{if(current)setStatus(s)}).catch(()=>{if(current)setStatus('off')})
   return ()=>{current=false}
 },[connected,ctx.actor,ctx.role])
 useEffect(()=>{
   const url=new URL(location.href)
   if(url.searchParams.get('notifications')==='1'){
     ctx.open('alerts')
     url.searchParams.delete('notifications')
     history.replaceState(null,'',url)
   }
 },[])
 useEffect(()=>{
   if(!summary.total){show(false);return}
   const key='tiltich-notice-'+ctx.role+'-'+(ctx.actor||'')+'-'+today()
   try{
     if(localStorage.getItem(key)===summary.fingerprint)return
     localStorage.setItem(key,summary.fingerprint)
   }catch{}
   show(true)
   if(summary.important&&sound)play()
 },[summary.fingerprint,summary.total,ctx.actor,ctx.role])
 async function push(action){
   if(!connected||busy)return
   setBusy(true)
   try {
     if(action==='test'){setMessage((await tiltichTestPush()).message||'Test accepted.');return}
     const next=action==='enable'?await tiltichEnablePush():await tiltichDisablePush()
     setStatus(next)
     setMessage(next==='enabled'?'Important phone alerts enabled on this device.':'Phone alerts disabled on this device.')
   }catch(e){setMessage(e.message)}
   finally{setBusy(false)}
 }
 return {summary,pop,show,sound,toggle,status,busy,message,push,connected}
}
export function NoticeBanner({ctx}){
 const n=ctx.notices
 if(!n.pop||!n.summary.total)return null
 return <div role="status" className="status-bar">
   <button type="button" onClick={()=>{n.show(false);ctx.open('alerts')}}>{n.summary.total} notifications · {n.summary.important} important</button>
   <button type="button" onClick={()=>n.show(false)} aria-label="Dismiss notifications">×</button>
 </div>
}
export function AlertOptions({ctx}){
 const {summary,sound,toggle,status,busy,message,push,connected}=ctx.notices
 return <>
   {summary.requests>0&&<button type="button" className="secondary" onClick={()=>ctx.go('Settings')}>Review {summary.requests} access requests</button>}
   {summary.syncIssues>0&&<button type="button" className="secondary" onClick={()=>ctx.open('sync')}>Review sync issues</button>}
   <p>{summary.important} important · {summary.due} due · {summary.upcoming} upcoming</p>
   <button type="button" className="secondary" onClick={toggle} aria-pressed={sound}>Sound {sound?'on':'off'}</button>
   {ctx.cloud&&<>
     <button type="button" className="secondary" disabled={busy||!connected} onClick={()=>push(status==='enabled'?'disable':'enable')}>{status==='enabled'?'Disable':'Enable'} phone alerts</button>
     {status==='enabled'&&<button type="button" className="secondary" disabled={busy||!connected} onClick={()=>push('test')}>Test alert</button>}
   </>}
   {message&&<p role="status">{message}</p>}
 </>
}