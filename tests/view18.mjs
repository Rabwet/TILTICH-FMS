import {createRequire} from 'node:module'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {today,day} from '../domain.mjs'
const base='http://127.0.0.1:8793'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright')
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--disable-background-networking']})
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},colorScheme:'dark',extraHTTPHeaders:{'oai-authenticated-user-id':'qa-owner','oai-authenticated-user-email':'owner@example.test'}})
 const api=ctx.request
 const add=async data=>{
   const id=randomUUID()
   const res=await api.post(base+'/api/v1/sync',{data:{actor:'Owner',role:'Owner',op:'add',id,data}})
   assert.equal(res.status(),200,await res.text());return id
 }
 const state=async()=> (await api.get(base+'/api/v1/state')).json()
 const prior=day(today(),-8)
 const milk=await add({kind:'milk',date:prior,yields:[{cow:'C1',litres:8}],sold:7,calf:1,discard:0,home:0,price:20,session:'AM'})
 const treatment=await add({kind:'event',cow:'C1',date:prior,event:'Antibiotic treatment',until:day(prior,3),product:'Test product',notes:'initial'})
 await add({kind:'block',date:prior,name:'Slope',acres:1,interval:10})
 const p=await ctx.newPage()
 const errors=[],modules=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.on('request',r=>{if(r.url().includes('/chunks/'))modules.push(r.url())})
 p.setDefaultTimeout(9300)
 const btn=name=>p.getByRole('button',{name,exact:true})
 const page=async name=>{await p.goto(base+'/#'+name);await p.locator('.page-title').first().waitFor()}
 const fits=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
 try{
 await page('Overview')
 await p.evaluate(async()=>{await navigator.serviceWorker.ready})
 const alert=p.locator('.status-bar').filter({hasText:'High priority'})
 await alert.waitFor()
 assert(!modules.some(x=>x.includes('/owner-')))
 for(const selector of ['html','body','main'])assert.equal(await p.locator(selector).first().evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(17, 24, 20)')
 await alert.click()
 const review=p.locator('.withdrawal-review')
 await review.waitFor()
 await fits()
 for(const word of ['Alpha','8 L','7 L','Test product'])assert((await review.innerText()).includes(word),word)
 await btn('Treatment').click()
 await btn('Correct treatment').click()
 const until=p.locator('dialog [name=until]')
 await until.waitFor()
 assert.equal(await until.getAttribute('max'),day(prior,90))
 await until.fill(day(prior,91))
 assert(!await until.evaluate(e=>e.checkValidity()))
 await until.fill(day(prior,3))
 await p.locator('dialog [name=date]').fill(day(prior,1))
 await btn('Save correction').click()
 assert.equal(((await state()).treatmentAudit||[]).length,0)
 await p.locator('dialog [name=reason]').fill('Correcting test date')
 await btn('Save correction').click()
 await review.waitFor({state:'detached'})
 assert.equal((await state()).treatmentAudit.filter(a=>a.record_id===treatment&&a.reason==='Correcting test date').length,1)
 assert.equal((await state()).rows.find(r=>r.id===milk).withdrawal_conflict,false)
 console.log('PASS v30 dark theme and deferred owner bundle, mobile high priority sold milk, date and reason guards, correction removes conflict and saves audit')
 await page('Settings')
 const panel=p.locator('.tea-settings')
 await panel.waitFor();await fits()
 await panel.locator('[name=rate_per_kg]').fill('12.25')
 await btn('Save rate').click()
 await panel.getByText('KSh 12.25/kg',{exact:true}).waitFor()
 assert(await btn('Save rate').isDisabled())
 await page('Tea/Deliveries')
 await p.locator('.page-title').getByRole('button',{name:'Tea weigh-in',exact:true}).click()
 const badge=p.locator('.tea-rate')
 await badge.waitFor()
 assert((await badge.innerText()).includes('12.25'))
 await p.locator('dialog [name=date]').fill(prior)
 assert((await badge.innerText()).includes('10/kg'))
 await btn('Cancel').click()
 console.log('PASS owner Settings, dated rate change, duplicate prevention and delivery date preview')
 for(const route of ['Finance','Reports','Settings','Review']){
  await page(route)
  await p.waitForTimeout(500)
  await p.locator('.page-title').first().waitFor()
  await fits()
  console.log('PASS '+route+' '+(await p.locator('.page-title').first().innerText()).slice(0,38))
 }
 assert.deepEqual(errors,[])
 }catch(e){console.log('View failed',e.message.slice(0,110),errors.slice(0,2), (await p.locator('body').innerText()).slice(-155));throw e}
}finally{await browser.close()}
