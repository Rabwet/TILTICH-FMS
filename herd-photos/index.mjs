import { existsSync, readFileSync } from 'node:fs'

// Keep the association on the permanent animal ID, even after a name or ear tag edit.
function pair(name) {
  if (typeof name !== 'string' || !/^[a-z0-9_-]+$/i.test(name)) throw Error('Invalid photo filename')
  const image = (view) => {
    const bytes = readFileSync(new URL(`./${name}-${view}.webp`, import.meta.url))
    return 'data:image/webp;base64,' + bytes.toString('base64')
  }
  return { front: image('front'), side: image('side') }
}

// The public checkout starts with empty photo slots. Local builds can include a private map.
const manifest = new URL('./animals.json', import.meta.url)
const animals = existsSync(manifest) ? JSON.parse(readFileSync(manifest, 'utf8')) : {}
export const herdPhotos = Object.fromEntries(
  Object.entries(animals).map(([id, name]) => [id, pair(name)]),
)
