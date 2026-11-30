import { useCallback, useEffect, useState } from 'react'
import {
  blocksHaveContent,
  blocksToBody,
  blocksToImages,
  newNoteId,
  type VideoNoteBlock,
  type VideoNoteEntry,
  type VideoNoteImage,
} from '../utils/videoNotes'
import {
  deleteVideoNote,
  listVideoNotes,
  putVideoNote,
} from '../utils/videoNotesDb'
import { canonicalizeVideoSection } from '../utils/videoLibrary'

export function useVideoNotes() {
  const [notes, setNotes] = useState<VideoNoteEntry[]>([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    const rows = await listVideoNotes()
    setNotes(rows)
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
    }) => {
      const now = new Date().toISOString()
      const blocks = input.blocks
      const body = blocks ? blocksToBody(blocks) : (input.body ?? '').trim()
      const images = blocks ? blocksToImages(blocks) : (input.images ?? [])
      if (blocks ? !blocksHaveContent(blocks) : !body && !images.length) {
        throw new Error('Add some text or a screenshot.')
      }
      const topicIds = input.topicIds?.length
        ? [...new Set(input.topicIds.filter(Boolean))].slice(0, 5)
        : undefined
      const note: VideoNoteEntry = {
        id: newNoteId(),
        videoId: input.videoId,
        libraryVideoId: input.libraryVideoId,
        section: canonicalizeVideoSection(input.section),
        body,
        timestampSec: input.timestampSec,
        images,
        blocks: blocks ?? undefined,
        topicIds,
        fontPreset: input.fontPreset,
        createdAt: now,
        updatedAt: now,
      }
      await putVideoNote(note)
      setNotes((prev) => [note, ...prev])
      return note
    },
    [],
  )

  const updateNote = useCallback(
    async (
      id: string,
      patch: {
        body?: string
        images?: VideoNoteImage[]
        blocks?: VideoNoteBlock[]
        timestampSec?: number
        section?: string
        topicIds?: string[]
        fontPreset?: VideoNoteEntry['fontPreset']
      },
    ) => {
      const existing = notes.find((n) => n.id === id)
      if (!existing) throw new Error('Note not found')
      const blocks = patch.blocks
      const topicIds =
        patch.topicIds !== undefined
          ? patch.topicIds.length
            ? [...new Set(patch.topicIds.filter(Boolean))].slice(0, 5)
            : undefined
          : existing.topicIds
      const next: VideoNoteEntry = {
        ...existing,
        ...patch,
        body: blocks ? blocksToBody(blocks) : (patch.body ?? existing.body),
        images: blocks
          ? blocksToImages(blocks)
          : (patch.images ?? existing.images),
        blocks: blocks ?? patch.blocks ?? existing.blocks,
        topicIds,
        fontPreset:
          patch.fontPreset !== undefined
            ? patch.fontPreset
            : existing.fontPreset,
        section: patch.section
          ? canonicalizeVideoSection(patch.section)
          : existing.section,
        updatedAt: new Date().toISOString(),
      }
      if (
        next.blocks
          ? !blocksHaveContent(next.blocks)
          : !next.body.trim() && !next.images.length
      ) {
        throw new Error('Add some text or a screenshot.')
      }
      await putVideoNote(next)
      setNotes((prev) => prev.map((n) => (n.id === id ? next : n)))
      return next
    },
    [notes],
  )

  const removeNote = useCallback(async (id: string) => {
    await deleteVideoNote(id)
    setNotes((prev) => prev.filter((n) => n.id !== id))
  }, [])

  const notesForVideo = useCallback(
    (videoId: string) => notes.filter((n) => n.videoId === videoId),
    [notes],
  )

  const notesForSection = useCallback(
    (section: string) => {
      const sec = canonicalizeVideoSection(section)
      return notes.filter((n) => canonicalizeVideoSection(n.section) === sec)
    },
    [notes],
  )

  return {
    ready,
    error,
    notes,
    refresh,
    addNote,
    updateNote,
    removeNote,
    notesForVideo,
    notesForSection,
  }
}
