import {createRequire} from 'node:module'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {readFileSync} from 'node:fs'
import {PNG} from 'pngjs'
import assert from 'node:assert/strict'
import {today,day,workerView} from '../domain.mjs'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright')
const assets=JSON.parse(readFileSync(process.env.BASELINE||'tiltich-online/src/assets.json'))
assert.equal(Object.keys(assets['/api/v1/herd-photos']).length,0)
const now=today()
const plot=(id,name,location,acres,crop,plant,harvest)=>({id,name,location,acres,kind:'plot',enterprise:'Crops',date:day(now,-180),...(crop?{variety:crop,planted:day(now,plant),harvest:day(now,harvest)}:{})})
const farms=[plot('ridge','Ridge Farm','Olenguruone',3.5,'Potatoes',-9,91),plot('river','Riverside','Kuresoi',2,'Maize',-94,16),plot('grove','South Grove','Highland',1.75,'Beans',-102,-20),plot('hill','Hill Farm','South slope',4)]
const rows=[...farms,{kind:'seasonEnd',plot:'grove',season:'grove',outcome:'Harvested',date:day(now,-20),enterprise:'Crops',id:'end'},
 {kind:'cow',name:'Clover',id:'example',breed:'Friesian',status:'Milking',tag:'TEST-08',enterprise:'Dairy',date:now,notes:'Synthetic record for image testing.'},
 {kind:'cow',name:'Grace',id:'unpictured',breed:'Jersey',status:'Dry',enterprise:'Dairy',date:now},
 {kind:'block',name:'Test block',id:'t1',enterprise:'Tea',date:now},
 {kind:'plucking',id:'t2',block:'t1',date:now,kg:3,total_wages:30,centre:'KTDA',pluckers:[{name:'Example',kg:3,rate_per_kg:10,wage:30}],enterprise:'Tea',receipt:'SYN-1'}]
const baseline=!!process.env.BASELINE
const ids=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002']
rows.length=0
rows.push(plot('ridge','Example leased','Ridge',2.5,'Potatoes',-18,107),
  {kind:'task',date:day(now,-4),id:'late',name:'Check maturity - Example',enterprise:'Crops'},
  {kind:'task',date:now,id:'due',name:'Check stock',enterprise:'Inventory'},
  {kind:'block',name:'home',id:'t1',enterprise:'Tea',date:now,interval:10,acres:1},
  {kind:'hive',site:'home',name:'H-1',type:'Langstroth',id:'h1',strength:'Strong',enterprise:'Apiary',date:now},
  {kind:'stock',id:'x1',name:'Example bags',unit:'bags',threshold:3,opening:10,enterprise:'Tea',date:now},
  {kind:'plucking',id:'t2',block:'t1',date:now,kg:3,total_wages:24,centre:'Green Leaf',pluckers:[{name:'Demo',kg:3,rate_per_kg:8,wage:24}],enterprise:'Tea',receipt:'SYN-1'})
ids.forEach((id,i)=>{
 rows.push({kind:'cow',name:['Heather','Clover'][i],id,breed:i?'Jersey':'Fresian',status:'Dry',...(!i?{tag:'COW-003'}:{}),enterprise:'Dairy',date:now})
 rows.push({kind:'event',event:'Insemination',date:day(now,-59),due:day(now,221),id:'service'+i,cow:id,enterprise:'Dairy'})
})
rows.push({kind:'cow',id:'third',name:'Aster',breed:'Friesian',status:'Dry',enterprise:'Dairy',date:now})
rows.push({kind:'event',event:'Pregnancy check',date:now,id:'check',cow:'third',enterprise:'Dairy'})
const image = new PNG({width:640,height:320})
for(let y=0;y<320;y++) for(let x=0;x<640;x++){
 const fg=(x-324)**2/(158**2)+(y-145)**2/(76**2)<1 || (x-483)**2/(62**2)+(y-90)**2/(58**2)<1 ||
   ((x>210&&x<235||x>394&&x<419)&&y>186&&y<269)
 const stripe=fg&&x>=274&&x<312
 const color=stripe?0xffffffff:fg?0x141918ff:x<9||x>630?0xf46922ff:0xb9d8aeff
 image.data.writeUInt32BE(color,4*(y*640+x))
}
const photo='data:image/png;base64,'+PNG.sync.write(image).toString('base64')
let role='Owner',list=rows,weather=0
const server=createServer((req,res)=>{
 const {pathname:k}=new URL(req.url,'http://localhost')
 const send=x=>{res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(x))}
 if(k==='/api/v1/session')return send({role,cloud:true,app:'Tiltich'})
 if(k==='/api/v1/state')return send({role,cloud:true,primary:role==='Owner',name:'Example',actor:role,expires:Date.now()+3600000,rows:role==='Owner'?list:workerView(list),rev:1})
 if(k==='/api/v1/herd-photos')return send({example:{front:photo,side:photo}})
 if(k==='/api/v1/weather'){weather++; return setTimeout(()=>send([]),75)}
 if(!assets[k]||k.startsWith('/api/')){res.writeHead(404);return res.end()}
 res.writeHead(200,{'Content-type':assets[k][0],'Cache-Control':'no-store'})
 res.end(Buffer.from(assets[k][1],'base64'))
})
server.listen(0,'127.0.0.1');await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--disable-background-networking']})
const errors=[]
let p,ctx
async function open(scheme='light'){
 ctx=await browser.newContext({colorScheme:scheme,viewport:{width:1350,height:900}})
 await ctx.route('**/*',route=>{if(new URL(route.request().url()).origin===origin)return route.continue();errors.push('unexpected request');return route.abort()})
 p=await ctx.newPage()
 p.setDefaultTimeout(7600)
 p.on('pageerror',err=>errors.push(err.message))
}
const btn=(name,scope=p)=>scope.getByRole('button',{name,exact:true})
const page=async(route,selector)=>{await p.goto(origin+'/#'+route);await p.locator(selector).first().waitFor();await p.evaluate(()=>document.fonts.ready)}
const size=async(width)=>{await p.setViewportSize({width,height:width<600?844:900});await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))}
const shot=async name=>await p.screenshot({path:'output/playwright/'+name+'.png',animations:'disabled',fullPage:false})
const mode=async()=>p.evaluate(()=>document.documentElement.dataset.theme)
const overflow=async()=>{let sizes=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('.farm-overview,.farm-entry,.animal-profile,dialog[open],.theme-picker,.farm-ledger,.panel.appearance')].filter(x=>x.scrollWidth>x.clientWidth+2).map(x=>[x.className,x.scrollWidth,x.clientWidth]));assert.deepEqual(sizes,[])}
const farm=id=>p.locator('.farm-entry').filter({has:p.getByRole('heading',{name:id,exact:true})})

const f=name=>p.locator('dialog [name='+name+']')
async function openTea(){
 await page('Tea/Deliveries','.page-title')
 await btn('Tea weigh-in',p.locator('.page-title')).click()
 await f('kg').waitFor()
}
const explicit=async()=>assert.equal(await p.locator('button:not([type])').count(),0)
async function tasks(){
 const late=p.locator('.due').filter({hasText:'Check maturity - Example'}).first()
 const a=p.locator('.due').filter({hasText:'Heather'}).first()
 const b=p.locator('.due').filter({hasText:'Clover'}).first()
 if(baseline){assert((await a.textContent()).includes(ids[0]));return}
 assert.match(await a.textContent(),/Dairy · COW-003/)
 assert.match(await b.textContent(),/Dairy · Untagged/)
 assert.match(await late.textContent(),/Overdue/)
 assert(!/Overdue/.test(await p.locator('.due').filter({hasText:'Check stock'}).first().textContent()))
 for(const id of ids)assert(!(await p.locator('body').innerText()).includes(id))
 await explicit()
}
try{
 await open()
 await page('Tasks/Upcoming','.due')
 await tasks()
 if(!baseline) {await size(360);await shot('schedule');await size(1350)}
 if(!baseline) {
  await p.locator('.due').filter({hasText:'Heather'}).first().click()
  assert((await p.locator('dialog').innerText()).includes('COW-003'))
  await p.keyboard.press('Escape')
  console.log('PASS tags, fallback, overdue and due-today labels, reminder details')
 }
 await page('Crops','.crop-pill')
 assert.equal(await p.locator('.crop-pill').innerText(),'107 days to harvest')
 const stage=p.locator('.step-tab').filter({hasText:'Harvest'})
 assert.equal(await stage.locator('small').innerText(),baseline?'In 87 days':'In 107 days')
 if(!baseline){
  await stage.click()
  await size(390);await shot('calendar');await size(1350)
  await explicit()
  for(const pad of await p.locator('.farm-ledger select').evaluateAll(list=>list.map(n=>parseFloat(getComputedStyle(n).paddingRight))))assert(pad>=32)
  console.log('PASS 107-day recorded target and 87-day maturity window, button types and select spacing')
  await page('Dairy/Herd','.cow-row')
  assert(await p.getByPlaceholder('Search herd').isVisible())
  assert((await p.locator('.cow-row').filter({hasText:'Heather'}).first().innerText()).includes('Friesian'))
  await btn('Add animal').click()
  assert.equal(await f('breed').evaluate(n=>n.tagName),'SELECT')
  assert.equal(await f('breed').inputValue(),'')
  await f('breed').selectOption('Friesian')
  await p.keyboard.press('Escape')
  await page('Apiary/Hives','[placeholder="Search hives"]')
  assert((await p.locator('body').innerText()).includes('Langstroth · Home'))
  await page('Inventory/Stock','[placeholder="Search stock"]')
  await page('Tea/Blocks','[placeholder="Search blocks"]')
  assert(await p.getByText('Home',{exact:true}).count()>0)
  await page('Records','[aria-label="Filter by type"]')
  const event=p.locator('.record').filter({hasText:'Pregnancy check · Aster'})
  assert.equal(await event.locator('strong').first().innerText(),'—')
  assert(await p.locator('select[aria-label="Filter by type"]').evaluate(e=>parseFloat(getComputedStyle(e).paddingRight)>=32))
  assert((await p.locator('body').innerText()).includes('Tea delivery · Green leaf'))
  await explicit()
  console.log('PASS breed dropdown and legacy spelling, contextual searches, location casing, Records fallback, legacy Green Leaf and filter padding')
 }
 await openTea()
 await f('kg').fill('45.25')
 await f('receipt').fill('SYN-2')
 await btn('Add plucker').click()
 await f('pluckerName').fill('Example')
 await f('pluckerKg').fill('40.12')
 if(baseline) {
  assert.equal(await f('kg').inputValue(),'40.12')
  console.log('CONFIRMED v16 leak with synthetic UUID, 107 vs 87 and manual total overwrite')
 }else{
  assert.equal(await f('kg').inputValue(),'45.25')
  assert.match(await p.locator('.tea-difference').innerText(),/40.12 kg vs. 45.25 kg/)
  assert.equal(await p.locator('.tea-row-pay').last().textContent(),'KSh 401.2')
  assert.equal(await f('block').locator('option:checked').innerText(),'Home')
  for(const n of ['kg','pluckerKg']){
   assert.equal(await f(n).getAttribute('step'),'0.01')
   assert.equal(await f(n).getAttribute('max'),'10000')
   for(const [s,valid] of [['10000',true],['10000.01',false],['0.009',false],['45.25',true]]) {
    await f(n).fill(s)
    assert.equal(await f(n).evaluate(x=>x.validity.valid),valid)
   }
  }
  await f('pluckerKg').fill('10.05')
  assert.equal(await f('kg').inputValue(),'45.25')
  await f('centre').selectOption('Green leaf')
  assert.equal(await f('centre').locator('option:checked').innerText(),'Green leaf')
  assert.equal(await p.locator('.tea-rate').innerText(),'Rate: KSh 8/kg (Green leaf)')
  assert.equal(await p.locator('output.tea-row-pay').innerText(),'KSh 80.4')
  await btn('Use 10.05 kg').click()
  await f('pluckerKg').fill('12.05')
  assert.equal(await f('kg').inputValue(),'12.05')
  await btn('Add plucker').click()
  await f('pluckerKg').last().fill('4')
  await f('pluckerName').last().fill('   ')
  assert.equal(await f('kg').inputValue(),'12.05')
  assert(await p.locator('.tea-name-error').isVisible())
  assert.equal(await p.locator('.tea-totals b').innerText(),'KSh 96.4')
  assert(!(await p.locator('dialog form').evaluate(n=>n.checkValidity())))
  await f('pluckerName').last().fill('Demo')
  assert.equal(await f('kg').inputValue(),'16.05')
  assert(await p.locator('dialog form').evaluate(n=>n.checkValidity()))
  await explicit()
  console.log('PASS manual-first override through equal weight, limits and cents, opt-in auto sum, unnamed weight warning and pay exclusion, rates and previews')
  for(let i=0;i<16;i++)await btn('Add plucker').click()
  for (const [width,height] of [[1350,850],[790,580],[541,625],[390,720],[320,568],[667,375]]){
   await p.setViewportSize({width,height})
   for(const pos of [0,.5,1]){
    const [ok,rect,dy]=await p.locator('dialog[open]').evaluate(async (d,y)=>{
     d.scrollTop=d.scrollHeight*y
     await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
     const buttons=[...d.querySelectorAll('footer button')]
     const rect=d.getBoundingClientRect()
     return [buttons.length===2&&buttons.every(b=>{const r=b.getBoundingClientRect();return r.top>=rect.top&&r.bottom<=rect.bottom+1&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})&&rect.height<=innerHeight*.90+1&&d.scrollWidth<=d.clientWidth+1,[rect.height,d.scrollWidth,d.clientWidth],d.scrollHeight-d.clientHeight]
    },pos)
    assert(ok&&dy>0,JSON.stringify([width,pos,rect,dy]))
    if(width===390&&pos===0)await shot('tea-long')
   }
  }
  console.log('PASS 18 pluckers, 6 sizes and 3 scroll positions, modal <=90vh, footer clickable, no horizontal scroll')
  await btn('Cancel',p.locator('dialog')).click()
  await ctx.close()
  role='Worker';await open('dark')
  await page('Field','.due')
  await tasks()
  await page('Tasks/Upcoming','.due')
  await tasks()
  await openTea()
  await size(390)
  await btn('Add plucker').click()
  await f('pluckerName').fill('New picker')
  await f('pluckerKg').fill('10.11')
  assert.equal(await p.locator('output.tea-row-pay,.tea-rate').count(),0)
  await shot('tea-worker')
  assert.equal(await btn('Plucker Payout Summary').count(),0)
  assert.deepEqual(errors,[])
  console.log('PASS worker Field log and Tasks, dark mode, no payroll preview or historical payroll access, no browser errors or external requests')
 }
} catch(err) {console.log('FAIL',err.message.slice(0,240),err.stack?.split('\n').filter(l=>l.includes('file:')).slice(-2),errors.slice(0,2));await shot('debug').catch(()=>{});process.exitCode=1}
finally{await browser.close();server.close()}
