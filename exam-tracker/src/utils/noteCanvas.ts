/** Visual knowledge canvas — independent of the document editor. */

import { newNoteId } from './videoNotes'

export type CanvasNodeKind = 'concept' | 'note' | 'image' | 'pdf' | 'group'

export type CanvasNode = {
  id: string
  kind: CanvasNodeKind
  x: number
  y: number
  w: number
  h: number
  title: string
  body?: string
  color: string
  /** Optional deep link */
  href?: string
  noteId?: string
  pdfDocId?: string
  pdfPage?: number
}

export type CanvasEdge = {
  id: string
  from: string
  to: string
}

export type CanvasBoard = {
  id: string
  title: string
  notebookId?: string
  nodes: CanvasNode[]
  edges: CanvasEdge[]
  updatedAt: string
  createdAt: string
}

export function createEmptyBoard(title = 'Mind map'): CanvasBoard {
  const now = new Date().toISOString()
  const center: CanvasNode = {
    id: newNoteId('cn'),
    kind: 'concept',
    x: 280,
    y: 200,
    w: 180,
    h: 72,
    title: 'Central idea',
    color: '#0d6b5c',
  }
  return {
    id: newNoteId('cv'),
    title,
    nodes: [center],
    edges: [],
    createdAt: now,
    updatedAt: now,
  }
}

export function autoArrangeNodes(nodes: CanvasNode[]): CanvasNode[] {
  if (nodes.length <= 1) return nodes
  const [hub, ...rest] = nodes
  const cx = hub?.x ?? 280
  const cy = hub?.y ?? 200
  const r = 220
  return nodes.map((n, i) => {
    if (i === 0) return { ...n, x: cx, y: cy }
    const angle = ((i - 1) / Math.max(1, rest.length)) * Math.PI * 2 - Math.PI / 2
    return {
      ...n,
      x: cx + Math.cos(angle) * r - n.w / 2 + 90,
      y: cy + Math.sin(angle) * r - n.h / 2 + 36,
    }
  })
}

export function normalizeBoard(raw: Partial<CanvasBoard> & { id: string }): CanvasBoard {
  return {
    id: raw.id,
    title: raw.title?.trim() || 'Mind map',
    notebookId: raw.notebookId,
    nodes: Array.isArray(raw.nodes) ? raw.nodes : [],
    edges: Array.isArray(raw.edges) ? raw.edges : [],
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString(),
  }
}
