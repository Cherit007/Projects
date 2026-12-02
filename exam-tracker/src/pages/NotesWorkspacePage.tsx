import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { VideoNotesPad } from '../components/VideoNotesPad'
import { useNotebooks } from '../hooks/useNotebooks'
import { useVideoNotes } from '../hooks/useVideoNotes'
import {
  buildRevisionSheet,
  buildSummaryStub,
  localIntelligenceHints,
  mnemonicStub,
  selectionToCloze,
} from '../utils/notePipeline'
import { emptyTextBlock } from '../utils/videoNotes'
import { notebookColor } from '../utils/notebooks'
import {
  STANDALONE_NOTE_VIDEO_ID,
  noteTitle,
} from '../utils/videoNotes'
import { relatedNotes, openNoteHref } from '../utils/noteKnowledge'
import {
  extractKeyPoints,
  extractSummaryBlurb,
} from '../utils/noteSidePanels'
import { showToast } from '../utils/toastBus'

const TABS_KEY = 'exampulse-notes-tabs-v1'
const MAX_TABS = 8

type NoteTab = { id: string; title: string }
type DocMode = 'edit' | 'read' | 'revise'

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
 * Premium notes workspace — notebook rail, tabs, Edit/Read/Revise chrome.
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
  const { notebooks } = useNotebooks()

  const [tabs, setTabs] = useState<NoteTab[]>(() => loadTabs())
  const [mode, setMode] = useState<DocMode>('edit')
  const [nbOpen, setNbOpen] = useState(true)
  const [intelOpen, setIntelOpen] = useState(false)
  const [split, setSplit] = useState(false)

  const standaloneNotes = useMemo(
    () => notesForVideo(STANDALONE_NOTE_VIDEO_ID),
    [notesForVideo],
  )

  const current = noteId ? notes.find((n) => n.id === noteId) : null
  const related = useMemo(
    () => (current ? relatedNotes(current, notes) : []),
    [current, notes],
  )
  const hints = useMemo(
    () => (current ? localIntelligenceHints(current) : []),
    [current],
  )
  const keyPoints = useMemo(
    () => (current ? extractKeyPoints(current) : []),
    [current],
  )
  const summaryBlurb = useMemo(
    () => (current ? extractSummaryBlurb(current) : ''),
    [current],
  )

  const shareNote = async () => {
    if (!current) return
    const url = `${window.location.origin}${window.location.pathname}#${openNoteHref(current)}`
    try {
      await navigator.clipboard.writeText(url)
      showToast('Link copied')
    } catch {
      showToast(url)
    }
  }

  useEffect(() => {
    document.title = current ? `${noteTitle(current)} · Notes` : 'Notes'
  }, [current])

  useEffect(() => {
    if (!noteId) return
    void markViewed(noteId)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- markViewed would loop via notes updates
  }, [noteId])

  useEffect(() => {
    if (!current) return
    const id = current.id
    const title = noteTitle(current)
    setTabs((prev) => {
      if (prev[0]?.id === id && prev[0]?.title === title) return prev
      const without = prev.filter((t) => t.id !== id)
      const next = [{ id, title }, ...without].slice(0, MAX_TABS)
      saveTabs(next)
      return next
    })
  }, [current?.id, current?.updatedAt, current?.titleOverride, current?.body])

  // Sync document mode → pad reader / recall
  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('np-mode-read', mode === 'read')
    root.classList.toggle('np-mode-revise', mode === 'revise')
    return () => {
      root.classList.remove('np-mode-read', 'np-mode-revise')
    }
  }, [mode])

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

  const notesInNotebook = (nbId: string) =>
    notes.filter(
      (n) => n.notebookId === nbId && !n.trashedAt && !n.archived,
    )

  return (
    <div
      className={`np-workspace np-workspace--ref${split ? ' split' : ''}${nbOpen ? '' : ' nb-collapsed'}`}
    >
      <aside className="np-nb-rail an-pad-hide-focus" aria-label="Notebooks">
        <div className="np-nb-rail-head">
          <strong>My Notebooks</strong>
          <button
            type="button"
            className="np-text-btn"
            onClick={() => setNbOpen((v) => !v)}
          >
            {nbOpen ? 'Hide' : 'Show'}
          </button>
        </div>
        {nbOpen && (
          <>
            <ul className="np-nb-rail-list">
              <li>
                <Link to="/notes/workspace">Inbox</Link>
                <span>{standaloneNotes.length}</span>
              </li>
              {notebooks.map((nb) => (
                <li key={nb.id}>
                  <button
                    type="button"
                    className="np-nb-rail-item"
                    style={{ borderLeftColor: notebookColor(nb.color) }}
                    onClick={() => {
                      const first = notesInNotebook(nb.id)[0]
                      if (first) openTab(first.id)
                      else showToast('No notes in this notebook yet')
                    }}
                  >
                    {nb.title}
                  </button>
                  <span>{notesInNotebook(nb.id).length}</span>
                </li>
              ))}
            </ul>
            <p className="np-rail-label">Collections</p>
            <ul className="np-nb-rail-list">
              <li>
                <Link to="/notes?bucket=revision">Revision list</Link>
              </li>
              <li>
                <Link to="/notes?bucket=starred">Starred</Link>
              </li>
            </ul>
          </>
        )}
      </aside>

      <div className="np-workspace-main">
        <div className="nk-workspace-bar an-pad-hide-focus np-workspace-bar">
          <Link to="/notes" className="np-text-btn">
            ← Notes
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
          <div className="np-mode-toggle" role="group" aria-label="Document mode">
            {(
              [
                ['edit', 'Edit'],
                ['read', 'Read'],
                ['revise', 'Revise'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={mode === id ? 'on' : ''}
                onClick={() => setMode(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="np-share-btn"
            onClick={() => void shareNote()}
            disabled={!current}
          >
            Share
          </button>
          <button
            type="button"
            className={`np-text-btn${split ? ' on' : ''}`}
            onClick={() => setSplit((v) => !v)}
          >
            Split
          </button>
          <button
            type="button"
            className="np-text-btn"
            onClick={() => setIntelOpen((v) => !v)}
          >
            Insights
          </button>
        </div>

        {mode === 'revise' && current && (
          <div className="np-revise-banner an-pad-hide-focus">
            <span>Revision mode — grade yourself in Recall Studio when ready.</span>
            <button
              type="button"
              className="ghost"
              onClick={() => {
                void (async () => {
                  if (!noteId) return
                  if (!current.revision) await scheduleNoteRevision(noteId)
                  showToast('Open Study → Quick / Progressive to revise')
                })()
              }}
            >
              Schedule
            </button>
          </div>
        )}

        <div className="np-workspace-pads">
          <div className="np-editor-stage">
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
                const q =
                  result === 'remembered' ? 1 : result === 'partial' ? 2 : 0
                void (async () => {
                  const n = notes.find((x) => x.id === noteId)
                  if (!n?.revision) await scheduleNoteRevision(noteId)
                  await reviewNoteRevision(noteId, q)
                })()
              }}
            />
            {current && (keyPoints.length > 0 || summaryBlurb) && (
              <div className="np-side-cards an-pad-hide-focus" aria-label="Note cards">
                {keyPoints.length > 0 && (
                  <section className="np-side-card">
                    <h3>Key Points</h3>
                    <ul>
                      {keyPoints.map((p) => (
                        <li key={p}>
                          <label className="check">
                            <input type="checkbox" readOnly />
                            <span>{p}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {summaryBlurb ? (
                  <section className="np-side-card np-side-card--summary">
                    <h3>Summary</h3>
                    <p>{summaryBlurb}</p>
                  </section>
                ) : null}
              </div>
            )}
          </div>
          {split && related[0] && (
            <div className="np-split-pane">
              <header>
                <strong>{noteTitle(related[0])}</strong>
                <Link to={openNoteHref(related[0])} className="np-text-btn">
                  Open
                </Link>
              </header>
              <p className="muted-line">
                Related note — open fully to edit.
              </p>
            </div>
          )}
        </div>
      </div>

      {intelOpen && (
        <aside className="np-intel an-pad-hide-focus" aria-label="Study intelligence">
          <header>
            <strong>Insights</strong>
            <button type="button" className="ghost" onClick={() => setIntelOpen(false)}>
              Close
            </button>
          </header>
          <p className="muted-line">
            Local suggestions only — never overwrites your note.
          </p>
          {hints.length === 0 ? (
            <p className="empty-inline">Looks solid. Keep writing.</p>
          ) : (
            <ul>
              {hints.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          )}
          {current && (
            <div className="np-pipeline">
              <h3>Note → exam</h3>
              <button
                type="button"
                className="ghost"
                onClick={() =>
                  void addNote({
                    videoId: STANDALONE_NOTE_VIDEO_ID,
                    section: 'Notes',
                    kind: 'revision',
                    titleOverride: `Summary · ${noteTitle(current)}`,
                    linkedNoteIds: [current.id],
                    blocks: [
                      emptyTextBlock(
                        buildSummaryStub(
                          current,
                          noteTitle(current),
                        ),
                      ),
                    ],
                  }).then((n) => {
                    showToast('Summary draft created (original unchanged)')
                    navigate(openNoteHref(n))
                  })
                }
              >
                Generate summary draft
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() =>
                  void addNote({
                    videoId: STANDALONE_NOTE_VIDEO_ID,
                    section: 'Notes',
                    kind: 'revision',
                    blocks: [
                      emptyTextBlock(
                        buildRevisionSheet(
                          selectionToCloze(noteTitle(current)),
                        ),
                      ),
                    ],
                  }).then((n) => {
                    showToast('Revision sheet created')
                    navigate(openNoteHref(n))
                  })
                }
              >
                Create revision sheet
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() =>
                  showToast(mnemonicStub(noteTitle(current)))
                }
              >
                Suggest mnemonic
              </button>
            </div>
          )}
          {current?.recallHistory && current.recallHistory.length > 0 && (
            <div className="np-timeline">
              <h3>Study timeline</h3>
              <p>
                Created {current.createdAt.slice(0, 10)} · Edited{' '}
                {current.updatedAt.slice(0, 10)}
              </p>
              <p>Before vs now</p>
              <ul>
                {[...current.recallHistory].slice(0, 6).map((r) => (
                  <li key={r.id}>
                    {r.at.slice(0, 16).replace('T', ' ')} · {r.result}
                  </li>
                ))}
              </ul>
            </div>
          )}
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
        </aside>
      )}
    </div>
  )
}
