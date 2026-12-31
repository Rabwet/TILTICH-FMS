import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

// Bundle only in memory. This harness has no real IndexedDB, clock, service worker or network.
const code = (await build({
  stdin: {
    contents: "export * from './queue'; export { farmStore } from './store'; import './sw'",
    resolveDir: fileURLToPath(new URL('../ui/', import.meta.url)),
  },
  plugins: [{
    name: 'no-auth',
    setup(api) {
      api.onResolve({filter:/^\.\/registration$/}, () => ({ path: 'stub', namespace: 'mock' }))
      api.onLoad({filter:/.*/,namespace:'mock'}, () => ({ contents:
        'export const confirmation=()=>false;export const exchange=()=>{throw Error("No live auth")}' }))
    },
  }],
  define:{SHELL_INTEGRITY:'{}'}, write: false, bundle: true, format:'iife', globalName:'outbox',
})).outputFiles[0].text

const entry = (id,data = {}) => ({
  id, op: 'add', role: 'Owner', actor:'Owner', savedAt:1,
  data: { kind:'task', date:'2026-01-01',name:'Test '+id, enterprise:'Tea', ...data },
})
const linked = () => [
  entry('parent'), entry('child',{yields:[{cow:'parent'}]}),
  {...entry('grandchild'),op:'complete',target:'child'}, entry('independent'),
]
const json=(o,status=200,headers)=>Response.json(o,{status,headers})
const bad=(status,headers)=>json({error:'Fixture error '+status},status,headers)
function setup(items, onSync) {
  let now=Date.UTC(2026,0,1),serial=0
  const state={actor:'Owner',role:'Owner',cloud:true,expires:now+1000000,rows:[],rev:0}
  const mem=new Map([['state',state],['queue-Owner',structuredClone(items)]])
  const sent=[], messages=[],timers=new Map(), listeners={}
  const indexedDB={open(){
    const open={result:{transaction(){
      const tx={objectStore:()=>({
        get(k){return {result:structuredClone(mem.get(k))}},
        put(value,k){mem.set(k,structuredClone(value));return {result:k}},
        delete(k){mem.delete(k);return {}},
      })}
      queueMicrotask(()=>tx.oncomplete())
      return tx
    }}}
    queueMicrotask(()=>open.onsuccess())
    return open
  }}
  const env={
    indexedDB, navigator:{onLine:true}, AbortController,URL,crypto,
    IDBKeyRange:{bound:()=>'$photos'}, self:{
      addEventListener:(name,fn)=>{listeners[name]=fn},
      clients:{matchAll:async()=>[{postMessage:m=>messages.push(m)}]},
    },
    window:{addEventListener(){}},document:{addEventListener(){}},
    Date:class extends Date {static now(){return now}},
    setInterval(){},
    setTimeout(fn,delay){
      if(delay<15000 && env.background){
        queueMicrotask(()=>{now+=delay;fn()})
      }else timers.set(++serial,{fn,delay})
      return serial
    },
    clearTimeout(id){timers.delete(id)},
    fetch:async (path,{body})=>{
      if (path.startsWith('/api/v1/state')) return json(mem.get('state'))
      assert.equal(path,'/api/v1/sync')
      const m=JSON.parse(body)
      for(const field of ['blocked_by','problem','status','last_error','last_http_status','next_retry_at','retry_count'])
        assert(!(field in m),field+' must remain client-side')
      sent.push(m.id)
      return onSync?.(m) ?? json({ok:true,id:m.id})
    },
  }
  runInNewContext(code,env)
  const q=env.outbox
  return {q,state,mem,sent,messages,env,listeners,timers,
    queue:()=>mem.get('queue-Owner'),drain:()=>q.drain(state),
    now:()=>now, advance:delay=>{now+=delay},
    async tick(){
      assert.equal(timers.size,1)
      const [id,{fn,delay}]=[...timers][0]
      timers.delete(id)
      now+=delay
      await fn()
      return delay
    },
    async background(){
      env.background=true
      let complete
      listeners.sync({tag:'tiltich-outbox',waitUntil:p=>{complete=p}})
      assert(complete)
      await complete
    },
  }
}

for(const status of [404,500,502,503]){
  test('HTTP '+status+' backs off, releases unrelated entries, and quarantines after five failures',async()=>{
    const h=setup(linked(),m=>m.id==='parent' ? bad(status):undefined)
    for(let n=1;n<=5;n++){
      const due=await h.drain()
      const [m,child,other]=h.queue()
      assert.equal(m.retry_count,n)
      assert.equal(m.last_http_status,status)
      assert.equal(m.last_error,'Fixture error '+status)
      assert.equal(child.status,'blocked')
      assert.deepEqual(child.blocked_by,['parent'])
      assert.equal(other.status,'blocked')
      assert.deepEqual(other.blocked_by,['child'])
      if(n<5){
        const pause=1000*2**(n-1)
        assert.equal(m.status,'retrying')
        assert.equal(due,h.now()+pause)
        h.advance(pause-1)
        await h.drain()
        assert.equal(h.queue()[0].retry_count,n)
        h.advance(1)
      }else{
        assert.equal(m.status,'failed')
        assert.equal(m.problem,m.last_error)
        assert.equal(due,Infinity)
      }
    }
    await h.drain()
    assert.deepEqual(h.sent,['parent','independent','parent','parent','parent','parent'])
  })
}
test('immediate failures skip blocked descendants, and discarding the parent never uploads its orphans',async()=>{
  for(const status of [400,409,413,415,422]){
    const h=setup(linked(),m=>m.id==='parent'?bad(status):undefined)
    await h.drain()
    assert.equal(h.queue()[0].status,'failed')
    assert.equal(h.queue()[0].last_http_status,status)
    h.mem.set('queue-Owner',structuredClone(h.q.discardFailed(h.queue(),'parent')))
    await h.drain()
    assert.equal(h.queue()[0].missing_parent,true)
    assert.equal(h.queue()[1].status,'blocked')
    assert.deepEqual(h.sent,['parent','independent'])
  }
})
test('401, 403 and 429 stop the entire drain, including concurrent attempts during Retry-After',async()=>{
  for(const status of [401,403,429]){
    const h=setup(linked(),()=>bad(status,{'retry-after':'30'}))
    await assert.rejects(h.drain(),{status})
    if(status!==401)await assert.rejects(h.drain(),{status})
    assert.deepEqual(h.sent,['parent'])
    assert.deepEqual(h.queue(),linked())
    if(status===429){
      h.advance(30000)
      await assert.rejects(h.drain(),{status})
      assert.equal(h.sent.length,2)
    }
  }
})
test('network failures and missing acknowledgements leave the queue intact',async()=>{
  for(const fail of [()=>{throw Error('offline')},()=>json({ok:true,id:'other'})]){
    const h=setup(linked(),fail)
    await assert.rejects(h.drain(),/offline|No receipt/)
    assert.deepEqual(h.queue(),linked())
  }
})
test('HTML proxy errors keep the actual HTTP status. Concurrent drains share a single attempt.', async()=>{
  const h=setup(linked(),m=>m.id==='parent'?new Response('<html>fixture</html>',{status:502}):undefined)
  await Promise.all([h.drain(),h.drain()])
  assert.deepEqual(h.sent,['parent','independent'])
  assert.equal(h.queue()[0].retry_count,1)
  assert.equal(h.queue()[0].last_http_status,502)
  assert(!h.queue()[0].last_error.includes('<html>'))
})
test('a foreground retry timer and manual recovery preserve original IDs and topological order',async()=>{
  let fail=true,view
  const h=setup(linked(),m=>fail && m.id==='parent'?bad(500):undefined)
  const store=h.q.farmStore(v=>{view=v})
  await store.boot()
  for(const pause of [1000,2000,4000,8000])assert.equal(await h.tick(),pause)
  assert.match(view.error,/entry needs attention/)
  assert.equal(view.queue[0].retry_count,5)
  fail=false
  await store.retry('parent')
  assert.deepEqual(h.sent.slice(-3),['parent','child','grandchild'])
  assert.equal(h.queue().length,0)
  assert.equal(view.error,'')
})
test('background sync keeps retrying after the last window closes and notifies clients',async()=>{
  const h=setup(linked(),m=>m.id==='parent'?bad(503):undefined)
  const start=h.now()
  await h.background()
  assert.equal(h.now()-start,15000)
  assert.equal(h.queue()[0].status,'failed')
  assert.deepEqual(h.sent,['parent','independent','parent','parent','parent','parent'])
  assert.deepEqual(h.messages,['tiltich:sync'])
})

test('service worker fetches lazy UI modules on demand only and never caches API requests',async()=>{
  const h=setup([])
  let precached=[],count=0
  const cache=new Map()
  h.env.location={origin:'https://fixture.invalid'}
  h.env.self.skipWaiting=()=>{}
  h.env.caches={open:async()=>({
    addAll:async files=>{precached=files},
    match:async path=>cache.get(path)?.clone(),
    put:async(path,value)=>cache.set(path,value)
  })}
  h.env.fetch=async()=>{count++;return new Response('export default {}',{headers:{'content-type':'application/javascript'}})}
  let installed
  h.listeners.install({waitUntil:p=>{installed=p}})
  await installed
  assert(precached.includes('/v18-chunks'))
  assert(!precached.includes('/chunks/owner-fixture.js'))
  function get(path,method='GET'){
    let response
    h.listeners.fetch({request:new Request(new URL(path,h.env.location.origin),{method}),respondWith:r=>{response=r}})
    return response
  }
  assert.equal(get('/api/v1/state'),undefined)
  assert.equal(get('/api/v1/sync','POST'),undefined)
  assert.equal(get('https://elsewhere.invalid/chunks/owner-fixture.js'),undefined)
  assert.equal(get('/chunks/owner-fixture.js?private=1'),undefined)
  assert.equal(count,0)
  assert.equal((await get('/chunks/owner-fixture.js')).status,200)
  assert.equal((await get('/chunks/owner-fixture.js')).status,200)
  assert.equal(count,1)
})
test('corrected additions keep their original ID and release dependent entries in order',async()=>{
  let reject=true
  const h=setup(linked(),m=>reject&&m.id==='parent'?bad(422):undefined)
  let view
  const store=h.q.farmStore(v=>{view=v})
  await store.boot()
  assert.equal(view.queue[0].status,'failed')
  reject=false
  const corrected=entry('parent',{name:'Corrected task'})
  await store.submit({op:'add',data:corrected.data},'parent')
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(h.sent.slice(-3),['parent','child','grandchild'])
  assert.equal(h.queue().length,0)
})
test('legacy problems block descendants, preserve unrelated work and keep retries local',async()=>{
  const items=linked()
  items[0].problem='Earlier rejection'
  const h=setup(items)
  await h.drain()
  assert.deepEqual(h.sent,['independent'])
  assert.equal(h.queue()[0].status,'failed')
  assert.equal(h.queue()[2].status,'blocked')
})
