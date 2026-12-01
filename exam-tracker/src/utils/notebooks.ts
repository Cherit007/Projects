/** Optional notebooks above notes — additive, standalone notes keep working. */

import { newNoteId } from './videoNotes'

export const NOTEBOOK_COLORS = [
  { id: 'teal', label: 'Teal', value: '#0d6b5c' },
  { id: 'forest', label: 'Forest', value: '#1f7a4d' },
  { id: 'amber', label: 'Amber', value: '#c47a2c' },
  { id: 'slate', label: 'Slate', value: '#3d4f4a' },
  { id: 'sky', label: 'Sky', value: '#2a6f97' },
  { id: 'rose', label: 'Rose', value: '#9f1239' },
] as const

export const NOTEBOOK_ICONS = [
  'book',
  'formula',
  'bank',
  'science',
  'cpu',
  'globe',
  'law',
  'pulse',
] as const

export type NotebookColorId = (typeof NOTEBOOK_COLORS)[number]['id']
export type NotebookIconId = (typeof NOTEBOOK_ICONS)[number]

export type NotebookChapter = {
  id: string
  title: string
  order: number
}

export type Notebook = {
  id: string
  title: string
  color: NotebookColorId
  icon: NotebookIconId
  /** Optional cover tone key (theme id) */
  cover: 'plain' | 'grid' | 'wash' | 'ruled'
  topicIds: string[]
  chapters: NotebookChapter[]
  pinned: boolean
  createdAt: string
  updatedAt: string
}

export const DEFAULT_NOTEBOOKS: Array<Omit<Notebook, 'id' | 'createdAt' | 'updatedAt'>> = [
  {
    title: 'Indian Polity',
    color: 'teal',
    icon: 'law',
    cover: 'wash',
    topicIds: [],
    chapters: [
      { id: 'ch-fr', title: 'Fundamental Rights', order: 0 },
      { id: 'ch-dp', title: 'Directive Principles', order: 1 },
    ],
    pinned: true,
  },
  {
    title: 'Quantitative Aptitude',
    color: 'amber',
    icon: 'formula',
    cover: 'grid',
    topicIds: [],
    chapters: [
      { id: 'ch-pl', title: 'Profit & Loss', order: 0 },
      { id: 'ch-si', title: 'Simple Interest', order: 1 },
    ],
    pinned: true,
  },
  {
    title: 'Banking Awareness',
    color: 'sky',
    icon: 'bank',
    cover: 'plain',
    topicIds: [],
    chapters: [],
    pinned: false,
  },
  {
    title: 'Current Affairs',
    color: 'rose',
    icon: 'globe',
    cover: 'ruled',
    topicIds: [],
    chapters: [],
    pinned: false,
  },
]

export function notebookColor(id: NotebookColorId | string): string {
  return NOTEBOOK_COLORS.find((c) => c.id === id)?.value ?? '#0d6b5c'
}

export function createNotebook(
  partial?: Partial<Notebook> & { title?: string },
): Notebook {
  const now = new Date().toISOString()
  return {
    id: newNoteId('nb'),
    title: partial?.title?.trim() || 'Untitled notebook',
    color: partial?.color ?? 'teal',
    icon: partial?.icon ?? 'book',
    cover: partial?.cover ?? 'plain',
    topicIds: partial?.topicIds ?? [],
    chapters: partial?.chapters ?? [],
    pinned: !!partial?.pinned,
    createdAt: now,
    updatedAt: now,
  }
}

export function normalizeNotebook(raw: Partial<Notebook> & { id: string }): Notebook {
  return {
    id: raw.id,
    title: raw.title?.trim() || 'Untitled notebook',
    color: (NOTEBOOK_COLORS.some((c) => c.id === raw.color)
      ? raw.color
      : 'teal') as NotebookColorId,
    icon: (NOTEBOOK_ICONS.includes(raw.icon as NotebookIconId)
      ? raw.icon
      : 'book') as NotebookIconId,
    cover:
      raw.cover === 'grid' ||
      raw.cover === 'wash' ||
      raw.cover === 'ruled'
        ? raw.cover
        : 'plain',
    topicIds: Array.isArray(raw.topicIds) ? raw.topicIds.filter(Boolean) : [],
    chapters: Array.isArray(raw.chapters)
      ? raw.chapters.map((c, i) => ({
          id: c.id || newNoteId('ch'),
          title: c.title || `Chapter ${i + 1}`,
          order: typeof c.order === 'number' ? c.order : i,
        }))
      : [],
    pinned: !!raw.pinned,
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString(),
  }
}
