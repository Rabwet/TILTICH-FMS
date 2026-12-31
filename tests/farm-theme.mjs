import {createRequire} from 'node:module'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {readFileSync} from 'node:fs'
import {PNG} from 'pngjs'
import assert from 'node:assert/strict'
import {today,day,workerView} from '../domain.mjs'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright')
const assets=JSON.parse(readFileSync('tiltich-online/src/assets.json'))
assert.equal(Object.keys(assets['/api/v1/herd-photos']).length,0)
const now=today()
const plot=(id,name,location,acres,crop,plant,harvest)=>({id,name,location,acres,kind:'plot',enterprise:'Crops',date:day(now,-180),...(crop?{variety:crop,planted:day(now,plant),harvest:day(now,harvest)}:{})})
const farms=[plot('ridge','Ridge Farm','Olenguruone',3.5,'Potatoes',-9,91),plot('river','Riverside','Kuresoi',2,'Maize',-94,16),plot('grove','South Grove','Highland',1.75,'Beans',-102,-20),plot('hill','Hill Farm','South slope',4)]
const rows=[...farms,{kind:'seasonEnd',plot:'grove',season:'grove',outcome:'Harvested',date:day(now,-20),enterprise:'Crops',id:'end'},
 {kind:'cow',name:'Clover',id:'example',breed:'Friesian',status:'Milking',tag:'TEST-08',enterprise:'Dairy',date:now,notes:'Synthetic record for image testing.'},
 {kind:'cow',name:'Grace',id:'unpictured',breed:'Jersey',status:'Dry',enterprise:'Dairy',date:now},
 {kind:'block',name:'Test block',id:'t1',enterprise:'Tea',date:now},
 {kind:'plucking',id:'t2',block:'t1',date:now,kg:3,total_wages:30,centre:'KTDA',pluckers:[{name:'Example',kg:3,rate_per_kg:10,wage:30}],enterprise:'Tea',receipt:'SYN-1'}]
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
 p.setDefaultTimeout(5000)
 p.on('pageerror',err=>errors.push(err.message))
}
const btn=(name,scope=p)=>scope.getByRole('button',{name,exact:true})
const page=async(route,selector)=>{await p.goto(origin+'/#'+route);await p.locator(selector).first().waitFor();await p.evaluate(()=>document.fonts.ready)}
const size=async(width)=>{await p.setViewportSize({width,height:width<600?844:900});await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))}
const shot=async name=>await p.screenshot({path:'output/playwright/'+name+'.png',animations:'disabled',fullPage:false})
const mode=async()=>p.evaluate(()=>document.documentElement.dataset.theme)
const overflow=async()=>{let sizes=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('.farm-overview,.farm-entry,.animal-profile,dialog[open],.theme-picker,.farm-ledger,.panel.appearance')].filter(x=>x.scrollWidth>x.clientWidth+2).map(x=>[x.className,x.scrollWidth,x.clientWidth]));assert.deepEqual(sizes,[])}
const farm=id=>p.locator('.farm-entry').filter({has:p.getByRole('heading',{name:id,exact:true})})
try{
 await open()
 await page('Crops','.farm-entry')
 assert.equal(await mode(),'light')
 assert.equal(await p.locator('#farm-list').count(),0)
 assert.deepEqual((await p.locator('.farm-ident h2').allTextContents()).sort(),farms.map(f=>f.name).sort())
 await shot('farms-light')
 for(const width of [1350,1050,890,768,540,390,360,320]){
  await size(width);await overflow()
  if(width===390)await shot('farms-mobile')
 }
 await size(1350)
 await btn('Expand all').click()
 assert.equal(await p.locator('.farm-ledger').count(),4)
 await btn('Log emergence',farm('Ridge Farm')).waitFor()
 await btn('Farm history',farm('Riverside')).click()
 assert.equal(await btn('Season',farm('Ridge Farm')).getAttribute('aria-current'),'page')
 assert.equal(await btn('Farm history',farm('Riverside')).getAttribute('aria-current'),'page')
 await btn('Log fieldwork',farm('Ridge Farm')).click()
 assert.equal(await p.locator('dialog [name=plot]').inputValue(),'ridge')
 await p.keyboard.press('Escape')
 assert.equal(weather,1)
 await btn('Collapse all').click()
 await page('Crops/farm-river','.farm-ledger')
 assert.equal(await farm('Riverside').locator('.farm-ledger').count(),1)
 assert.equal(await p.locator('.farm-entry').count(),4)
 console.log('PASS all four farm summaries, eight widths, old deep link, expand all, single weather read, independent histories and farm-specific logging')
 await page('Settings','.theme-picker')
 await btn('Dark').click()
 assert.equal(await mode(),'dark')
 await p.reload();await p.locator('.theme-picker').waitFor()
 assert.equal(await btn('Dark').getAttribute('aria-pressed'),'true')
 await shot('settings-dark')
 await page('Crops','.farm-entry')
 await shot('farms-dark')
 await btn('Expand all').click()
 await shot('open-dark')
 for(const width of [900,768,540,390,360,320]){await size(width);await overflow();if(width===390)await shot('open-mobile')}
 await size(1350)
 await page('Overview','.metrics')
 await shot('overview-dark')
 for(const scheme of ['dark','light']){
  await page('Settings','.theme-picker')
  await btn(scheme==='dark'?'Dark':'Light').click()
  await page('Dairy/Herd','.cow-row')
  await p.locator('.cow-row').filter({hasText:'Clover'}).first().click()
  const img=p.getByRole('img',{name:'Side profile of Clover'})
  await img.waitFor()
  await img.evaluate(el=>el.decode())
  for(const width of [1350,390,320]){
   await size(width);await overflow()
   const {width:w,height:h}=await img.boundingBox()
   assert(w>190&&h>90)
   assert(await img.evaluate(el=>{
     const box=el.getBoundingClientRect(),style=getComputedStyle(el)
     return document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)===el && style.objectFit==='contain' && style.opacity==='1' && style.filter==='none' && el.naturalWidth===640
   }))
   const bytes=PNG.sync.read(await img.screenshot({animations:'disabled'}))
   const mid=4*(Math.floor(bytes.height/2)*bytes.width+Math.floor(bytes.width/2))
   assert(Math.abs(bytes.data[mid]-20)<5 && Math.abs(bytes.data[mid+1]-25)<5,'altered side image')
   await shot('cow-'+scheme+'-'+width)
  }
  await p.keyboard.press('Escape')
  await p.locator('.cow-row').filter({hasText:'Grace'}).first().click()
  await p.locator('dialog[open]').waitFor()
  assert.equal(await p.locator('dialog .animal-profile').count(),0)
  await p.keyboard.press('Escape')
  await size(1350)
  await page('Tea/Pluckers','.tea-pay')
  await shot('tea-'+scheme)
  await page('Tea/Deliveries','.page-title')
  await btn('Tea weigh-in',p.locator('.page-title')).click()
  await p.locator('.tea-intro').waitFor()
  await shot('tea-form-'+scheme)
  await p.keyboard.press('Escape')
 }
 console.log('PASS stored mode, theme changes, real rendered synthetic image pixels in both modes and three widths, missing-photo fallback and Tea screens')
 await page('Settings','.theme-picker')
 await btn('Dark').click()
 await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true))
 await ctx.setOffline(true)
 await p.reload();await p.locator('.theme-picker').waitFor()
 assert.equal(await mode(),'dark')
 await btn('Light').click()
 assert.equal(await mode(),'light')
 await ctx.close()
 role='Worker'
 await open('dark')
 await page('Crops','.farm-entry')
 assert.equal(await mode(),'dark')
 assert.equal(await p.locator('.farm-entry').count(),4)
 await btn('Expand all').click()
 assert.equal(await p.locator('.crop-money').count(),0)
 assert.equal(await btn('Add farm').count(),0)
 assert.equal(await btn('Edit farm').count(),0)
 await page('Settings','.theme-picker')
 await btn('Light').click()
 await ctx.close()
 role='Owner';list=[]
 await open()
 await page('Crops','.page-title')
 await p.getByText('Add a farm to start tracking its seasons.').waitFor()
 await ctx.close()
 list=rows.filter(r=>r.id==='ridge')
 await open()
 await page('Crops','.farm-ledger')
 assert.equal(await p.locator('.farm-entry').count(),1)
 assert.deepEqual(errors,[])
 console.log('PASS offline switching, system dark default, restricted worker views, empty and single farms, no browser errors or external requests')
}catch(err){
 console.error(err.message.slice(0,350),err.stack?.split('\n').filter(l=>l.includes('file:')).slice(-2),errors.slice(0,3))
 console.error((await p.locator('body').innerText().catch(()=>'' )).slice(0,390))
 await shot('debug').catch(()=>{})
 process.exitCode=1
}finally{await browser.close();server.close()}
