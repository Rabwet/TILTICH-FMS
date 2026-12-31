import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {resolve,relative} from 'node:path'
const sha=x=>createHash('sha256').update(x).digest('hex')
export async function client(root,version,includeFonts=false){
 const opts={absWorkingDir:root,external:['/tiltich-login-farm.webp'],bundle:true,minify:true,write:false,target:'es2022'}
 const {outputFiles,metafile}=await build({...opts,entryPoints:['ui/app.jsx'],metafile:true,
   legalComments:'inline',outdir:'dist',define:{HERD_PHOTO_VERSION:JSON.stringify(version)},
   loader:{'.woff2':'file'},assetNames:'[name]',format:'esm',splitting:true,chunkNames:'chunks/[name]-[hash]'})
 const files={}
 for(const f of outputFiles){
   const path='/'+relative(resolve(root,'dist'),f.path).replaceAll('\\','/')
   if(path.endsWith('.js')||path==='/app.css')files[path]=f.text
   if(includeFonts && path.endsWith('.woff2'))files[path]=f.contents
 }
 const shell=new Set()
 function include(key){
   const path=key.slice(4)
   if(shell.has(path))return
   shell.add(path)
   for(const e of metafile.outputs[key].imports) if(e.kind==='import-statement')include(e.path)
 }
 include('dist/app.js')
 const chunks=Object.keys(files).filter(x=>x.startsWith('/chunks/'))
 const jsSize=(set)=>Math.ceil([...set].reduce((n,k)=>n+gzipSync(files[k],{level:9}).length,0)/1024)
 console.log('Initial JS '+jsSize(shell)+' KiB gzipped. Lazy JS '+jsSize(chunks.filter(x=>!shell.has(x)))+' KiB gzipped.')
 const list=[...shell].filter(x=>x!=='/app.js')
 if(list.some(k=>k.includes('/owner-')||k.includes('/tea-summary-')||k.includes('auth-js')))throw Error('Unexpected eager chunk')
 console.log('Initial modules',list.join(','),'deferred',chunks.filter(x=>!shell.has(x)).join(','))
 const sums=Object.fromEntries([...shell,'/app.css'].map(path=>[path,sha(files[path])]))
 const sw=await build({...opts,entryPoints:['ui/sw.js'],define:{SHELL_INTEGRITY:JSON.stringify(sums)}})
 const worker=sw.outputFiles[0].text
 if(!worker.includes('"/v18-chunks"')||!worker.includes('BUILD_ID'))throw Error('Service worker markers missing')
 files['/sw.js']=worker.replace('"/v18-chunks"',list.map(k=>JSON.stringify(k)).join(',')).replace('BUILD_ID',sha(JSON.stringify(sums)+worker))
 return files
}
