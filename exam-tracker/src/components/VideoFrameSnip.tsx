import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { compressNoteImage } from '../utils/videoNotes'
import {
  captureFrameForSnip,
  frameFromImageSource,
  type CaptureFrame,
} from '../utils/videoFrameCapture'

type Rect = { x: number; y: number; w: number; h: number }

type Props = {
  onCancel: () => void
  onCapture: (dataUrl: string) => void
  /**
   * Pre-frozen frame from the click gesture (skip allow/pick UI).
   * When omitted and `autoCapture` is true, capture starts on open.
   */
  initialFrame?: CaptureFrame | null
  /**
   * When false, do not re-prompt for tab capture (parent already tried).
   * Falls straight to paste/upload if there is no initialFrame.
   */
  autoCapture?: boolean
}

/**
 * Whiteboard snip — freeze a frame, then crop accurately on a fitted stage.
 * Prefer capturing in the click handler via `captureFrameForSnip()` so the
 * crop window opens directly (no intermediate allow/pick screen).
 */
export function VideoFrameSnip({
  onCancel,
  onCapture,
  initialFrame = null,
  autoCapture = true,
}: Props) {
  const [frameUrl, setFrameUrl] = useState<string | null>(
    initialFrame?.dataUrl ?? null,
  )
  const [natural, setNatural] = useState({
    w: initialFrame?.width ?? 0,
    h: initialFrame?.height ?? 0,
  })
  const [mode, setMode] = useState<'loading' | 'pick' | 'crop'>(() => {
    if (initialFrame) return 'crop'
    if (!autoCapture) return 'pick'
    return 'loading'
  })
  const [hint, setHint] = useState(() => {
    if (initialFrame) return 'Drag a box over the diagram or table, then Pin.'
    if (!autoCapture) {
      return 'Paste or upload a screenshot to crop.'
    }
    return 'Freezing frame…'
  })
  const [drag, setDrag] = useState<Rect | null>(null)
  const [busy, setBusy] = useState(false)
  const [fit, setFit] = useState({ w: 0, h: 0 })
  const startRef = useRef<{ x: number; y: number } | null>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const startedRef = useRef(Boolean(initialFrame) || !autoCapture)

  const applyFrame = useCallback((frame: CaptureFrame) => {
    setFrameUrl(frame.dataUrl)
    setNatural({ w: frame.width, h: frame.height })
    setDrag(null)
    setMode('crop')
    setHint('Drag a box over the diagram or table, then Pin.')
  }, [])

  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    let cancelled = false
    void (async () => {
      try {
        const frame = await captureFrameForSnip()
        if (cancelled) return
        applyFrame(frame)
      } catch (e) {
        if (cancelled) return
        const msg =
          e instanceof Error &&
          /Permission|NotAllowed|denied|Abort/i.test(e.message)
            ? 'Capture canceled — paste or upload a screenshot to crop.'
            : e instanceof Error
              ? `${e.message} — paste or upload a screenshot to crop.`
              : 'Could not freeze the player — paste or upload a screenshot.'
        setHint(msg)
        setMode('pick')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [applyFrame])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onCancel])

  useLayoutEffect(() => {
    if (mode !== 'crop' || !natural.w || !natural.h) return
    const measure = () => {
      const host = hostRef.current
      if (!host) return
      const maxW = Math.max(1, host.clientWidth)
      const maxH = Math.max(1, host.clientHeight)
      const scale = Math.min(maxW / natural.w, maxH / natural.h)
      setFit({
        w: Math.max(1, Math.round(natural.w * scale)),
        h: Math.max(1, Math.round(natural.h * scale)),
      })
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (hostRef.current) ro.observe(hostRef.current)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [mode, natural.h, natural.w, frameUrl])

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

  /** Map pointer → coordinates inside the fitted image box (0…fit). */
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
    if (!frameUrl || !stageRef.current || !imgRef.current) return
    if (!drag || drag.w < 8 || drag.h < 8) {
      await commitFull()
      return
    }
    setBusy(true)
    try {
      const stage = stageRef.current.getBoundingClientRect()
      // Stage is sized to the image (no letterbox) — scale is uniform.
      const scaleX = natural.w / Math.max(1, stage.width)
      const scaleY = natural.h / Math.max(1, stage.height)
      const sx = Math.max(0, Math.round(drag.x * scaleX))
      const sy = Math.max(0, Math.round(drag.y * scaleY))
      const sw = Math.max(
        1,
        Math.min(natural.w - sx, Math.round(drag.w * scaleX)),
      )
      const sh = Math.max(
        1,
        Math.min(natural.h - sy, Math.round(drag.h * scaleY)),
      )

      const img = imgRef.current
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
              onClick={() => {
                startedRef.current = false
                setMode('loading')
                setHint('Freezing frame…')
                void (async () => {
                  try {
                    const frame = await captureFrameForSnip()
                    applyFrame(frame)
                  } catch (e) {
                    const msg =
                      e instanceof Error &&
                      /Permission|NotAllowed|denied|Abort/i.test(e.message)
                        ? 'Capture canceled — paste or upload instead.'
                        : e instanceof Error
                          ? e.message
                          : 'Capture failed — paste or upload instead.'
                    setHint(msg)
                    setMode('pick')
                  } finally {
                    startedRef.current = true
                  }
                })()
              }}
            >
              Try video capture again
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
            <div ref={hostRef} className="an-snip-host">
              <div
                ref={stageRef}
                className="an-snip-stage"
                style={{
                  width: fit.w || undefined,
                  height: fit.h || undefined,
                }}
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
                    'Paste or upload a screenshot, or try video capture again.',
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
