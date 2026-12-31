import test from 'node:test'
import assert from 'node:assert/strict'
import {change, displayRecord, reminders, day, today, cowTag, workerView, pluckerCentre, dairyBreeds} from '../domain.mjs'
import {payoutSummary} from '../ui/tea-payout.mjs'
import {readFileSync,readdirSync} from 'node:fs'
const now=today()
const ref='00000000-0000-4000-8000-000000000001'
const animal={id:ref,kind:'cow',name:'Meadow',breed:'Fresian',date:now,status:'Dry',tag:'COW-003'}
const block={id:'demo',kind:'block',name:'home',interval:10,date:now,acres:1}
const add=(data,rows=[],owner=true)=>change(rows,{op:'add',id:'new-id',data:{date:now,...data}},owner)
test('Dairy task details use safe ear tags, retain assignees, and do not conceal withdrawal instructions',()=>{
 const r=[animal,{kind:'event',cow:ref,event:'Insemination',date:day(now,-4),due:day(now,276)},
 {kind:'event',cow:ref,event:'Antibiotic treatment',date:now,until:day(now,3)},
 {kind:'task',enterprise:'Dairy',date:now,id:'ta',name:'Manual',assigned:ref},
 {kind:'task',enterprise:'Dairy',date:now,id:'tb',name:'Assigned',assigned:'Sam'}]
 for(const v of [r,workerView(r)]){
  const t=reminders(v)
  assert.equal(t.filter(t=>t.detail==='COW-003').length,5)
  assert.equal(t.find(t=>t.name==='Assigned').detail,'Sam')
  assert(t.some(t=>t.detail.startsWith('DO NOT SELL MILK')))
  assert(!t.some(t=>t.detail.includes(ref)))
 }
 for(const tag of [undefined,null,'  ',ref]) assert.equal(cowTag({tag}),'Untagged')
 assert.equal(cowTag({tag:' COW-004 '}),'COW-004')
})
test('Canonical read model preserves records, existing rarer breeds, photos and new breed validation',()=>{
 const old={...animal,photoRefs:{side:'private-ref'}}
 const view=displayRecord(old)
 assert.equal(view.breed,'Friesian')
 assert.equal(old.breed,'Fresian')
 assert.equal(view.photoRefs,old.photoRefs)
 assert.equal(displayRecord(block).name,'Home')
 assert.equal(displayRecord({kind:'hive',site:'home apiary'}).site,'Home apiary')
 assert.equal(add(animal).breed,'Friesian')
 assert.equal(add(block).name,'Home')
 assert.equal(add({kind:'hive',site:'home',name:'H-03',type:'Langstroth',strength:'Strong'}).site,'Home')
 for(const breed of dairyBreeds)assert.equal(add({...animal,breed}).breed,breed)
 assert.throws(()=>add({...animal,breed:'New typoo'}),/breed/)
 const record={...animal,breed:'Legacy cross',photoRefs:old.photoRefs}
 const kept=change([record],{op:'amend',version:0,target:ref,data:{...record,status:'Active'}},true)
 assert.equal(kept.breed,'Legacy cross')
 assert.deepEqual(kept.photoRefs,record.photoRefs)
})
test('Server accepts 0.01 kg, enforces upper bounds independently and handles historical centre names',()=>{
 const data={kind:'plucking',centre:'Green Leaf',receipt:'A1',block:'demo',kg:45.25,pluckers:[{name:'Demo',kg:40.12}]}
 for(const owner of [true,false]){
  const rec=add(data,[block],owner)
  assert.equal(rec.total_kg,45.25)
  assert.equal(rec.total_wages,320.96)
  assert.equal(rec.centre,'Green leaf')
  for(const kg of [0.01,10000])assert.equal(add({...data,kg,pluckers:[{name:'Demo',kg}]},[block],owner).kg,kg)
  for(const kg of [10000.01,0.001,-1]){
   assert.throws(()=>add({...data,kg},[block],owner))
   assert.throws(()=>add({...data,pluckers:[{name:'Demo',kg}]},[block],owner))
  }
  assert.throws(()=>add({...data,pluckers:[{name:' ',kg:1}]},[block],owner),/name/)
  assert.throws(()=>add({...data,centre:'Green leaf'},[block,{...rec,centre:'Green Leaf'}],owner),/receipt/)
  assert.equal(workerView([rec])[0].pluckers,undefined)
  assert.equal(payoutSummary([{...rec,centre:'Green Leaf'}, {...rec,id:'id2'}],now.slice(0,7),'green-leaf').totals.pay,641.92)
 }
 assert.equal(pluckerCentre(' green LEAF '),'Green leaf')
})
test('Every JSX button explicitly defines its type, including the calendar createElement buttons',()=>{
 let count=0
 for(const f of readdirSync('ui').filter(f=>f.endsWith('.jsx'))){
  const src=readFileSync('ui/'+f,'utf8')
  for(const item of src.match(/<button\b[^>]*>/g)||[]){
   assert.equal((item.match(/\btype="(?:submit|button)"/g)||[]).length,1,f)
   count++
  }
  for(const item of src.match(/React\.createElement\(\s*['"]button['"],\s*\{[^}]*\}/g)||[]){
   assert.match(item,/type: 'button'/)
   count++
  }
 }
 assert(count>90)
})
