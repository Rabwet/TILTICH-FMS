// Run from the FMS repository with a fresh, private checkout of the existing
// Site. This command has no network operations, Git writes or publishing step.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  lstatSync, mkdtempSync, readFileSync, realpathSync, rmdirSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { bundle } from './registry-bundle.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const [checkout, option, ...rest] = process.argv.slice(2)
if (!checkout || rest.length || (option && option !== '--apply'))
  throw Error('Usage: node tools/prepare-registry.mjs <private-site-checkout> [--apply]')
const site = realpathSync(checkout)
const read = (file) => readFileSync(file, 'utf8')
const normalize = (text) => text.replaceAll('\r\n', '\n').trim()
const hash = (text) => createHash('sha256').update(normalize(text)).digest('hex')
const originals = {
  'app.js': '1d75943c1f4069c9fab819b8e0418ccc430dd58e78b45a1d7c1472677aec01b2',
  'app.css': '7378a5e2ae8806ed7091629066074ad1408cea87746020574961706121d7522b',
  'sw.js': '55ad83bf8986242835d498ccf0ed81b20244e65d2c82d9cdecc58cd26cfd32f4',
}
const manifest = '.openai/hosting.json'
const domain = 'src/domain.mjs'
const input = 'src/assets.json'
const output = 'worker/index.js'
const fixed = ['src/cloud.mjs', 'src/config.mjs']
const path = (name) => join(site, name)
assert.ok(site !== realpathSync(join(root, 'tiltich-online')), 'Use the separate private Site checkout')
for (const name of [manifest, domain, input, output, ...fixed]) {
  const info = lstatSync(path(name))
  assert.ok(info.isFile() && info.nlink === 1 && realpathSync(path(name)) === path(name), 'Expected a regular Site file')
}
const localProject = JSON.parse(read(join(root, 'tiltich-online', manifest))).project_id
assert.ok(localProject && JSON.parse(read(path(manifest))).project_id === localProject, 'Wrong Site')
for (const name of fixed) {
  assert.ok(normalize(read(path(name))) === normalize(read(join(root, 'tiltich-online', name))), 'Site configuration or sign-in changed')
}
const previous = new Map([input,domain,output].map(name => [name,readFileSync(path(name))]))
assert.ok(hash(previous.get(domain).toString()) === '95475c784c923fd2e1b36b4d2fdac5f21ffb5f90050c391d62408aeb10079a32', 'The Site validation code has changed')
const nextDomain = read(join(root, 'domain.mjs'))
assert.ok(normalize(nextDomain) === normalize(read(join(root, 'tiltich-online', domain))), 'Mismatched validation rules')
const assets = JSON.parse(previous.get(input))
const protectedPath = '/api/v1/herd-photos'
assert.ok(Object.keys(assets[protectedPath] || {}).length > 0, 'Protected photos missing')
const beforePhotos = JSON.stringify(assets[protectedPath])
const expected = new Map()
for (const [file, digest] of Object.entries(originals)) {
  const url = '/' + file
  const old = Buffer.from(assets[url][1], 'base64').toString()
  assert.ok(hash(old) === digest, 'Reconcile changes to ' + file + ' before preparing this release')
  const bytes = readFileSync(join(root, 'dist', file))
  const code = bytes.toString()
  assert.ok(!/TILTICH_PREVIEW|tiltich-preview-|synthetic data only|BUILD_ID|data:image\/\w+;base64,[A-Za-z0-9+/]{120}/i.test(code), 'Unexpected content in ' + file)
  if (file === 'app.js') {
    const version = old.match(/version==="([a-f0-9]{64})"/)?.[1]
    assert.ok(version && code.includes(version), 'Photo cache version mismatch')
    for (const marker of ['Crop farms','Farm register','Owner sign-in with ChatGPT','Tag number'])
      assert.ok(code.includes(marker), 'Missing ' + marker)
  }
  expected.set(url, bytes)
  assets[url][1] = bytes.toString('base64')
}
const updated = JSON.stringify(assets)
assert.ok(JSON.stringify(JSON.parse(updated)[protectedPath]) === beforePhotos, 'Protected assets changed')

// Keep every private byte within the Site. Use a disposable directory to
// check the compiled Worker before writing any tracked file.
const dir = mkdtempSync(path('.registry-check-'))
const created = new Set()
function put(name, bytes) {
  const file=join(dir,name)
  writeFileSync(file,bytes,{flag:'wx',mode:0o600})
  created.add(file)
}
try {
  for (const name of fixed) put(name.split('/')[1],readFileSync(path(name)))
  put('domain.mjs',nextDomain)
  put('assets.json',updated)
  const built=join(dir,'index.mjs')
  created.add(built)
  bundle(join(dir,'cloud.mjs'),built,['--format=esm','--minify'])
  const worker=(await import(pathToFileURL(built).href)).default
  const get = (url) => worker.fetch(new Request('https://example.invalid'+url),{})
  for(const [url,bytes] of expected) {
    const response=await get(url)
    assert.ok(response.status===200 && Buffer.from(await response.arrayBuffer()).equals(bytes), 'Client mismatch')
  }
  for (const url of ['/api/v1/state',protectedPath]) assert.equal((await get(url)).status,401)
  const changes = new Map([[input,updated],[domain,nextDomain],[output,readFileSync(built)]])
  for (const [name,old] of previous) assert.ok(readFileSync(path(name)).equals(old), 'Site changed during validation')
  if(option === '--apply'){
    const touched=[]
    try {
      for(const [name,data] of changes) {
        touched.push(name)
        writeFileSync(path(name),data)
      }
    } catch (e) {
      for(const name of touched.reverse()) writeFileSync(path(name),previous.get(name))
      throw e
    }
    console.log('Prepared the three Site source files. No publication requested.')
  } else console.log('Registry build verified. Checkout unchanged.')
} finally {
  for (const file of created) {
    try { unlinkSync(file) } catch(e) { if(e.code !== 'ENOENT') throw e }
  }
  rmdirSync(dir)
}
