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
  listCanvasBoards,
  putCanvasBoard,
} from '../utils/noteCanvasDb'
import { newNoteId } from '../utils/videoNotes'
import { showToast } from '../utils/toastBus'

const COLORS = ['#0d6b5c', '#1f7a4d', '#c47a2c', '#2a6f97', '#3d4f4a', '#9f1239']

export function NotesCanvasPage() {
  const [board, setBoard] = useState<CanvasBoard | null>(null)
  const [zoom, setZoom] = useState(1)
  const [tool, setTool] = useState<'select' | 'concept' | 'link'>('select')
  const [linkFrom, setLinkFrom] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const dragRef = useRef<{
    id: string
    ox: number
    oy: number
  } | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    document.title = 'Knowledge Canvas'
    void ensureDefaultCanvas().then(setBoard)
  }, [])

  const persist = async (next: CanvasBoard) => {
    setBoard(next)
    await putCanvasBoard(next)
  }

  const onPointerDownNode = (e: React.PointerEvent, id: string) => {
    if (tool === 'link') {
      if (!linkFrom) {
        setLinkFrom(id)
        showToast('Pick a target node')
        return
      }
      if (linkFrom === id) {
        setLinkFrom(null)
        return
      }
      if (!board) return
      const edge = {
        id: newNoteId('ce'),
        from: linkFrom,
        to: id,
      }
      void persist({
        ...board,
        edges: [...board.edges, edge],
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

  const addConcept = () => {
    if (!board) return
    const color = COLORS[board.nodes.length % COLORS.length]!
    const node: CanvasNode = {
      id: newNoteId('cn'),
      kind: 'concept',
      x: 120 + (board.nodes.length % 5) * 40,
      y: 120 + (board.nodes.length % 4) * 36,
      w: 160,
      h: 72,
      title: 'New concept',
      color,
    }
    void persist({ ...board, nodes: [...board.nodes, node] })
    setSelected(node.id)
    setTool('select')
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

  const autoArrange = () => {
    if (!board) return
    void persist({ ...board, nodes: autoArrangeNodes(board.nodes) })
  }

  const newBoard = async () => {
    const b = createEmptyBoard('New mind map')
    await putCanvasBoard(b)
    setBoard(b)
    showToast('New canvas')
  }

  const selectedNode = board?.nodes.find((n) => n.id === selected)

  return (
    <div className="np-canvas-page">
      <header className="np-canvas-bar">
        <Link to="/notes" className="ghost">
          ← Notes
        </Link>
        <strong>{board?.title ?? 'Canvas'}</strong>
        <div className="np-canvas-tools">
          <button
            type="button"
            className={tool === 'select' ? 'on' : ''}
            onClick={() => setTool('select')}
          >
            Select
          </button>
          <button type="button" onClick={addConcept}>
            + Card
          </button>
          <button
            type="button"
            className={tool === 'link' ? 'on' : ''}
            onClick={() => {
              setTool('link')
              setLinkFrom(null)
            }}
          >
            Connect
          </button>
          <button type="button" onClick={autoArrange}>
            Auto arrange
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
          <button type="button" className="ghost" onClick={() => void newBoard()}>
            New
          </button>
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

      <div
        className="np-canvas-stage"
        ref={stageRef}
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
                  stroke="rgba(13,107,92,0.45)"
                  strokeWidth="2"
                />
              )
            })}
          </svg>
          {board?.nodes.map((n) => (
            <button
              key={n.id}
              type="button"
              className={`np-canvas-node${selected === n.id ? ' on' : ''}`}
              style={{
                left: n.x,
                top: n.y,
                width: n.w,
                minHeight: n.h,
                borderColor: n.color,
                background: `${n.color}14`,
              }}
              onPointerDown={(e) => onPointerDownNode(e, n.id)}
            >
              <strong>{n.title}</strong>
              {n.href ? (
                <Link to={n.href} onClick={(ev) => ev.stopPropagation()}>
                  Open
                </Link>
              ) : null}
            </button>
          ))}
        </div>
        <div className="np-canvas-minimap" aria-hidden>
          {(board?.nodes.length ?? 0)} cards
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
            className="ghost"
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

      <p className="np-canvas-hint muted-line">
        Independent of the document editor ·{' '}
        <button
          type="button"
          className="ghost"
          onClick={() =>
            void listCanvasBoards().then((b) =>
              showToast(`${b.length} canvas board(s)`),
            )
          }
        >
          Boards
        </button>
      </p>
    </div>
  )
}
