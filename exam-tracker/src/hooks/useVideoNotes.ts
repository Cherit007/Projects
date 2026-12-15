import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { onCloudReconciled } from '../lib/cloudEvents'
import {
  reviewCard,
  scheduleFirstReview,
  todayIso,
} from '../utils/spacedRepetition'
import { templateForKind } from '../utils/noteTemplates'
import {
  blocksHaveContent,
  blocksToBody,
  blocksToImages,
  emptyDraftBlocks,
  emptyTextBlock,
  isStandaloneNote,
  newNoteId,
  normalizeVideoNote,
  NOTE_SCHEMA_VERSION,
  STANDALONE_NOTE_VIDEO_ID,
  type NoteKind,
  type NoteRecallAttempt,
  type VideoNoteBlock,
  type VideoNoteEntry,
  type VideoNoteImage,
} from '../utils/videoNotes'
import {
  deleteVideoNote,
  getVideoNote,
  listVideoNotes,
  putVideoNote,
  putVideoNotesBulk,
} from '../utils/videoNotesDb'
import { canonicalizeVideoSection } from '../utils/videoLibrary'
import { duplicateNoteContent } from '../utils/noteKnowledge'
import { mergeNoteBlocks } from '../utils/noteExtras'
import {
  scheduleNotesCloudDelete,
  scheduleNotesCloudSave,
} from '../utils/notesCloudSync'

export function useVideoNotes() {
  const { user, syncing } = useAuth()
  const [notes, setNotes] = useState<VideoNoteEntry[]>([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    const rows = await listVideoNotes()
    setNotes(rows.map(normalizeVideoNote))
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        await refresh()
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Failed to load notes')
        }
      } finally {
        if (!cancelled) setReady(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [refresh])

  // Login / Sync writes cloud notes into IDB — re-read so the other device shows them.
  useEffect(() => {
    return onCloudReconciled(() => {
      void refresh().catch(() => {
        /* keep existing rows */
      })
    })
  }, [refresh])

  // When Sync finishes (or user signs in), always re-read IDB even if the
  // reconcile event fired before this hook subscribed.
  useEffect(() => {
    if (!user || syncing) return
    void refresh().catch(() => undefined)
  }, [user, syncing, refresh])

  const addNote = useCallback(
    async (input: {
      videoId: string
      section: string
      body?: string
      libraryVideoId?: string
      timestampSec?: number
      images?: VideoNoteImage[]
      blocks?: VideoNoteBlock[]
      topicIds?: string[]
      fontPreset?: VideoNoteEntry['fontPreset']
      kind?: NoteKind
      starred?: boolean
      titleOverride?: string
      sourceRefs?: VideoNoteEntry['sourceRefs']
      linkedNoteIds?: string[]
      notebookId?: string | null
      chapterId?: string | null
      marginNotes?: VideoNoteEntry['marginNotes']
    }) => {
      const now = new Date().toISOString()
      const blocks = input.blocks
      const body = blocks ? blocksToBody(blocks) : (input.body ?? '').trim()
      const images = blocks ? blocksToImages(blocks) : (input.images ?? [])
      const kind = input.kind ?? 'blank'
      const empty = blocks
        ? !blocksHaveContent(blocks)
        : !body && !images.length
      // Blank sheets may start empty; other kinds still need content
      if (empty && kind !== 'blank') {
        throw new Error('Add some text or a screenshot.')
      }
      const topicIds = input.topicIds?.length
        ? [...new Set(input.topicIds.filter(Boolean))].slice(0, 8)
        : undefined
      const note = normalizeVideoNote({
        id: newNoteId(),
        videoId: input.videoId || STANDALONE_NOTE_VIDEO_ID,
        libraryVideoId: input.libraryVideoId,
        section: canonicalizeVideoSection(input.section || 'Notes'),
        body,
        timestampSec: input.timestampSec,
        images,
        blocks: blocks ?? undefined,
        topicIds,
        fontPreset: input.fontPreset,
        createdAt: now,
        updatedAt: now,
        schemaVersion: NOTE_SCHEMA_VERSION,
        kind,
        starred: !!input.starred,
        titleOverride: input.titleOverride,
        sourceRefs: input.sourceRefs,
        linkedNoteIds: input.linkedNoteIds,
        notebookId: input.notebookId,
        chapterId: input.chapterId,
        marginNotes: input.marginNotes,
      })
      await putVideoNote(note)
      setNotes((prev) => [note, ...prev])
      scheduleNotesCloudSave(note)
      return note
    },
    [],
  )

  const createFromTemplate = useCallback(
    async (
      kind: NoteKind,
      opts?: { topicIds?: string[]; section?: string; notebookId?: string },
    ) => {
      const tpl = templateForKind(kind)
      // Blank notes stay truly empty — seeding "# Untitled\n\n" made a tall H2 + gaps
      const body = tpl.body.trim()
      const blocks = body ? [emptyTextBlock(body)] : emptyDraftBlocks()
      return addNote({
        videoId: STANDALONE_NOTE_VIDEO_ID,
        section: opts?.section || 'Notes',
        blocks,
        kind,
        topicIds: opts?.topicIds,
        notebookId: opts?.notebookId,
      })
    },
    [addNote],
  )

  const updateNote = useCallback(
    async (
      id: string,
      patch: Partial<
        Pick<
          VideoNoteEntry,
          | 'body'
          | 'images'
          | 'blocks'
          | 'timestampSec'
          | 'section'
          | 'topicIds'
          | 'fontPreset'
          | 'kind'
          | 'starred'
          | 'pinned'
          | 'tags'
          | 'archived'
          | 'trashedAt'
          | 'lastViewedAt'
          | 'titleOverride'
          | 'linkedNoteIds'
          | 'sourceRefs'
          | 'revision'
          | 'recallHistory'
          | 'videoId'
          | 'libraryVideoId'
          | 'notebookId'
          | 'chapterId'
          | 'studySessions'
          | 'marginNotes'
        >
      >,
    ) => {
      // Read-modify-write from IDB so parallel topic/content saves don't
      // clobber each other via a stale React closure.
      const existing =
        (await getVideoNote(id)) ?? notes.find((n) => n.id === id)
      if (!existing) throw new Error('Note not found')
      const blocks = patch.blocks
      const topicIds =
        patch.topicIds !== undefined
          ? patch.topicIds.length
            ? [...new Set(patch.topicIds.filter(Boolean))].slice(0, 8)
            : undefined
          : existing.topicIds
      const next = normalizeVideoNote({
        ...existing,
        ...patch,
        body: blocks ? blocksToBody(blocks) : (patch.body ?? existing.body),
        images: blocks
          ? blocksToImages(blocks)
          : (patch.images ?? existing.images),
        // Preserve Appwrite paths from IDB when patch only changes text
        blocks: blocks
          ? blocks.map((b) => {
              if (b.type !== 'image') return b
              const prev = (existing.blocks ?? [])
                .concat()
                .find(
                  (x) =>
                    x.type === 'image' && x.image.id === b.image.id,
                )
              const prevImg =
                prev && prev.type === 'image'
                  ? prev.image
                  : existing.images.find((i) => i.id === b.image.id)
              return {
                ...b,
                image: {
                  ...b.image,
                  storagePath: b.image.storagePath || prevImg?.storagePath,
                },
              }
            })
          : (patch.blocks ?? existing.blocks),
        topicIds,
        fontPreset:
          patch.fontPreset !== undefined
            ? patch.fontPreset
            : existing.fontPreset,
        section: patch.section
          ? canonicalizeVideoSection(patch.section)
          : existing.section,
        schemaVersion: NOTE_SCHEMA_VERSION,
        updatedAt: new Date().toISOString(),
      })
      // Soft-deleted / archived may be empty; allow meta-only updates
      const contentCheck =
        patch.trashedAt !== undefined ||
        patch.archived !== undefined ||
        patch.starred !== undefined ||
        patch.revision !== undefined ||
        patch.recallHistory !== undefined ||
        patch.lastViewedAt !== undefined ||
        patch.linkedNoteIds !== undefined
      if (
        !contentCheck &&
        next.kind !== 'blank' &&
        (next.blocks
          ? !blocksHaveContent(next.blocks)
          : !next.body.trim() && !next.images.length)
      ) {
        throw new Error('Add some text or a screenshot.')
      }
      await putVideoNote(next)
      setNotes((prev) => prev.map((n) => (n.id === id ? next : n)))
      scheduleNotesCloudSave(next)
      return next
    },
    [notes],
  )

  const removeNote = useCallback(async (id: string) => {
    await deleteVideoNote(id)
    setNotes((prev) => prev.filter((n) => n.id !== id))
    scheduleNotesCloudDelete(id)
  }, [])

  const trashNote = useCallback(
    async (id: string) => updateNote(id, { trashedAt: new Date().toISOString() }),
    [updateNote],
  )

  const restoreNote = useCallback(
    async (id: string) =>
      updateNote(id, { trashedAt: null, archived: false }),
    [updateNote],
  )

  const archiveNote = useCallback(
    async (id: string, archived = true) => updateNote(id, { archived }),
    [updateNote],
  )

  const toggleStar = useCallback(
    async (id: string) => {
      const n = notes.find((x) => x.id === id)
      if (!n) return
      return updateNote(id, { starred: !n.starred })
    },
    [notes, updateNote],
  )

  const togglePin = useCallback(
    async (id: string) => {
      const n = notes.find((x) => x.id === id)
      if (!n) return
      return updateNote(id, { pinned: !n.pinned })
    },
    [notes, updateNote],
  )

  const markViewed = useCallback(
    async (id: string) =>
      updateNote(id, { lastViewedAt: new Date().toISOString() }),
    [updateNote],
  )

  const duplicateNote = useCallback(
    async (id: string) => {
      const existing = notes.find((n) => n.id === id)
      if (!existing) throw new Error('Note not found')
      const { blocks } = duplicateNoteContent(existing)
      return addNote({
        videoId: existing.videoId || STANDALONE_NOTE_VIDEO_ID,
        section: existing.section,
        libraryVideoId: existing.libraryVideoId,
        blocks,
        topicIds: existing.topicIds,
        fontPreset: existing.fontPreset,
        kind: existing.kind ?? 'blank',
        titleOverride: existing.titleOverride
          ? `${existing.titleOverride} (copy)`
          : undefined,
      })
    },
    [notes, addNote],
  )

  const scheduleNoteRevision = useCallback(
    async (id: string) => {
      const n = notes.find((x) => x.id === id)
      if (!n) return
      const card = scheduleFirstReview(id)
      return updateNote(id, {
        revision: {
          due: card.due,
          interval: card.interval,
          ease: card.ease,
          reps: card.reps,
        },
      })
    },
    [notes, updateNote],
  )

  const reviewNoteRevision = useCallback(
    async (id: string, quality: 0 | 1 | 2) => {
      const n = notes.find((x) => x.id === id)
      if (!n) return
      const base = n.revision
        ? {
            topicId: id,
            due: n.revision.due,
            interval: n.revision.interval,
            ease: n.revision.ease,
            reps: n.revision.reps,
          }
        : scheduleFirstReview(id)
      // Map partial (2) → soft fail quality 0 with gentler interval via reviewCard(0)
      const q: 0 | 1 = quality === 1 ? 1 : 0
      const next = reviewCard(base, q, todayIso())
      // Partial: bump due by 1 day even on "forgot" path if quality was 2
      const revision =
        quality === 2
          ? { ...next, due: todayIso(), interval: Math.max(1, next.interval) }
          : {
              due: next.due,
              interval: next.interval,
              ease: next.ease,
              reps: next.reps,
            }
      const attempt: NoteRecallAttempt = {
        id: newNoteId('rec'),
        at: new Date().toISOString(),
        mode: 'revision',
        result:
          quality === 1 ? 'remembered' : quality === 2 ? 'partial' : 'forgot',
      }
      return updateNote(id, {
        revision,
        recallHistory: [attempt, ...(n.recallHistory ?? [])].slice(0, 40),
      })
    },
    [notes, updateNote],
  )

  const purgeTrash = useCallback(async () => {
    const doomed = notes.filter((n) => n.trashedAt)
    for (const n of doomed) {
      await deleteVideoNote(n.id)
      scheduleNotesCloudDelete(n.id)
    }
    setNotes((prev) => prev.filter((n) => !n.trashedAt))
  }, [notes])

  /** Merge `fromId` into `intoId`, then trash the source. */
  const mergeNotes = useCallback(
    async (intoId: string, fromId: string) => {
      const into = notes.find((n) => n.id === intoId)
      const from = notes.find((n) => n.id === fromId)
      if (!into || !from) throw new Error('Note not found')
      const blocks = mergeNoteBlocks(into, from)
      const topicIds = [
        ...new Set([...(into.topicIds ?? []), ...(from.topicIds ?? [])]),
      ].slice(0, 8)
      const linkedNoteIds = [
        ...new Set([
          ...(into.linkedNoteIds ?? []),
          ...(from.linkedNoteIds ?? []),
          fromId,
        ]),
      ].slice(0, 40)
      const next = await updateNote(intoId, { blocks, topicIds, linkedNoteIds })
      await trashNote(fromId)
      return next
    },
    [notes, updateNote, trashNote],
  )

  const exportNotesJson = useCallback(() => {
    const blob = new Blob(
      [JSON.stringify({ version: NOTE_SCHEMA_VERSION, notes }, null, 2)],
      { type: 'application/json' },
    )
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'exampulse-notes-backup.json'
    a.click()
    URL.revokeObjectURL(url)
  }, [notes])

  const importNotesJson = useCallback(
    async (payload: unknown) => {
      const rows = Array.isArray(payload)
        ? payload
        : payload &&
            typeof payload === 'object' &&
            Array.isArray((payload as { notes?: unknown }).notes)
          ? ((payload as { notes: VideoNoteEntry[] }).notes)
          : null
      if (!rows?.length) throw new Error('No notes in that file')
      const normalized = rows.map((r) =>
        normalizeVideoNote({
          ...r,
          id: typeof r.id === 'string' ? r.id : newNoteId(),
        } as VideoNoteEntry),
      )
      await putVideoNotesBulk(normalized)
      scheduleNotesCloudSave()
      await refresh()
      return normalized.length
    },
    [refresh],
  )

  const notesForVideo = useCallback(
    (videoId: string) =>
      notes.filter(
        (n) => n.videoId === videoId && !n.trashedAt && !n.archived,
      ),
    [notes],
  )

  const notesForSection = useCallback(
    (section: string) => {
      const sec = canonicalizeVideoSection(section)
      return notes.filter(
        (n) =>
          canonicalizeVideoSection(n.section) === sec &&
          !n.trashedAt &&
          !n.archived,
      )
    },
    [notes],
  )

  return {
    ready,
    error,
    notes,
    refresh,
    addNote,
    createFromTemplate,
    updateNote,
    removeNote,
    trashNote,
    restoreNote,
    archiveNote,
    toggleStar,
    togglePin,
    markViewed,
    duplicateNote,
    scheduleNoteRevision,
    reviewNoteRevision,
    purgeTrash,
    mergeNotes,
    exportNotesJson,
    importNotesJson,
    notesForVideo,
    notesForSection,
    isStandaloneNote,
  }
}
