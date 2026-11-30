/**
 * Extra study helpers: answer check, key terms, match pairs, timestamps.
 */

import {
  extractClozesFromBlocks,
  extractClozesFromNote,
  type ClozeItem,
} from './noteStudy'
import {
  noteBlocks,
  parseNoteTime,
  type VideoNoteEntry,
} from './videoNotes'

export type KeyTerm = {
  term: string
  kind: 'cloze' | 'bold'
  context?: string
}

export type NoteStamp = {
  sec: number
  label: string
  noteId: string
  noteTitle: string
}

/** Normalize for loose typed-answer grading. */
export function normalizeStudyAnswer(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** True if typed roughly matches the cloze answer. */
export function typedAnswerOk(typed: string, answer: string): boolean {
  const a = normalizeStudyAnswer(typed)
  const b = normalizeStudyAnswer(answer)
  if (!a || !b) return false
  if (a === b) return true
  // Allow short abbreviations when the answer starts with typed text
  if (a.length >= 3 && (b.startsWith(a) || a.startsWith(b))) return true
  // Multi-word: all typed words appear in answer
  const aw = a.split(' ')
  const bw = new Set(b.split(' '))
  if (aw.length >= 2 && aw.every((w) => bw.has(w))) return true
  return false
}

/** Bold + cloze terms for a quick glossary / Cornell cue sheet. */
export function extractKeyTermsFromText(text: string): KeyTerm[] {
  const out: KeyTerm[] = []
  const seen = new Set<string>()
  const add = (term: string, kind: KeyTerm['kind'], context?: string) => {
    const t = term.trim()
    if (!t || t.length > 80) return
    const k = t.toLowerCase()
    if (seen.has(k)) return
    seen.add(k)
    out.push({ term: t, kind, context })
  }

  for (const m of text.matchAll(/==([^=]+)==/g)) {
    add(m[1], 'cloze')
  }
  for (const m of text.matchAll(/\*\*([^*]+)\*\*/g)) {
    add(m[1], 'bold')
  }
  return out
}

export function extractKeyTermsFromNotes(notes: VideoNoteEntry[]): KeyTerm[] {
  const out: KeyTerm[] = []
  const seen = new Set<string>()
  for (const n of notes) {
    for (const b of noteBlocks(n)) {
      if (b.type !== 'text') continue
      for (const t of extractKeyTermsFromText(b.text)) {
        const k = t.term.toLowerCase()
        if (seen.has(k)) continue
        seen.add(k)
        out.push(t)
      }
    }
  }
  return out
}

const STAMP_RE = /▶\s*(\d{1,2}:\d{2}(?::\d{2})?)/g

/** Collect ▶ timestamps from note text + top-level note time. */
export function extractNoteStamps(
  notes: VideoNoteEntry[],
  titleOf: (n: VideoNoteEntry) => string,
): NoteStamp[] {
  const out: NoteStamp[] = []
  const seen = new Set<string>()
  for (const n of notes) {
    if (n.timestampSec != null && n.timestampSec >= 0) {
      const key = `${n.id}:${n.timestampSec}`
      if (!seen.has(key)) {
        seen.add(key)
        out.push({
          sec: n.timestampSec,
          label: formatSec(n.timestampSec),
          noteId: n.id,
          noteTitle: titleOf(n),
        })
      }
    }
    for (const b of noteBlocks(n)) {
      if (b.type !== 'text') continue
      for (const m of b.text.matchAll(STAMP_RE)) {
        const sec = parseNoteTime(m[1])
        if (sec == null) continue
        const key = `${n.id}:${sec}`
        if (seen.has(key)) continue
        seen.add(key)
        out.push({
          sec,
          label: m[1],
          noteId: n.id,
          noteTitle: titleOf(n),
        })
      }
    }
  }
  return out.sort((a, b) => a.sec - b.sec)
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
  }
  return `${m}:${String(r).padStart(2, '0')}`
}

export function clozeDeckFromNotes(notes: VideoNoteEntry[]): ClozeItem[] {
  const out: ClozeItem[] = []
  const seen = new Set<string>()
  for (const n of notes) {
    for (const c of extractClozesFromNote(n)) {
      const k = `${c.stem}::${c.answer}`.toLowerCase()
      if (seen.has(k)) continue
      seen.add(k)
      out.push(c)
    }
  }
  return out
}

export function clozeDeckFromBlocks(
  ...blockLists: ReturnType<typeof noteBlocks>[]
): ClozeItem[] {
  const out: ClozeItem[] = []
  const seen = new Set<string>()
  for (const blocks of blockLists) {
    for (const c of extractClozesFromBlocks(blocks)) {
      const k = `${c.stem}::${c.answer}`.toLowerCase()
      if (seen.has(k)) continue
      seen.add(k)
      out.push(c)
    }
  }
  return out
}

export function shuffleInPlace<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
