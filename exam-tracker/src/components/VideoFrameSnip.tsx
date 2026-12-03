import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { compressNoteImage } from '../utils/videoNotes'
import {
  captureYouTubePlayerFrame,
  findCaptureVideo,
  frameFromImageSource,
  freezeVideoElement,
} from '../utils/videoFrameCapture'

type Rect = { x: number; y: number; w: number; h: number }

type Props = {
  onCancel: () => void
  onCapture: (dataUrl: string) => void
}

/**
 * Whiteboard snip — freeze player / shared tab / pasted shot, crop, pin.
 * YouTube iframes block direct <video> grabs, so tab-share + paste are the
 * reliable paths in Split Notes.
 */
export function VideoFrameSnip({ onCancel, onCapture }: Props) {
  const [frameUrl, setFrameUrl] = useState<string | null>(null)
  const [natural, setNatural] = useState({ w: 0, h: 0 })
  const [mode, setMode] = useState<'loading' | 'pick' | 'crop'>('loading')
  const [hint, setHint] = useState('')
  const [drag, setDrag] = useState<Rect | null>(null)
  const [busy, setBusy] = useState(false)
  const [sharing, setSharing] = useState(false)
  const startRef = useRef<{ x: number; y: number } | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const applyFrame = useCallback(
    (frame: { dataUrl: string; width: number; height: number }) => {
      setFrameUrl(frame.dataUrl)
      setNatural({ w: frame.width, h: frame.height })
      setDrag(null)
      setMode('crop')
      setHint('Drag a box over the diagram or table, then Pin.')
    },
    [],
  )

  useEffect(() => {
    const video = findCaptureVideo()
    if (video) {
      const frozen = freezeVideoElement(video)
      if (frozen) {
        applyFrame(frozen)
        return
      }
    }
    // YouTube iframe / pop-out pad — no readable <video>
    setMode('pick')
    setHint(
      'YouTube hides the frame from the page. Capture this tab, or paste / drop a screenshot to crop.',
    )
  }, [applyFrame])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onCancel])

  const ingestBlob = async (blob: Blob) => {
    if (!blob.type.startsWith('image/')) {
      setHint('That file is not an image')
      return
    }
    try {
      const frame = await frameFromImageSource(blob)
      applyFrame(frame)
    } catch {
      setHint('Could not read that image')
    }
  }

  const shareTab = async () => {
    setSharing(true)
    setHint('Allow “This tab”, then we’ll freeze a clean player frame…')
    try {
      const frame = await captureYouTubePlayerFrame()
      applyFrame(frame)
    } catch (e) {
      const msg =
        e instanceof Error && /Permission|NotAllowed|denied/i.test(e.message)
          ? 'Tab share canceled — paste a screenshot instead (Ctrl/⌘+V).'
          : e instanceof Error
            ? e.message
            : 'Tab capture failed — paste a screenshot instead.'
      setHint(msg)
      setMode('pick')
    } finally {
      setSharing(false)
    }
  }

  const onPaste = (e: ReactClipboardEvent) => {
    const items = e.clipboardData?.items
    if (!items) return
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (file) {
          e.preventDefault()
          void ingestBlob(file)
          return
        }
      }
    }
  }

  const onDragOver = (e: ReactDragEvent) => {
    if (Array.from(e.dataTransfer.types || []).includes('Files')) {
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
    }
  }

  const onDrop = (e: ReactDragEvent) => {
    e.preventDefault()
    const file = e.dataTransfer.files?.[0]
    if (file) void ingestBlob(file)
  }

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

  const commitFull = useCallback(async () => {
    if (!frameUrl) return
    setBusy(true)
    try {
      const res = await fetch(frameUrl)
      const blob = await res.blob()
      const dataUrl = await compressNoteImage(blob, 1280, 0.82)
      onCapture(dataUrl)
    } catch {
      setHint('Could not pin that frame')
      setBusy(false)
    }
  }, [frameUrl, onCapture])

  const commit = useCallback(async () => {
    if (!frameUrl || !stageRef.current) return
    if (!drag || drag.w < 8 || drag.h < 8) {
      await commitFull()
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
      setHint('Could not crop that area')
      setBusy(false)
    }
  }, [commitFull, drag, frameUrl, natural.h, natural.w, onCapture])

  return (
    <div
      className="an-snip-layer"
      role="dialog"
      aria-label="Whiteboard snip"
      onPaste={onPaste}
    >
      <div className="an-snip-backdrop" onClick={onCancel} />
      <div
        className="an-snip-panel"
        onDragOver={onDragOver}
        onDrop={onDrop}
      >
        <header className="an-snip-head">
          <div>
            <strong>Whiteboard snip</strong>
            <p>{hint || 'Crop a diagram or table into your note.'}</p>
          </div>
          <button type="button" className="an-snip-x" onClick={onCancel}>
            ×
          </button>
        </header>

        {mode === 'loading' && (
          <p className="an-snip-loading">Freezing frame…</p>
        )}

        {mode === 'pick' && (
          <div className="an-snip-pick">
            <button
              type="button"
              className="btn primary"
              disabled={sharing}
              onClick={() => void shareTab()}
            >
              {sharing ? 'Waiting for tab…' : 'Grab clean player frame'}
            </button>
            <button
              type="button"
              className="yt-ghost-btn"
              onClick={() => fileRef.current?.click()}
            >
              Upload screenshot
            </button>
            <p className="an-snip-pick-hint">
              Or press <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>V</kbd> to paste a
              region snip from your OS.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="an-snip-file"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void ingestBlob(f)
                e.target.value = ''
              }}
            />
          </div>
        )}

        {mode === 'crop' && frameUrl && (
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
              <button
                type="button"
                className="yt-ghost-btn"
                onClick={() => {
                  setFrameUrl(null)
                  setDrag(null)
                  setMode('pick')
                  setHint(
                    'Capture this tab again, or paste / drop another screenshot.',
                  )
                }}
              >
                Retake
              </button>
              <button type="button" className="yt-ghost-btn" onClick={onCancel}>
                Cancel
              </button>
              <button
                type="button"
                className="yt-ghost-btn"
                disabled={busy}
                onClick={() => void commitFull()}
              >
                Pin full frame
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={busy || !drag || drag.w < 8 || drag.h < 8}
                onClick={() => void commit()}
              >
                {busy ? 'Pinning…' : 'Pin crop'}
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  )
}
