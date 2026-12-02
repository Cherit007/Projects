import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { compressNoteImage } from '../utils/videoNotes'

type Rect = { x: number; y: number; w: number; h: number }

type Props = {
  onCancel: () => void
  onCapture: (dataUrl: string) => void
}

function findCaptureVideo(): HTMLVideoElement | null {
  const videos = Array.from(document.querySelectorAll('video'))
  for (const v of videos) {
    if (v instanceof HTMLVideoElement && v.readyState >= 2 && v.videoWidth > 0) {
      return v
    }
  }
  return null
}

/**
 * Whiteboard snip — freeze the current player frame, drag a crop box,
 * drop a clean JPEG into the note (inkable image card).
 */
export function VideoFrameSnip({ onCancel, onCapture }: Props) {
  const [frameUrl, setFrameUrl] = useState<string | null>(null)
  const [natural, setNatural] = useState({ w: 0, h: 0 })
  const [error, setError] = useState('')
  const [drag, setDrag] = useState<Rect | null>(null)
  const [busy, setBusy] = useState(false)
  const startRef = useRef<{ x: number; y: number } | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)

  useEffect(() => {
    const video = findCaptureVideo()
    if (!video) {
      setError(
        'No in-app video frame to snip. Use Split Notes embed (not external YouTube), then try again.',
      )
      return
    }
    try {
      const c = document.createElement('canvas')
      c.width = video.videoWidth || 640
      c.height = video.videoHeight || 360
      const ctx = c.getContext('2d')
      if (!ctx) {
        setError('Could not freeze this frame')
        return
      }
      ctx.drawImage(video, 0, 0, c.width, c.height)
      setNatural({ w: c.width, h: c.height })
      setFrameUrl(c.toDataURL('image/jpeg', 0.92))
    } catch {
      setError('Could not read this frame (cross-origin player)')
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onCancel])

  const clientToLocal = (clientX: number, clientY: number) => {
    const el = stageRef.current
    if (!el) return { x: 0, y: 0 }
    const r = el.getBoundingClientRect()
    return {
      x: Math.min(Math.max(0, clientX - r.left), r.width),
      y: Math.min(Math.max(0, clientY - r.top), r.height),
    }
  }

  const onPointerDown = (e: ReactPointerEvent) => {
    if (!frameUrl || e.button !== 0) return
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    const p = clientToLocal(e.clientX, e.clientY)
    startRef.current = p
    setDrag({ x: p.x, y: p.y, w: 0, h: 0 })
  }

  const onPointerMove = (e: ReactPointerEvent) => {
    if (!startRef.current) return
    const p = clientToLocal(e.clientX, e.clientY)
    const x0 = startRef.current.x
    const y0 = startRef.current.y
    setDrag({
      x: Math.min(x0, p.x),
      y: Math.min(y0, p.y),
      w: Math.abs(p.x - x0),
      h: Math.abs(p.y - y0),
    })
  }

  const onPointerUp = () => {
    startRef.current = null
  }

  const commit = useCallback(async () => {
    if (!frameUrl || !drag || drag.w < 8 || drag.h < 8 || !stageRef.current) {
      return
    }
    setBusy(true)
    try {
      const stage = stageRef.current.getBoundingClientRect()
      const scaleX = natural.w / Math.max(1, stage.width)
      const scaleY = natural.h / Math.max(1, stage.height)
      const sx = Math.round(drag.x * scaleX)
      const sy = Math.round(drag.y * scaleY)
      const sw = Math.max(1, Math.round(drag.w * scaleX))
      const sh = Math.max(1, Math.round(drag.h * scaleY))

      const img = imgRef.current
      if (!img) return
      const c = document.createElement('canvas')
      c.width = sw
      c.height = sh
      const ctx = c.getContext('2d')
      if (!ctx) return
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, sw, sh)
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh)
      const blob = await new Promise<Blob | null>((resolve) =>
        c.toBlob((b) => resolve(b), 'image/jpeg', 0.92),
      )
      const dataUrl = blob
        ? await compressNoteImage(blob, 1280, 0.82)
        : c.toDataURL('image/jpeg', 0.85)
      onCapture(dataUrl)
    } catch {
      setError('Could not crop that area')
      setBusy(false)
    }
  }, [drag, frameUrl, natural.h, natural.w, onCapture])

  return (
    <div className="an-snip-layer" role="dialog" aria-label="Whiteboard snip">
      <div className="an-snip-backdrop" onClick={onCancel} />
      <div className="an-snip-panel">
        <header className="an-snip-head">
          <div>
            <strong>Whiteboard snip</strong>
            <p>Drag a box over the diagram or table — release, then Pin.</p>
          </div>
          <button type="button" className="an-snip-x" onClick={onCancel}>
            ×
          </button>
        </header>

        {error ? (
          <div className="an-snip-error" role="alert">
            <p>{error}</p>
            <button type="button" className="yt-ghost-btn" onClick={onCancel}>
              Close
            </button>
          </div>
        ) : !frameUrl ? (
          <p className="an-snip-loading">Freezing frame…</p>
        ) : (
          <>
            <div
              ref={stageRef}
              className="an-snip-stage"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              <img ref={imgRef} src={frameUrl} alt="" draggable={false} />
              {drag && drag.w > 2 && drag.h > 2 && (
                <div
                  className="an-snip-rect"
                  style={{
                    left: drag.x,
                    top: drag.y,
                    width: drag.w,
                    height: drag.h,
                  }}
                />
              )}
            </div>
            <footer className="an-snip-foot">
              <button type="button" className="yt-ghost-btn" onClick={onCancel}>
                Cancel
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={busy || !drag || drag.w < 8 || drag.h < 8}
                onClick={() => void commit()}
              >
                {busy ? 'Pinning…' : 'Pin to note'}
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  )
}
