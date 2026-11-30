import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import {
  newNoteId,
  type NoteInkStroke,
  type VideoNoteImage,
} from '../utils/videoNotes'

type Tool = 'arrow' | 'underline' | null

type Props = {
  image: VideoNoteImage
  onChange: (next: VideoNoteImage) => void
  /** Hide drawing chrome (reader mode) */
  readOnly?: boolean
}

/**
 * Screenshot with optional arrow / underline ink (drag to draw).
 */
export function NoteShotInk({ image, onChange, readOnly }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [tool, setTool] = useState<Tool>(null)
  const [draft, setDraft] = useState<{
    kind: 'arrow' | 'underline'
    x1: number
    y1: number
    x2: number
    y2: number
  } | null>(null)

  const ink = image.ink ?? []

  const toNorm = (clientX: number, clientY: number) => {
    const el = wrapRef.current
    if (!el) return { x: 0, y: 0 }
    const r = el.getBoundingClientRect()
    return {
      x: Math.min(1, Math.max(0, (clientX - r.left) / Math.max(1, r.width))),
      y: Math.min(1, Math.max(0, (clientY - r.top) / Math.max(1, r.height))),
    }
  }

  const commit = (stroke: NoteInkStroke) => {
    onChange({ ...image, ink: [...ink, stroke] })
  }

  const onPointerDown = (e: ReactPointerEvent) => {
    if (readOnly || !tool) return
    e.preventDefault()
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
    const p = toNorm(e.clientX, e.clientY)
    setDraft({ kind: tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y })
  }

  const onPointerMove = (e: ReactPointerEvent) => {
    if (!draft) return
    const p = toNorm(e.clientX, e.clientY)
    setDraft({ ...draft, x2: p.x, y2: p.y })
  }

  const onPointerUp = () => {
    if (!draft) return
    const dx = draft.x2 - draft.x1
    const dy = draft.y2 - draft.y1
    if (Math.hypot(dx, dy) > 0.02) {
      commit({
        id: newNoteId('ink'),
        kind: draft.kind,
        x1: draft.x1,
        y1: draft.y1,
        x2: draft.x2,
        y2: draft.y2,
      })
    }
    setDraft(null)
  }

  const strokes = draft
    ? [...ink, { id: 'draft', ...draft }]
    : ink

  return (
    <div className={`an-shot-ink${tool ? ` tool-${tool}` : ''}`}>
      {!readOnly && (
        <div className="an-shot-ink-tools" role="toolbar" aria-label="Ink">
          <button
            type="button"
            className={tool === 'arrow' ? 'on' : ''}
            title="Draw arrow"
            onClick={() => setTool((t) => (t === 'arrow' ? null : 'arrow'))}
          >
            →
          </button>
          <button
            type="button"
            className={tool === 'underline' ? 'on' : ''}
            title="Underline"
            onClick={() =>
              setTool((t) => (t === 'underline' ? null : 'underline'))
            }
          >
            _
          </button>
          {ink.length > 0 && (
            <button
              type="button"
              title="Clear ink"
              onClick={() => onChange({ ...image, ink: [] })}
            >
              Clear
            </button>
          )}
        </div>
      )}
      <div
        ref={wrapRef}
        className="an-shot-ink-stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <img src={image.dataUrl} alt="" draggable={false} />
        <svg className="an-shot-ink-svg" viewBox="0 0 1 1" preserveAspectRatio="none">
          {strokes.map((s) =>
            s.kind === 'underline' ? (
              <line
                key={s.id}
                className="an-ink-underline"
                x1={s.x1}
                y1={s.y1}
                x2={s.x2}
                y2={s.y2}
              />
            ) : (
              <g key={s.id} className="an-ink-arrow">
                <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />
                <polygon points={arrowHead(s.x1, s.y1, s.x2, s.y2)} />
              </g>
            ),
          )}
        </svg>
      </div>
    </div>
  )
}

function arrowHead(x1: number, y1: number, x2: number, y2: number): string {
  const angle = Math.atan2(y2 - y1, x2 - x1)
  const len = 0.035
  const spread = Math.PI / 7
  const a1 = angle + Math.PI - spread
  const a2 = angle + Math.PI + spread
  const p1 = `${x2 + Math.cos(a1) * len},${y2 + Math.sin(a1) * len}`
  const p2 = `${x2 + Math.cos(a2) * len},${y2 + Math.sin(a2) * len}`
  return `${x2},${y2} ${p1} ${p2}`
}
