import {readFileSync as read,writeFileSync as write,mkdtempSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {resolve} from 'node:path'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import assert from 'node:assert/strict'
const run=mkdtempSync(resolve("qa","test-"))
write('qa/latest.txt',run)
const cwd=resolve('..')
let code=read(resolve(cwd,'tests/phone-server.mjs'),'utf8')
 .replaceAll("from '../", "from './")
 .replace('./tiltich-online/src/cloud.mjs','./tiltich-online/worker/index.js')
 .replace('createServer(async','let signed=false; const server=createServer(async')
 .replace("const body = []", "if(req.url==='/testing/owner'){signed=true;res.writeHead(204);res.end();return}if(req.url==='/testing/offline'){res.writeHead(204);res.end();server.close();server.closeIdleConnections();return} if(signed){req.headers['oai-authenticated-user-id']='synthetic';req.headers['oai-authenticated-user-email']='owner@example.test'} const body = []")
 .replace("'http://127.0.0.1:8793' + req.url","'http://127.0.0.1:'+server.address().port + req.url")
 .replace(/\.listen\(8793,[^\n]+/, ".listen(0, '127.0.0.1', () => console.log('ready '+server.address().port))")
const env={...process.env,TEMP:run,TMP:run,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--disable-background-networking --host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"'}
const fixture=spawn(process.execPath,['--input-type=module'],{cwd,env,windowsHide:true,stdio:['pipe','pipe','pipe']})
fixture.stdin.end(code)
fixture.stderr.on('data',b=>console.log('fixture',String(b).slice(0,130)))
try{
 let [line]=await Promise.race([once(createInterface({input:fixture.stdout}),'line'),once(fixture,'exit')])
 assert.match(line,/^ready \d+$/)
 const url='http://127.0.0.1:'+line.slice(6)+'/'
 const test=spawn(resolve('qa/Harness.exe'),[resolve('out/Tiltich Desktop.exe'),run,url],{env,windowsHide:true,timeout:93000})
 const [rc]=await once(test,'exit')
 const log=read(resolve(run,'report.txt'),'utf8')
 console.log(log.slice(0,2600))
 if(rc!==0||!log.includes("end-to-end fixture finished"))process.exitCode=1
 else write('out/Windows-tests.txt',log)
}finally{if(fixture.exitCode===null)fixture.kill()}
