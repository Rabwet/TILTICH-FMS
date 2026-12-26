// Accept only the Tiltich server. The server key itself stays in Sites' encrypted settings.
const fingerprint = '5b048480359302588f242e58a4c0fc16cfd3013096737f9f35214d61492c916c'
const bucket = 'tiltich-receipts'
const base = Deno.env.get('SUPABASE_URL')!
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const auth = { apikey: key, Authorization: 'Bearer ' + key }
const json = (value: unknown, status = 200) => Response.json(value, {status, headers:{'Cache-Control':'no-store'}})
const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('')
Deno.serve(async (req: Request) => {
  const token = req.headers.get('x-tiltich-server')
  if(req.method!=='POST'||token?.length!==96 ||
     hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))!==fingerprint)
    return json({error:'Access denied'},403)
  try {
    const {op,p} = await req.json()
    if(op==='createBucket'){
      const r=await fetch(base+'/storage/v1/bucket',{method:'POST',headers:{...auth,'Content-Type':'application/json'},
        body:JSON.stringify({id:bucket,name:bucket,public:false,file_size_limit:1500000,
          allowed_mime_types:['image/jpeg','image/png','image/webp']})})
      return json({ok:r.ok,status:r.status})
    }
    if(op==='put'||op==='get'||op==='clearProbe'){
      if(typeof p.path!=='string'||!/^([0-9a-f-]{36}|probe)\/[0-9a-f]{64}\.(png|jpeg|webp)$/.test(p.path))
        return json({error:'Invalid path'},400)
      if(op==='clearProbe'&&!p.path.startsWith('probe/'))return json({},400)
      const path=base+'/storage/v1/object/'+bucket+'/'+p.path
      if(op==='put'){
        const type='image/'+p.path.split('.').pop()
        const data=Uint8Array.from(atob(p.bytes),(c:string)=>c.charCodeAt(0))
        const r=await fetch(path,{method:'POST',headers:{...auth,'Content-Type':type,'x-upsert':'true'},body:data})
        return json({ok:r.ok},r.ok?200:502)
      }
      if(op==='clearProbe'){
        const r=await fetch(path,{method:'DELETE',headers:auth})
        return json({ok:r.ok})
      }
      const r=await fetch(path,{headers:auth})
      if(!r.ok)return json({error:'Missing object'},404)
      const data=new Uint8Array(await r.arrayBuffer())
      let bytes=''
      for(let i=0;i<data.length;i+=8192) bytes+=String.fromCharCode(...data.subarray(i,i+8192))
      return json({data:'data:image/'+p.path.split('.').pop()+';base64,'+btoa(bytes)})
    }
    // The gateway only needs the read-only weather view, never site management or scheduler actions.
    const weather = op === 'weather'
    const r=await fetch(base+'/rest/v1/rpc/'+(weather ? 'tiltich_weather' : 'tiltich_api'),{method:'POST',headers:{...auth,'Content-Type':'application/json'},
      body:JSON.stringify(weather ? {op:'current',p:{}} : {op,p})})
    if(!r.ok){
      const e=await r.json()
      console.error('Database call failed',op,r.status,e.code)
      return json({error:'Database unavailable',code:e.code},502)
    }
    return json(await r.json())
  } catch {return json({error:'Gateway unavailable'},502)}
})
