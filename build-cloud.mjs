// Reassemble the published v30 worker. The public checkout defaults to an empty
// private photo map. Production media belongs in the owner's separate workspace.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {herdPhotos} from './herd-photos/index.mjs'
const base='tiltich-online/'
const text=path=>readFileSync(path,'utf8').replaceAll('\r','')
const release=JSON.parse(text(base+'public-v30.json'))
const assets={'/api/v1/herd-photos':herdPhotos}
for(const [path,{type,sha256}] of Object.entries(release.files)){
  assert(/^\/(?:[\w.-]+|chunks\/[\w-]+\.js)?$/.test(path) && !path.includes('..'))
  const bytes=readFileSync(path==='/'?'dist/index.html':'dist'+path)
  assert.equal(createHash('sha256').update(bytes).digest('hex'),sha256,'Unexpected release asset '+path)
  assets[path]=[type,bytes.toString('base64')]
}
const cloud=text(base+'src/cloud.mjs')
const domain=text(base+'src/domain.mjs')
const config=text(base+'src/config.mjs')
const names=cloud.match(/^import (\{[^\n]+\}) from '\.\/domain\.mjs'/)[1]
const inline=(bindings,s)=>'const '+bindings+' = (() => {\n'+s.replaceAll('export ','')+'\nreturn '+bindings+'\n})();\n'
const payload=JSON.stringify(assets)
const tail=cloud.indexOf('const encoder = ')
assert(tail>0)
const code=inline(names,domain)+'const assets = '+payload+'\n'+inline('{ base, publishable }',config)+cloud.slice(tail)
mkdirSync(base+'worker',{recursive:true})
writeFileSync(base+'src/assets.json',payload)
writeFileSync(base+'worker/index.js',code)
console.log('Tiltich v'+release.version+': '+Object.keys(release.files).length+' verified public files. Keep generated worker and assets private.')
