import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { VideoNotesPad } from '../components/VideoNotesPad'
import { useVideoNotes } from '../hooks/useVideoNotes'
import {
  STANDALONE_NOTE_VIDEO_ID,
  noteTitle,
} from '../utils/videoNotes'
import { relatedNotes, openNoteHref } from '../utils/noteKnowledge'

const TABS_KEY = 'exampulse-notes-tabs-v1'
const MAX_TABS = 8

type NoteTab = { id: string; title: string }

function loadTabs(): NoteTab[] {
  try {
    const raw = localStorage.getItem(TABS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as NoteTab[]
    return Array.isArray(parsed) ? parsed.slice(0, MAX_TABS) : []
  } catch {
    return []
  }
}

function saveTabs(tabs: NoteTab[]) {
  try {
    localStorage.setItem(TABS_KEY, JSON.stringify(tabs.slice(0, MAX_TABS)))
  } catch {
    /* ignore */
  }
}

/**
 * Standalone notes workspace — same pad as YouTube capture, without a video.
 * Multi-note tabs + deep link: /notes/workspace?note=NOTE_ID
 */
export function NotesWorkspacePage() {
  const navigate = useNavigate()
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

  const [tabs, setTabs] = useState<NoteTab[]>(() => loadTabs())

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
    document.title = current ? `${noteTitle(current)} · Notes` : 'Notes'
    if (noteId) void markViewed(noteId)
  }, [noteId, markViewed, current])

  // Keep active note in tab strip
  useEffect(() => {
    if (!current) return
    setTabs((prev) => {
      const title = noteTitle(current)
      const without = prev.filter((t) => t.id !== current.id)
      const next = [{ id: current.id, title }, ...without].slice(0, MAX_TABS)
      saveTabs(next)
      return next
    })
  }, [current])

  const openTab = (id: string) => {
    navigate(`/notes/workspace?note=${encodeURIComponent(id)}`)
  }

  const closeTab = (id: string) => {
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== id)
      saveTabs(next)
      if (noteId === id) {
        const fallback = next[0]
        navigate(
          fallback
            ? `/notes/workspace?note=${encodeURIComponent(fallback.id)}`
            : '/notes/workspace',
        )
      }
      return next
    })
  }

  return (
    <div className="nk-workspace">
      <div className="nk-workspace-bar an-pad-hide-focus">
        <Link to="/notes" className="ghost">
          ← Notes home
        </Link>
        <div className="nk-tabs" role="tablist" aria-label="Open notes">
          {tabs.map((t) => (
            <div
              key={t.id}
              className={`nk-tab${noteId === t.id ? ' on' : ''}`}
              role="tab"
              aria-selected={noteId === t.id}
            >
              <button
                type="button"
                className="nk-tab-open"
                onClick={() => openTab(t.id)}
              >
                {t.title}
              </button>
              <button
                type="button"
                className="nk-tab-x"
                title="Close tab"
                onClick={() => closeTab(t.id)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
        {related.length > 0 && (
          <div className="nk-related">
            <span>Related</span>
            {related.map((n) => (
              <Link key={n.id} to={openNoteHref(n)}>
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
