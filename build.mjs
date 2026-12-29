import { build } from 'esbuild'
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { herdPhotos } from './herd-photos/index.mjs'
import { Resvg } from '@resvg/resvg-js'
import QRCode from 'qrcode'
await QRCode.toFile('Tiltich-phone.png', 'https://tiltich-smart-farm.nosh-6705.chatgpt.site/', {
  width: 480,
  margin: 4,
  errorCorrectionLevel: 'M',
  color: { dark: '#103e30' },
})
mkdirSync('dist', { recursive: true })
await build({
  entryPoints: ['ui/app.jsx'],
  bundle: true,
  minify: true,
  legalComments: 'inline',
  outfile: 'dist/app.js',
  define: {
    HERD_PHOTO_VERSION: JSON.stringify(createHash('sha256').update(JSON.stringify(herdPhotos)).digest('hex')),
  },
  loader: { '.woff2': 'file' },
  assetNames: '[name]',
  target: 'es2022',
})
for (const f of ['index.html', 'farm.svg', 'app.webmanifest']) copyFileSync('ui/' + f, 'dist/' + f)
copyFileSync('node_modules/@fontsource-variable/dm-sans/LICENSE', 'dist/DM-Sans-LICENSE.txt')
copyFileSync('ui/type/OFL.txt', 'dist/Instrument-Sans-OFL.txt')
for (const size of [192, 512]) {
  const icon = new Resvg(readFileSync('ui/farm.svg'), { fitTo: { mode: 'width', value: size } })
  writeFileSync('dist/icon-' + size + '.png', icon.render().asPng())
}
const sw = await build({
  entryPoints: ['ui/sw.js'],
  bundle: true,
  minify: true,
  write: false,
  target: 'es2022',
})
const releaseSha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
writeFileSync(
  'dist/sw.js',
  sw.outputFiles[0].text
    .replace('BUILD_ID', randomUUID())
    .replace('APP_JS_SHA256', releaseSha('dist/app.js'))
    .replace('APP_CSS_SHA256', releaseSha('dist/app.css')),
)
