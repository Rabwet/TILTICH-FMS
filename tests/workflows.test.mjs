import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
const root = 'automation/n8n/'
const files = readdirSync(root).filter((f) => f.endsWith('.json'))
test('n8n workflows are inactive, connected, credential-free and limited to the farm runner', () => {
  assert.equal(files.length, 7)
  for (const name of files) {
    const f = JSON.parse(readFileSync(root + name, 'utf8'))
    assert.equal(f.active, false)
    assert.equal(f.settings.timezone, 'Africa/Nairobi')
    const nodes = f.nodes
    for (let i = 0; i < nodes.length - 1; i++)
      assert.equal(f.connections[nodes[i].name].main[0][0].node, nodes[i + 1].name)
    const requests = nodes.slice(1, -1)
    for (const n of requests) {
      assert.equal(n.parameters.genericAuthType, 'httpHeaderAuth')
      assert.equal(
        n.parameters.url,
        'https://bwtlgsdlayafxletkvja.supabase.co/functions/v1/tiltich-operations',
      )
      assert.equal(n.parameters.method, 'POST')
      assert.equal(n.credentials, undefined)
      assert.deepEqual(Object.keys(JSON.parse(n.parameters.jsonBody)), ['action'])
    }
    const report = nodes.at(-1).parameters.jsCode
    for (const node of requests) assert(report.includes(node.name))
    assert(report.includes("state==='review'"))
  }
})
