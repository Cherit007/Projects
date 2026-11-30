import { useCallback, useEffect, useState } from 'react'
import {
  newNoteId,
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
      body: string
      libraryVideoId?: string
      timestampSec?: number
      images?: VideoNoteImage[]
    }) => {
      const now = new Date().toISOString()
      const note: VideoNoteEntry = {
        id: newNoteId(),
        videoId: input.videoId,
        libraryVideoId: input.libraryVideoId,
        section: canonicalizeVideoSection(input.section),
        body: input.body.trim(),
        timestampSec: input.timestampSec,
        images: input.images ?? [],
        createdAt: now,
        updatedAt: now,
      }
      if (!note.body && !note.images.length) {
        throw new Error('Add some text or a screenshot.')
      }
      await putVideoNote(note)
      setNotes((prev) => [note, ...prev])
      return note
    },
    [],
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
    removeNote,
    notesForVideo,
    notesForSection,
  }
}
