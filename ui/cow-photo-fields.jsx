import React, { useState } from 'react'
import { Camera } from 'lucide-react'
import { cowPhotoLimits } from '../domain.mjs'

// Use the browser's oriented image and re-encode only the pixels needed by the app.
async function preparePhoto(file, view) {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const front = view === 'front'
    const w = image.naturalWidth,
      h = image.naturalHeight
    const sw = front ? Math.min(w, h) : w,
      sh = front ? sw : h
    const scale = Math.min(1, (front ? 384 : 1080) / Math.max(sw, sh))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(sw * scale))
    canvas.height = Math.max(1, Math.round(sh * scale))
    const context = canvas.getContext('2d')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.86, 0.72, 0.55]) {
      const data = canvas.toDataURL('image/jpeg', quality)
      if (data.startsWith('data:image/jpeg;base64,') && data.length <= cowPhotoLimits[view]) return data
    }
    throw Error('Image too large')
  } finally {
    URL.revokeObjectURL(url)
  }
}

function PhotoField({ view, original, draft, update, busy }) {
  const [error, setError] = useState('')
  const title = view === 'front' ? 'Front photo' : 'Side photo'
  const photo = draft?.data || original
  const action = photo ? 'Change' : 'Add'
  async function choose(event) {
    const file = event.target.files?.[0]
    if (!file) return
    event.target.value = ''
    setError('')
    update({ ...draft, loading: true })
    try {
      update({ data: await preparePhoto(file, view) })
    } catch {
      update(draft)
      setError('Could not read this photo. Try a JPEG or PNG.')
    }
  }
  return (
    <div className="cow-upload">
      <div className="cow-upload-title">
        {title}
        {draft?.data && (
          <button
            type="button"
            className="link"
            aria-label={'Undo ' + view + ' photo change'}
            disabled={busy || draft.loading}
            onClick={() => {
              setError('')
              update(undefined)
            }}
          >
            Undo
          </button>
        )}
      </div>
      <label className="cow-picker">
        <span className={'cow-preview ' + view}>{photo && <img src={photo} alt="" />}</span>
        <span className="cow-picker-action">
          <Camera size={17} />
          {draft?.loading ? 'Preparing…' : action + ' photo'}
        </span>
        <input
          type="file"
          accept="image/*"
          aria-label={action + ' ' + view + ' photo'}
          disabled={busy || draft?.loading}
          onChange={choose}
        />
      </label>
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

export function CowPhotoFields({ originals, drafts, setDrafts, busy }) {
  return (
    <div className="cow-uploads" role="group" aria-label="Animal photos">
      {['front', 'side'].map((view) => (
        <PhotoField
          key={view}
          view={view}
          original={originals?.[view]}
          draft={drafts[view]}
          update={(item) => setDrafts((old) => ({ ...old, [view]: item }))}
          busy={busy}
        />
      ))}
    </div>
  )
}
