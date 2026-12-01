/**
 * Combined AppState + IndexedDB notes backup / restore helpers.
 */

import type { AppState } from '../hooks/useProgress'
import {
  listVideoNotes,
  putVideoNotesBulk,
} from './videoNotesDb'
import {
  normalizeVideoNote,
  type VideoNoteEntry,
} from './videoNotes'

export const NOTES_BACKUP_KIND = 'exampulse-full-backup-v1' as const

export type FullBackupPayload = {
  kind: typeof NOTES_BACKUP_KIND
  exportedAt: string
  progress: AppState
  notes: VideoNoteEntry[]
}

export async function buildFullBackup(progress: AppState): Promise<FullBackupPayload> {
  const notes = (await listVideoNotes()).map(normalizeVideoNote)
  return {
    kind: NOTES_BACKUP_KIND,
    exportedAt: new Date().toISOString(),
    progress,
    notes,
  }
}

export function downloadFullBackup(payload: FullBackupPayload) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `exampulse-full-backup-${payload.exportedAt.slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
}

export function isFullBackup(raw: unknown): raw is FullBackupPayload {
  if (!raw || typeof raw !== 'object') return false
  const o = raw as Partial<FullBackupPayload>
  return (
    o.kind === NOTES_BACKUP_KIND &&
    !!o.progress &&
    typeof o.progress === 'object' &&
    Array.isArray(o.notes)
  )
}

export async function restoreNotesFromBackup(
  notes: VideoNoteEntry[],
): Promise<number> {
  const normalized = notes.map(normalizeVideoNote)
  await putVideoNotesBulk(normalized)
  return normalized.length
}
