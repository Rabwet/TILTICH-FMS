import './build.mjs'
import { build } from 'esbuild'
import { readFileSync, writeFileSync, copyFileSync, readdirSync } from 'node:fs'
import { herdPhotos } from './herd-photos/index.mjs'
const types = {
  html: 'text/html; charset=utf-8',
  css: 'text/css',
  js: 'text/javascript',
  png: 'image/png',
  woff2: 'font/woff2',
  svg: 'image/svg+xml',
  webmanifest: 'application/manifest+json',
  txt: 'text/plain',
}
const site = 'tiltich-online/'
const assets = {}
// Only the authenticated API branch can serve paths under /api/v1/.
assets['/api/v1/herd-photos'] = herdPhotos
assets['/phone.png'] = ['image/png', readFileSync('Tiltich-phone.png').toString('base64')]
for (const file of readdirSync('dist')) {
  const mime = types[file.split('.').pop()]
  if (
    !mime ||
    ![
      'index.html',
      'app.css',
      'app.js',
      'sw.js',
      'icon-192.png',
      'icon-512.png',
      'app.webmanifest',
      'farm.svg',
      'DM-Sans-LICENSE.txt',
      'Instrument-Sans-OFL.txt',
      'dm-sans-latin-wght-normal.woff2',
      'instrument-sans.woff2',
    ].includes(file)
  )
    continue
  assets[file === 'index.html' ? '/' : '/' + file] = [mime, readFileSync('dist/' + file).toString('base64')]
}
writeFileSync(site + 'src/assets.json', JSON.stringify(assets))
copyFileSync('domain.mjs', site + 'src/domain.mjs')
await build({
  entryPoints: [site + 'src/cloud.mjs'],
  outfile: site + 'worker/index.js',
  format: 'esm',
  target: 'es2022',
  bundle: true,
  minify: true,
})
