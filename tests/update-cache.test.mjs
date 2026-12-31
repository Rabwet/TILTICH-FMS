import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { webcrypto } from 'node:crypto'
import { readFileSync } from 'node:fs'
const source = readFileSync(new URL('../dist/sw.js', import.meta.url), 'utf8')
const js = readFileSync(new URL('../dist/app.js', import.meta.url))
const css = readFileSync(new URL('../dist/app.css', import.meta.url))
async function install(stale) {
  const events = new Map(), deleted = []
  let skip = 0, cacheName
  const cache = {
    async addAll(paths) { assert.ok(paths.includes('/app.js')); assert.ok(paths.includes('/app.css')) },
    async match(path) {
      const data = path === '/app.js' ? (stale ? Buffer.from('old') : js) : path === '/app.css' ? css : readFileSync(new URL('../dist' + path, import.meta.url))
      return new Response(data)
    },
  }
  const self = { addEventListener: (name, callback) => events.set(name, callback), skipWaiting: async () => { skip++ } }
  const caches = { open: async (name) => { cacheName = name; return cache }, delete: async (name) => { deleted.push(name); return true } }
  vm.runInNewContext(source, { self, caches, crypto: webcrypto, URL, Response, TextEncoder, Uint8Array, indexedDB: { open: () => ({}) }, navigator: {} })
  let completion
  events.get('install')({ waitUntil: (p) => { completion = p } })
  if (stale) {
    await assert.rejects(completion, /Release files are still updating/)
    assert.equal(skip, 0)
    assert.deepEqual(deleted, [cacheName])
  } else {
    await completion
    assert.equal(skip, 1)
    assert.deepEqual(deleted, [])
  }
}
test('only matching release assets activate the new offline shell', async () => {
  await install(false)
  await install(true)
})
