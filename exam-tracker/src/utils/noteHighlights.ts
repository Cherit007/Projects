/** Smart highlight categories + extraction from note markdown. */

import { noteBlocks, noteTitle, type VideoNoteEntry } from './videoNotes'
import { notePlainText } from './noteKnowledge'

export type HighlightCategory =
  | 'important'
  | 'remember'
  | 'example'
  | 'mistake'
  | 'exam'

export const HIGHLIGHT_CATEGORIES: Array<{
  id: HighlightCategory
  label: string
  color: string
}> = [
  { id: 'important', label: 'Important concept', color: '#c47a2c' },
  { id: 'remember', label: 'Must remember', color: '#0d6b5c' },
  { id: 'example', label: 'Example', color: '#2a6f97' },
  { id: 'mistake', label: 'Common mistake', color: '#9f1239' },
  { id: 'exam', label: 'Exam-specific fact', color: '#5b4db8' },
]

export type NoteHighlight = {
  id: string
  noteId: string
  noteTitle: string
  text: string
  category: HighlightCategory
  topicIds: string[]
  createdAt: string
  /** Deep link into workspace / capture */
  href: string
}

function categorizeFromCallout(kind: string): HighlightCategory | null {
  const k = kind.toLowerCase()
  if (k === 'important') return 'important'
  if (k === 'remember') return 'remember'
  if (k === 'example') return 'example'
  if (k === 'mistake') return 'mistake'
  if (k === 'tip' || k === 'formula') return 'exam'
  return null
}

/** Pull highlights from ==marks== and callout bodies. */
export function extractHighlightsFromNote(
  note: VideoNoteEntry,
  href: string,
): NoteHighlight[] {
  const out: NoteHighlight[] = []
  const title = noteTitle(note)
  const topics = note.topicIds ?? []
  const created = note.updatedAt

  for (const b of noteBlocks(note)) {
    if (b.type !== 'text') continue
    const text = b.text

    for (const m of text.matchAll(/==([^=\n]{2,280})==/g)) {
      const body = m[1]!.trim()
      if (!body) continue
      out.push({
        id: `${note.id}-mark-${out.length}`,
        noteId: note.id,
        noteTitle: title,
        text: body,
        category: 'important',
        topicIds: topics,
        createdAt: created,
        href,
      })
    }

    for (const m of text.matchAll(
      />\s*\[!(\w+)\][^\n]*\n((?:>.*\n?)*)/gi,
    )) {
      const cat = categorizeFromCallout(m[1]!)
      if (!cat) continue
      const body = m[2]!
        .split('\n')
        .map((l) => l.replace(/^>\s?/, '').trim())
        .filter(Boolean)
        .join(' ')
        .slice(0, 280)
      if (body.length < 3) continue
      out.push({
        id: `${note.id}-callout-${out.length}`,
        noteId: note.id,
        noteTitle: title,
        text: body,
        category: cat,
        topicIds: topics,
        createdAt: created,
        href,
      })
    }
  }

  // Deduplicate near-identical text
  const seen = new Set<string>()
  return out.filter((h) => {
    const k = h.text.toLowerCase().slice(0, 80)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

export function collectHighlights(
  notes: VideoNoteEntry[],
  openHref: (n: VideoNoteEntry) => string,
): NoteHighlight[] {
  const list: NoteHighlight[] = []
  for (const n of notes) {
    if (n.trashedAt || n.archived) continue
    list.push(...extractHighlightsFromNote(n, openHref(n)))
  }
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function highlightSearchBlob(h: NoteHighlight): string {
  return `${h.text} ${h.noteTitle} ${notePlainText({ id: h.noteId } as VideoNoteEntry)}`.toLowerCase()
}
