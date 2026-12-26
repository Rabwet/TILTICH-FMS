import { useEffect, useState } from 'react'
import { api, cowPhotoKey, local } from './queue'

// Cache the signed-in farm's photos separately from frequently updated records.
function useOriginalPhotos(offline) {
  const [photos, setPhotos] = useState({})
  useEffect(() => {
    let cancelled = false
    async function load() {
      const cached = await local('herd-photos')
      if (cancelled) return
      if (cached) setPhotos(cached.photos)
      if (offline || cached?.version === HERD_PHOTO_VERSION) return
      const photos = await api('herd-photos')
      if (cancelled) return
      setPhotos(photos)
      await local('herd-photos', { version: HERD_PHOTO_VERSION, photos })
    }
    // A failed photo request should never block access to the herd register.
    load().catch(() => {})
    return () => {
      cancelled = true
    }
  }, [offline])
  return photos
}

export function useHerdPhotos({ rows, queue, offline, lastSync }) {
  const originals = useOriginalPhotos(offline)
  const [uploads, setUploads] = useState({})
  const result = { ...originals }
  const refs = []
  for (const cow of rows) {
    if (cow.kind !== 'cow' || !cow.photoRefs) continue
    const pair = { ...originals[cow.id] }
    for (const [view, version] of Object.entries(cow.photoRefs)) {
      const queued = queue.find((m) => m.id === version && !m.problem)
      const cached = uploads[cowPhotoKey(cow.id, view)]
      pair[view] = queued?.cowPhotos?.[view] || (cached?.version === version ? cached.data : null)
      if (!queued) refs.push([cow.id, view, version])
    }
    result[cow.id] = pair
  }

  // Keep each download independent so a slow side photo cannot delay the portraits.
  const requests = JSON.stringify(refs)
  useEffect(() => {
    let cancelled = false
    async function load(id, view, version) {
      const key = cowPhotoKey(id, view)
      if (uploads[key]?.version === version) return
      let entry = await local(key)
      if (cancelled) return
      if (entry?.version !== version) {
        if (offline) return
        const { data } = await api('herd-photo?' + new URLSearchParams({ version, view }))
        if (cancelled || !data) return
        entry = { version, data }
        await local(key, entry).catch(() => {})
      }
      if (!cancelled) setUploads((current) => ({ ...current, [key]: entry }))
    }
    // Missing images retry on the next successful farm sync.
    for (const ref of JSON.parse(requests)) load(...ref).catch(() => {})
    return () => {
      cancelled = true
    }
  }, [requests, offline, lastSync])
  return result
}
