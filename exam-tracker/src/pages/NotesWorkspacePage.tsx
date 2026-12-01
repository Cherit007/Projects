import { useEffect, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { VideoNotesPad } from '../components/VideoNotesPad'
import { useVideoNotes } from '../hooks/useVideoNotes'
import {
  STANDALONE_NOTE_VIDEO_ID,
} from '../utils/videoNotes'
import { relatedNotes } from '../utils/noteKnowledge'
import { noteTitle } from '../utils/videoNotes'

/**
 * Standalone notes workspace — same pad as YouTube capture, without a video.
 * Deep link: /notes/workspace?note=NOTE_ID
 */
export function NotesWorkspacePage() {
  const [params] = useSearchParams()
  const noteId = params.get('note')
  const {
    ready,
    notes,
    notesForVideo,
    addNote,
    updateNote,
    removeNote,
    markViewed,
    reviewNoteRevision,
    scheduleNoteRevision,
  } = useVideoNotes()

  const standaloneNotes = useMemo(
    () => notesForVideo(STANDALONE_NOTE_VIDEO_ID),
    [notesForVideo],
  )

  const current = noteId ? notes.find((n) => n.id === noteId) : null
  const related = useMemo(
    () => (current ? relatedNotes(current, notes) : []),
    [current, notes],
  )

  useEffect(() => {
    document.title = 'Notes'
    if (noteId) void markViewed(noteId)
  }, [noteId, markViewed])

  return (
    <div className="nk-workspace">
      <div className="nk-workspace-bar an-pad-hide-focus">
        <Link to="/notes" className="ghost">
          ← Notes home
        </Link>
        {related.length > 0 && (
          <div className="nk-related">
            <span>Related</span>
            {related.map((n) => (
              <Link key={n.id} to={`/notes/workspace?note=${encodeURIComponent(n.id)}`}>
                {noteTitle(n)}
              </Link>
            ))}
          </div>
        )}
      </div>
      <VideoNotesPad
        videoId={STANDALONE_NOTE_VIDEO_ID}
        section="Notes"
        folderTitle="Study notes"
        notes={standaloneNotes}
        ready={ready}
        initialNoteId={noteId}
        standalone
        onEnsureLibrary={async () => ({ id: 'standalone-notes' })}
        onAdd={(input) =>
          addNote({
            ...input,
            videoId: STANDALONE_NOTE_VIDEO_ID,
            section: input.section || 'Notes',
          })
        }
        onUpdate={updateNote}
        onRemove={removeNote}
        onRecallGrade={(result) => {
          if (!noteId) return
          const q = result === 'remembered' ? 1 : result === 'partial' ? 2 : 0
          void (async () => {
            const n = notes.find((x) => x.id === noteId)
            if (!n?.revision) await scheduleNoteRevision(noteId)
            await reviewNoteRevision(noteId, q)
          })()
        }}
      />
    </div>
  )
}
