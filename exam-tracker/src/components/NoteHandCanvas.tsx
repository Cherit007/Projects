import { useEffect, useRef, useState } from 'react'

type Props = {
  onInsert: (dataUrl: string) => void
  onClose: () => void
}

/**
 * Freehand ink pad → JPEG data URL inserted as a note image block.
 */
export function NoteHandCanvas({ onInsert, onClose }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const [ink, setInk] = useState('#1a2e28')
  const [size, setSize] = useState(2.5)

  useEffect(() => {
    const c = canvasRef.current
    if (!c) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = Math.min(720, window.innerWidth - 48)
    const h = Math.round(w * 0.55)
    c.width = Math.round(w * dpr)
    c.height = Math.round(h * dpr)
    c.style.width = `${w}px`
    c.style.height = `${h}px`
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = '#f7f4ee'
    ctx.fillRect(0, 0, w, h)
  }, [])

  const pos = (e: React.PointerEvent) => {
    const c = canvasRef.current!
    const r = c.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  const onDown = (e: React.PointerEvent) => {
    const c = canvasRef.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    drawing.current = true
    c.setPointerCapture(e.pointerId)
    const p = pos(e)
    ctx.strokeStyle = ink
    ctx.lineWidth = size
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(p.x, p.y)
  }

  const onMove = (e: React.PointerEvent) => {
    if (!drawing.current) return
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const p = pos(e)
    ctx.lineTo(p.x, p.y)
    ctx.stroke()
  }

  const onUp = () => {
    drawing.current = false
  }

  const clear = () => {
    const c = canvasRef.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const w = c.clientWidth
    const h = c.clientHeight
    ctx.fillStyle = '#f7f4ee'
    ctx.fillRect(0, 0, w, h)
  }

  const insert = () => {
    const c = canvasRef.current
    if (!c) return
    onInsert(c.toDataURL('image/jpeg', 0.88))
  }

  return (
    <div className="an-hand" role="dialog" aria-label="Handwriting">
      <header className="an-hand-top">
        <strong>Handwriting</strong>
        <div className="an-hand-tools">
          <label>
            Ink
            <input
              type="color"
              value={ink}
              onChange={(e) => setInk(e.target.value)}
            />
          </label>
          <label>
            Size
            <input
              type="range"
              min={1}
              max={8}
              step={0.5}
              value={size}
              onChange={(e) => setSize(Number(e.target.value))}
            />
          </label>
          <button type="button" className="ghost" onClick={clear}>
            Clear
          </button>
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn primary" onClick={insert}>
            Insert
          </button>
        </div>
      </header>
      <canvas
        ref={canvasRef}
        className="an-hand-canvas"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      />
    </div>
  )
}
