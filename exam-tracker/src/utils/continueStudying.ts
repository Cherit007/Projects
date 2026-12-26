/** Unified “Continue studying” ledger across notes, PDFs, and videos. */

import { progressPct, type PdfDocMeta } from './pdfStudy'
import { listPdfDocs } from './pdfStudyDb'
import {
  isStandaloneNote,
  noteTitle,
  type VideoNoteEntry,
} from './videoNotes'
import { listVideoNotes } from './videoNotesDb'
import { normalizeVideoEntries, type VideoEntry } from './videoLibrary'

const PROGRESS_KEY = 'exam-prep-app-v2'

function loadVideoLibrary(): VideoEntry[] {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as { videoLibrary?: unknown }
    return normalizeVideoEntries(parsed.videoLibrary)
  } catch {
    return []
  }
}

export type ContinueKind = 'note' | 'pdf' | 'video'

export type ContinueStudyingItem = {
  kind: ContinueKind
  id: string
  title: string
  href: string
  /** Short progress / location line */
  detail: string
  /** Estimated minutes left to finish this item (rough) */
  minutesLeft: number | null
  /** ISO timestamp of last study touch */
  at: string
  /** 0–100 progress when known */
  pct: number | null
}

const KEY = 'exampulse-continue-studying-v1'
export const CONTINUE_STUDYING_EVENT = 'exampulse-continue-studying'

type TouchRecord = {
  kind: ContinueKind
  id: string
  title: string
  href: string
  detail?: string
  minutesLeft?: number | null
  pct?: number | null
  at: string
}

type Ledger = Partial<Record<ContinueKind, TouchRecord>>

function readLedger(): Ledger {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Ledger
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeLedger(next: Ledger): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  try {
    window.dispatchEvent(new Event(CONTINUE_STUDYING_EVENT))
  } catch {
    /* ignore */
  }
}

export function touchContinueStudying(
  input: Omit<TouchRecord, 'at'> & { at?: string },
): void {
  const at = input.at || new Date().toISOString()
  const prev = readLedger()
  prev[input.kind] = {
    kind: input.kind,
    id: input.id,
    title: input.title.slice(0, 96),
    href: input.href,
    detail: input.detail,
    minutesLeft: input.minutesLeft ?? null,
    pct: input.pct ?? null,
    at,
  }
  writeLedger(prev)
}

function relativeWhen(iso: string): string {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return ''
  const sec = Math.max(0, Math.round((Date.now() - t) / 1000))
  if (sec < 45) return 'just now'
  if (sec < 3600) return `${Math.round(sec / 60)}m ago`
  if (sec < 86400) return `${Math.round(sec / 3600)}h ago`
  const d = Math.round(sec / 86400)
  if (d < 14) return `${d}d ago`
  return iso.slice(0, 10)
}

function noteHref(note: VideoNoteEntry): string {
  return `/notes?note=${encodeURIComponent(note.id)}`
}

function noteMinutesLeft(note: VideoNoteEntry): number {
  // Rough: unfinished notes get a short continue block; empty → 10m start.
  const words = note.body?.trim()
    ? note.body.trim().split(/\s+/).length
    : 0
  if (words < 40) return 12
  if (words < 200) return 8
  return 5
}

function pdfMinutesLeft(meta: PdfDocMeta): number | null {
  const total = meta.pageCount
  if (!total || total < 1) return null
  const left = Math.max(0, total - Math.max(1, meta.lastPage))
  if (left <= 0 && progressPct(meta) >= 95) return 0
  // ~1.2 min per unread page for study PDFs
  return Math.max(1, Math.round(Math.max(left, 1) * 1.2))
}

function videoMinutesLeft(v: VideoEntry): number | null {
  if (v.durationSec == null || v.durationSec <= 0) {
    if (v.pct >= 90) return 0
    return null
  }
  const left = Math.max(0, v.durationSec - Math.max(0, v.watchedSec))
  if (left < 15 || v.pct >= 95) return 0
  return Math.max(1, Math.round(left / 60))
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}

function fromTouch(t: TouchRecord): ContinueStudyingItem {
  return {
    kind: t.kind,
    id: t.id,
    title: t.title,
    href: t.href,
    detail: t.detail || relativeWhen(t.at),
    minutesLeft: t.minutesLeft ?? null,
    at: t.at,
    pct: t.pct ?? null,
  }
}

function fromNote(note: VideoNoteEntry): ContinueStudyingItem {
  const title = noteTitle(note)
  return {
    kind: 'note',
    id: note.id,
    title,
    href: noteHref(note),
    detail: `${isStandaloneNote(note) ? 'Note' : 'Video note'} · ${relativeWhen(note.updatedAt)}`,
    minutesLeft: noteMinutesLeft(note),
    at: note.updatedAt,
    pct: null,
  }
}

function fromPdf(meta: PdfDocMeta): ContinueStudyingItem {
  const pct = progressPct(meta)
  const pageBit = meta.pageCount
    ? `p.${meta.lastPage}/${meta.pageCount}`
    : `p.${meta.lastPage}`
  return {
    kind: 'pdf',
    id: meta.id,
    title: meta.name.replace(/\.pdf$/i, '') || meta.name,
    href: `/pdf/${encodeURIComponent(meta.id)}`,
    detail: `${pageBit} · ${relativeWhen(meta.updatedAt)}`,
    minutesLeft: pdfMinutesLeft(meta),
    at: meta.updatedAt,
    pct,
  }
}

function fromVideo(v: VideoEntry): ContinueStudyingItem {
  const at = v.lastPlayedAt || v.updatedAt
  const stamp =
    v.watchedSec > 0 ? `at ${formatClock(v.watchedSec)}` : `${v.pct}%`
  return {
    kind: 'video',
    id: v.id,
    title: v.title || 'YouTube video',
    href: `/youtube?watch=${encodeURIComponent(v.id)}`,
    detail: `${stamp} · ${relativeWhen(at)}`,
    minutesLeft: videoMinutesLeft(v),
    at,
    pct: v.pct,
  }
}

function preferIncomplete(items: ContinueStudyingItem[]): ContinueStudyingItem[] {
  const open = items.filter((i) => {
    if (i.kind === 'video') return (i.pct ?? 0) < 90
    if (i.kind === 'pdf') return (i.pct ?? 0) < 95 || (i.minutesLeft ?? 1) > 0
    return true
  })
  return open.length ? open : items
}

/**
 * Build the unified continue list: one best candidate per surface,
 * ordered by most recent study activity.
 */
export async function loadContinueStudying(): Promise<ContinueStudyingItem[]> {
  const ledger = readLedger()
  const byKind = new Map<ContinueKind, ContinueStudyingItem>()

  for (const kind of ['note', 'pdf', 'video'] as ContinueKind[]) {
    const t = ledger[kind]
    if (t?.id && t.href) byKind.set(kind, fromTouch(t))
  }

  try {
    const notes = await listVideoNotes()
    const note = notes.find((n) => !n.trashedAt)
    if (note) {
      const item = fromNote(note)
      const prev = byKind.get('note')
      if (!prev || item.at >= prev.at) byKind.set('note', item)
    }
  } catch {
    /* ignore */
  }

  try {
    const docs = await listPdfDocs()
    const unfinished = docs
      .slice()
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .find((d) => progressPct(d) < 95 || (d.pageCount != null && d.lastPage < d.pageCount))
    const pick = unfinished ?? docs[0]
    if (pick) {
      const item = fromPdf(pick)
      const prev = byKind.get('pdf')
      if (!prev || item.at >= prev.at) byKind.set('pdf', item)
    }
  } catch {
    /* ignore */
  }

  try {
    const library = loadVideoLibrary()
    const candidates = library
      .slice()
      .sort((a, b) =>
        (b.lastPlayedAt || b.updatedAt).localeCompare(
          a.lastPlayedAt || a.updatedAt,
        ),
      )
    const unfinished = candidates.find((v) => v.pct < 90 && v.watchedSec > 0)
    const pick =
      unfinished ??
      candidates.find((v) => (v.lastPlayedAt || v.watchedSec > 0)) ??
      candidates[0]
    if (pick) {
      const item = fromVideo(pick)
      const prev = byKind.get('video')
      if (!prev || item.at >= prev.at) byKind.set('video', item)
    }
  } catch {
    /* ignore */
  }

  const ranked = preferIncomplete([...byKind.values()]).sort((a, b) =>
    b.at.localeCompare(a.at),
  )
  return ranked
}

export function kindLabel(kind: ContinueKind): string {
  if (kind === 'note') return 'Note'
  if (kind === 'pdf') return 'PDF'
  return 'Video'
}

export function formatMinutesLeft(m: number | null): string | null {
  if (m == null) return null
  if (m <= 0) return 'Caught up'
  if (m === 1) return '~1 min left'
  if (m < 60) return `~${m} min left`
  const h = Math.floor(m / 60)
  const r = m % 60
  return r ? `~${h}h ${r}m left` : `~${h}h left`
}
