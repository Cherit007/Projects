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
  noteTitle,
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

export type FormulaPrompt = {
  id: string
  prompt: string
  formula: string
  noteTitle: string
}

export type ExplainPrompt = {
  id: string
  concept: string
  explanation: string
  noteTitle: string
}

/** Pull formula callouts / “Formula” sections for Formula Recall. */
export function extractFormulaPrompts(notes: VideoNoteEntry[]): FormulaPrompt[] {
  const out: FormulaPrompt[] = []
  for (const n of notes) {
    const title = noteTitle(n)
    for (const b of noteBlocks(n)) {
      if (b.type !== 'text') continue
      const text = b.text
      const re = />\s*\[!formula\]\s*\n>((?:.|\n)*?)(?=\n>\s*\[!|\n##|\n#|$)/gi
      let m: RegExpExecArray | null
      while ((m = re.exec(text))) {
        const formula = m[1]!
          .split('\n')
          .map((l) => l.replace(/^>\s?/, '').trim())
          .filter(Boolean)
          .join(' ')
        if (!formula) continue
        out.push({
          id: `${n.id}_${out.length}`,
          prompt: title || 'Write the formula',
          formula,
          noteTitle: title || 'Formula',
        })
      }
      for (const line of text.split('\n')) {
        const t = line.trim()
        if (/[=≈]/.test(t) && t.length < 120 && !t.startsWith('>')) {
          out.push({
            id: `${n.id}_eq_${out.length}`,
            prompt: 'Reproduce this formula',
            formula: t.replace(/^\*\*|\*\*$/g, ''),
            noteTitle: title || 'Formula',
          })
        }
      }
    }
  }
  // Dedupe by formula text
  const seen = new Set<string>()
  return out.filter((p) => {
    const k = p.formula.toLowerCase()
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

/** Heading + following paragraph for Explain It. */
export function extractExplainPrompts(notes: VideoNoteEntry[]): ExplainPrompt[] {
  const out: ExplainPrompt[] = []
  for (const n of notes) {
    const title = noteTitle(n)
    for (const b of noteBlocks(n)) {
      if (b.type !== 'text') continue
      const lines = b.text.split('\n')
      for (let i = 0; i < lines.length; i++) {
        const h = lines[i]!.match(/^#{1,3}\s+(.+)$/)
        if (!h) continue
        const concept = h[1]!.replace(/\*\*/g, '').trim()
        if (
          !concept ||
          /^(definition|explanation|examples?|formula|variables|shortcut)/i.test(
            concept,
          )
        )
          continue
        const body: string[] = []
        for (let j = i + 1; j < lines.length; j++) {
          if (/^#{1,3}\s+/.test(lines[j]!)) break
          const t = lines[j]!.trim()
          if (t) body.push(t.replace(/^>\s?\[!.+\]\s*/, '').replace(/^>\s?/, ''))
          if (body.join(' ').length > 280) break
        }
        if (!body.length) continue
        out.push({
          id: `${n.id}_${i}`,
          concept,
          explanation: body.join(' ').slice(0, 400),
          noteTitle: title || concept,
        })
      }
    }
  }
  return out.slice(0, 40)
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
