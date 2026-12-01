import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  autoArrangeNodes,
  createEmptyBoard,
  type CanvasBoard,
  type CanvasNode,
} from '../utils/noteCanvas'
import {
  ensureDefaultCanvas,
  putCanvasBoard,
} from '../utils/noteCanvasDb'
import { newNoteId } from '../utils/videoNotes'
import { showToast } from '../utils/toastBus'

const COLORS = ['#0d6b5c', '#1f7a4d', '#c47a2c', '#2a6f97', '#3d4f4a', '#9f1239']

type Tool = 'select' | 'concept' | 'note' | 'link' | 'image'

export function NotesCanvasPage() {
  const [board, setBoard] = useState<CanvasBoard | null>(null)
  const [zoom, setZoom] = useState(1)
  const [tool, setTool] = useState<Tool>('select')
  const [linkFrom, setLinkFrom] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const dragRef = useRef<{
    id: string
    ox: number
    oy: number
  } | null>(null)

  useEffect(() => {
    document.title = 'Knowledge Canvas'
    void ensureDefaultCanvas().then(setBoard)
  }, [])

  const persist = async (next: CanvasBoard) => {
    setBoard(next)
    await putCanvasBoard(next)
  }

  const addNode = (kind: CanvasNode['kind'], title: string) => {
    if (!board) return
    const color = COLORS[board.nodes.length % COLORS.length]!
    const node: CanvasNode = {
      id: newNoteId('cn'),
      kind,
      x: 140 + (board.nodes.length % 5) * 36,
      y: 140 + (board.nodes.length % 4) * 32,
      w: kind === 'group' ? 220 : 168,
      h: 74,
      title,
      color,
    }
    void persist({ ...board, nodes: [...board.nodes, node] })
    setSelected(node.id)
    setTool('select')
  }

  const onPointerDownNode = (e: React.PointerEvent, id: string) => {
    if (tool === 'link') {
      if (!linkFrom) {
        setLinkFrom(id)
        showToast('Pick a target card')
        return
      }
      if (linkFrom === id) {
        setLinkFrom(null)
        return
      }
      if (!board) return
      void persist({
        ...board,
        edges: [...board.edges, { id: newNoteId('ce'), from: linkFrom, to: id }],
      })
      setLinkFrom(null)
      setTool('select')
      return
    }
    if (tool !== 'select') return
    const node = board?.nodes.find((n) => n.id === id)
    if (!node) return
    setSelected(id)
    dragRef.current = {
      id,
      ox: e.clientX / zoom - node.x,
      oy: e.clientY / zoom - node.y,
    }
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current || !board) return
    const { id, ox, oy } = dragRef.current
    const x = e.clientX / zoom - ox
    const y = e.clientY / zoom - oy
    setBoard({
      ...board,
      nodes: board.nodes.map((n) => (n.id === id ? { ...n, x, y } : n)),
    })
  }

  const onPointerUp = () => {
    if (!dragRef.current || !board) return
    dragRef.current = null
    void putCanvasBoard(board)
  }

  const renameSelected = (title: string) => {
    if (!board || !selected) return
    void persist({
      ...board,
      nodes: board.nodes.map((n) =>
        n.id === selected ? { ...n, title } : n,
      ),
    })
  }

  const selectedNode = board?.nodes.find((n) => n.id === selected)

  return (
    <div className="np-canvas-page np-canvas-page--ref">
      <header className="np-canvas-bar">
        <div className="np-canvas-bar-left">
          <Link to="/notes" className="np-text-btn">
            ← Notes
          </Link>
          <strong>{board?.title ?? 'Mind map'}</strong>
        </div>
        <div className="np-canvas-tools">
          <button type="button" onClick={() => board && void persist({ ...board, nodes: autoArrangeNodes(board.nodes) })}>
            Auto Arrange
          </button>
          <label className="np-zoom">
            {Math.round(zoom * 100)}%
            <input
              type="range"
              min={0.6}
              max={1.4}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
            />
          </label>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              if (board) void putCanvasBoard(board).then(() => showToast('Saved'))
            }}
          >
            Save
          </button>
        </div>
      </header>

      <div className="np-canvas-body">
        <aside className="np-canvas-rail" aria-label="Canvas tools">
          {(
            [
              ['select', '↖', 'Select'],
              ['concept', 'T', 'Text card'],
              ['note', '▦', 'Note ref'],
              ['image', '▣', 'Image card'],
              ['link', '⟷', 'Connect'],
            ] as const
          ).map(([id, glyph, label]) => (
            <button
              key={id}
              type="button"
              title={label}
              className={tool === id ? 'on' : ''}
              onClick={() => {
                if (id === 'concept') addNode('concept', 'New concept')
                else if (id === 'note') addNode('note', 'Note reference')
                else if (id === 'image') addNode('image', 'Image / figure')
                else {
                  setTool(id)
                  setLinkFrom(null)
                }
              }}
            >
              <span aria-hidden>{glyph}</span>
            </button>
          ))}
          <button
            type="button"
            title="New board"
            onClick={() => {
              const b = createEmptyBoard('New mind map')
              void putCanvasBoard(b).then(() => {
                setBoard(b)
                showToast('New canvas')
              })
            }}
          >
            <span aria-hidden>+</span>
          </button>
        </aside>

        <div
          className="np-canvas-stage"
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        >
          <div
            className="np-canvas-world"
            style={{ transform: `scale(${zoom})`, transformOrigin: '0 0' }}
          >
            <svg className="np-canvas-edges" aria-hidden>
              {board?.edges.map((e) => {
                const a = board.nodes.find((n) => n.id === e.from)
                const b = board.nodes.find((n) => n.id === e.to)
                if (!a || !b) return null
                const x1 = a.x + a.w / 2
                const y1 = a.y + a.h / 2
                const x2 = b.x + b.w / 2
                const y2 = b.y + b.h / 2
                const mx = (x1 + x2) / 2
                return (
                  <path
                    key={e.id}
                    d={`M ${x1} ${y1} Q ${mx} ${y1} ${x2} ${y2}`}
                    fill="none"
                    stroke="rgba(13,107,92,0.4)"
                    strokeWidth="2.25"
                  />
                )
              })}
            </svg>
            {board?.nodes.map((n) => (
              <button
                key={n.id}
                type="button"
                className={`np-canvas-node${selected === n.id ? ' on' : ''}${n.kind === 'concept' && n.title.toLowerCase().includes('polity') ? ' hub' : ''}`}
                style={{
                  left: n.x,
                  top: n.y,
                  width: n.w,
                  minHeight: n.h,
                  borderColor: n.color,
                  background: n.kind === 'concept' ? n.color : `${n.color}18`,
                  color: n.kind === 'concept' ? '#fff' : undefined,
                }}
                onPointerDown={(e) => onPointerDownNode(e, n.id)}
              >
                <strong>{n.title}</strong>
                <em>{n.kind}</em>
              </button>
            ))}
          </div>
          <div className="np-canvas-minimap" aria-hidden>
            <div className="np-mini-dots">
              {board?.nodes.slice(0, 8).map((n) => (
                <i
                  key={n.id}
                  style={{
                    left: `${(n.x / 12)}%`,
                    top: `${(n.y / 9)}%`,
                    background: n.color,
                  }}
                />
              ))}
            </div>
            <span>{board?.nodes.length ?? 0} cards</span>
          </div>
        </div>
      </div>

      {selectedNode && (
        <aside className="np-canvas-inspector">
          <label>
            Title
            <input
              value={selectedNode.title}
              onChange={(e) => renameSelected(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="np-text-btn"
            onClick={() => {
              if (!board || !selected) return
              void persist({
                ...board,
                nodes: board.nodes.filter((n) => n.id !== selected),
                edges: board.edges.filter(
                  (e) => e.from !== selected && e.to !== selected,
                ),
              })
              setSelected(null)
            }}
          >
            Delete card
          </button>
        </aside>
      )}
    </div>
  )
}
