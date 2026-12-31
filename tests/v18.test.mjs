import {startV18} from './db18.mjs'
import {handle} from '../tiltich-online/src/cloud.mjs'
import {day,today,workerView} from '../domain.mjs'
import {randomUUID} from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
test('v30 PostgreSQL transaction, rates, retroactive withdrawals, immutable audit, authorization and lockouts',async()=>{
 const db=await startV18()
 const now=today(),prior=day(now,-10)
 const env={PIN_PEPPER:'synthetic-only',OWNER_EMAIL:'example@unit.invalid'}
 const gateway=async(op,p={})=>{try{return (await db.query('select public.tiltich_api($1,$2) a',[op,p])).rows[0].a}catch(e){console.error('synthetic gateway',op,e.message,e.where);throw e}}
 const owner={'oai-authenticated-user-email':env.OWNER_EMAIL,'oai-authenticated-user-id':'sample'}
 async function api(path,headers,body,status=200){
   const res=await handle(new Request('https://local.invalid/api/v1/'+path,{headers:{'content-type':'application/json',...headers},...(body?{method:'POST',body:JSON.stringify(body)}:{})}),env,gateway)
   const out=await res.json()
   assert.equal(res.status,status,path+' '+status+' '+String(out.error||''))
   if(status===429)assert(Number(res.headers.get('Retry-After'))>0)
   return out
 }
 const sql=async(query,params=[])=>(await db.query(query,params)).rows
 const payload=(op,fields)=>({role:'Owner',actor:'Owner',id:randomUUID(),op,...fields})
 const sync=(m,s)=>api('sync',owner,m,s)
 const add=async(data,s)=>{const m=payload('add',{data});await sync(m,s);return m.id}
 try{
 await db.exec('set role service_role')
 await sql("insert into public.farm_log values (1,'initial','Owner','cow',$1,0,null)",[{id:'cow',name:'Test cow',kind:'cow',tag:'S-01',margin:30,price:50,wage:7,extra:{rates:123}}])
 await add({kind:'event',cow:'cow',date:prior,event:'Antibiotic treatment',until:day(prior,91)},422)
 const milk={kind:'milk',date:prior,yields:[{cow:'cow',litres:8}],sold:7,calf:1,discard:0,home:0,price:20,session:'AM'}
 const m1=await add(milk);await add(milk,422)
 const m2=await add({...milk,date:day(prior,2),sold:0,discard:7})
 await add({...milk,date:day(prior,4),discard:2},422)
 const t=await add({kind:'event',cow:'cow',date:prior,event:'Antibiotic treatment',until:day(prior,2),product:'Synthetic',notes:'original'})
 const flags=()=>sql("select * from farm_secure.withdrawal_conflicts order by milk_date")
 const rows=await flags()
 assert.equal(rows.length,2);assert.equal(rows[0].milk_id,m1);assert.equal(rows[1].milk_id,m2);assert.equal(Number(rows[0].sold_litres),7)
 assert((await api('state',owner)).rows.find(r=>r.id===m1).treatment_ids.includes(t))
 await sync(payload('void',{target:t}),422)
 const fix=payload('correct_treatment',{target:t,date:day(prior,1),until:day(prior,2),version:0,notes:'revised',product:'B',reason:'Wrong start'})
 await sync({...fix,reason:'   '},422);await sync({...fix,until:day(prior,92)},422)
 await sync(fix);await sync(fix)
 await sync({...fix,id:randomUUID()},422)
 assert.equal((await flags()).length,1)
 const audit=await gateway('audit')
 assert.equal(audit.length,1);assert.equal(audit[0].previous_values.product,'Synthetic');assert.equal(audit[0].new_values.notes,'revised')
 assert.equal(audit[0].edited_by,'Primary owner');assert.equal(audit[0].reason,'Wrong start')
 await assert.rejects(sql("update farm_secure.treatment_audit set reason='bad'"))
 assert.equal((await api('state',owner)).treatmentAudit.length,1)
 await sync(payload('correct_treatment',{...fix,id:randomUUID(),version:1,date:prior,until:day(prior,90)}))
 assert.equal((await flags()).length,2)
 console.log('PASS inclusive dates, 90/91 boundary, sold and unsold flags, recompute on correction, stale, replay, no void and immutable audit')
 const block=await add({kind:'block',date:prior,name:'Slope',acres:1,interval:10})
 const weigh={kind:'plucking',block,date:now,kg:12,receipt:'test',centre:'Green Leaf',pluckers:[{name:'Demo',kg:12}]}
 const old=await add(weigh)
 const rate=payload('update_rates',{centre:'Green leaf',rate_per_kg:11.5,effective_from:prior})
 await sync(rate);await sync({...rate,id:randomUUID()},422)
 const newer=await add({...weigh,receipt:'next'})
 const state=await api('state',owner)
 assert.equal(state.rows.find(r=>r.id===old).total_wages,96)
 assert.equal(state.rows.find(r=>r.id===newer).total_wages,138)
 const imported=randomUUID()
 const legacy={...weigh,id:imported,receipt:'import',total_wages:999}
 assert((await gateway('append',{id:imported,rev:state.rev,actor:'Owner',row:legacy})).ok)
 const captured=(await api('state',owner)).rows.find(r=>r.id===imported)
 assert.equal(captured.rate_per_kg,11.5);assert.equal(captured.centre,'Green leaf');assert.equal(captured.total_wages,138)
 const stock=await add({kind:'stock',name:'Example stock',date:prior,cost:3,unit:'kg',opening:1,threshold:1})
 await add({kind:'movement',direction:'Use',stock,qty:2,date:now,enterprise:'Dairy'},422)
 console.log('PASS rate history, duplicate protection, stock and milk server validation')
 const creds={slot:1,name:'Synthetic worker',pin:'7621'}
 await api('worker',owner,creds)
 assert((await sql('select left(verifier,2) v from public.worker_passes'))[0].v==='$2')
 // A pre-upgrade verifier must still work and rotate on successful authentication.
 const legacyCode=(await import('node:crypto')).createHmac('sha256',env.PIN_PEPPER).update('tiltich:1:'+creds.pin).digest('hex')
 await sql("update public.worker_passes set verifier=$1 where slot=1",[legacyCode])
 const ip={'cf-connecting-ip':'192.0.2.1'},peer={'cf-connecting-ip':'192.0.2.2'}
 const login=()=>api('pin',ip,creds)
 const access={'X-Tiltich-Access':(await login()).code}
 assert((await sql("select left(verifier,2) v from public.worker_passes"))[0].v==='$2')
 const w=await api('state',access)
 assert.equal(w.role,'Worker')
 assert(!/price|expense|wage|rate_per_kg|margin|unitCost|teaRate|treatmentAudit|previous_values|extra/i.test(JSON.stringify(w)))
 for(const op of ['void','approve','reject','restock','correct_treatment','update_rates','price','amend','allocate','settle','unexpected']){
   await api('sync',access,{...payload(op,{target:t}),role:'Worker',actor:w.actor},403)
 }
 for(const data of [{kind:'movement',direction:'Restock'},{kind:'teaRate'},{kind:'income'}])await api('sync',access,{...payload('add',{data}),role:'Worker',actor:w.actor},403)
 console.log('PASS worker restrictive API response and denied owner mutations, including restock')
 for(let i=0;i<5;i++)await api('pin',ip,{...creds,pin:'0000'},i===4?429:401)
 await api('pin',peer,creds,429)
 assert.equal((await sql('select count(*)::int n from farm_secure.pin_attempts where blocked_until>now()'))[0].n,2)
 await db.exec("update public.worker_passes set blocked_until=now()-interval '1 second'; update farm_secure.pin_attempts set blocked_until=now()-interval '1 second'")
 await login()
 await db.exec('reset role;set role authenticated')
 await assert.rejects(sql('select * from farm_secure.tea_rates'))
 await assert.rejects(sql("select public.tiltich_api('audit','{}')"))
 console.log('PASS salted PIN verifier, 5th attempt 429 + Retry-After, second-IP block, expiry, restricted SQL')
 }finally{await db.close()}
})
