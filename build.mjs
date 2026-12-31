// Keep editable builds separate from the verified public v30 files.
import { client } from './bundle-client.mjs'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { herdPhotos } from './herd-photos/index.mjs'

const version = createHash('sha256').update(JSON.stringify(herdPhotos)).digest('hex')
const files = await client(process.cwd(), version, true)
files['/index.html'] = readFileSync('ui/index.html')
for (const file of ['app.webmanifest', 'farm.svg', 'icon-192.png', 'icon-512.png',
  'notification-chime.wav', 'tiltich-login-farm.webp', 'Instrument-Sans-OFL.txt',
  'DM-Sans-LICENSE.txt', 'instrument-sans.woff2', 'phone.png']) {
  files['/' + file] = readFileSync('dist/' + file)
}
for (const [key, bytes] of Object.entries(files)) {
  const path = 'output/ui' + key
  mkdirSync(dirname(path), {recursive:true})
  writeFileSync(path, bytes)
}
console.log('Development UI written to output/ui')
