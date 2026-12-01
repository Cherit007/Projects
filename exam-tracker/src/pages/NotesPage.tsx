import { useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { useNotebooks } from '../hooks/useNotebooks'
import { useProgress } from '../hooks/useProgress'
import { useVideoNotes } from '../hooks/useVideoNotes'
import {
  filterNotes,
  isRevisionDue,
  openNoteHref,
  sortNotes,
} from '../utils/noteKnowledge'
import { collectHighlights } from '../utils/noteHighlights'
import { notebookColor } from '../utils/notebooks'
import {
  CORNELL_TEMPLATE_BODY,
  NOTE_KIND_LABELS,
  TEMPLATE_GALLERY,
} from '../utils/noteTemplates'
import {
  greetingForHour,
  loadStudyDesk,
  saveStudyDesk,
  type StudyDeskItem,
} from '../utils/studyDesk'
import {
  emptyTextBlock,
  noteTitle,
  STANDALONE_NOTE_VIDEO_ID,
  type NoteKind,
  type VideoNoteEntry,
} from '../utils/videoNotes'
import { showToast } from '../utils/toastBus'

function relativeTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime()
  const m = Math.floor(ms / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24)
  if (d < 14) return `${d}d ago`
  return iso.slice(0, 10)
}

export function NotesPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { user } = useAuth()
  const { stats: progressStats } = useProgress()
  const {
    ready,
    notes,
    createFromTemplate,
    addNote,
    reviewNoteRevision,
    exportNotesJson,
    importNotesJson,
  } = useVideoNotes()
  const { ready: nbReady, notebooks, addNotebook } = useNotebooks()
  const fileRef = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState('')
  const [galleryOpen, setGalleryOpen] = useState(false)
  const [desk, setDesk] = useState<StudyDeskItem[]>(() => loadStudyDesk())
  const [deskEdit, setDeskEdit] = useState(false)
  const bucketParam = params.get('bucket')

  const active = useMemo(
    () => notes.filter((n) => !n.trashedAt && !n.archived),
    [notes],
  )

  const continueNote = useMemo(() => {
    const viewed = [...active].sort((a, b) =>
      (b.lastViewedAt || b.updatedAt).localeCompare(
        a.lastViewedAt || a.updatedAt,
      ),
    )
    return viewed[0] ?? null
  }, [active])

  const recentEdited = useMemo(
    () => sortNotes(active, 'edited').slice(0, 6),
    [active],
  )
  const recentOpened = useMemo(
    () => sortNotes(active, 'viewed').slice(0, 6),
    [active],
  )
  const revisionDue = useMemo(
    () => active.filter((n) => isRevisionDue(n)).slice(0, 6),
    [active],
  )
  const highlights = useMemo(
    () => collectHighlights(active, openNoteHref).slice(0, 8),
    [active],
  )
  const searchHits = useMemo(() => {
    if (!q.trim()) return []
    return filterNotes(notes, {
      q,
      bucket: 'active',
      kind: 'all',
      topicId: 'all',
      examId: 'all',
    }).slice(0, 12)
  }, [notes, q])

  const pinnedNotebooks = useMemo(
    () => notebooks.filter((n) => n.pinned).slice(0, 6),
    [notebooks],
  )

  const greeting = greetingForHour()
  const name =
    user?.displayName?.split(' ')[0] ||
    user?.email?.split('@')[0] ||
    'Scholar'

  const create = async (k: NoteKind, body?: string) => {
    try {
      if (body) {
        const note = await addNote({
          videoId: STANDALONE_NOTE_VIDEO_ID,
          section: 'Notes',
          blocks: [emptyTextBlock(body)],
          kind: k,
        })
        showToast('Note created')
        navigate(openNoteHref(note))
        return
      }
      const note = await createFromTemplate(k)
      showToast('Note created')
      navigate(openNoteHref(note))
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not create note')
    }
  }

  const quickCapture = () => void create('blank')

  const pinNotebookToDesk = (nbId: string, title: string, color: string) => {
    const item: StudyDeskItem = {
      id: `nb-${nbId}`,
      type: 'notebook',
      label: title,
      href: `/notes?notebook=${encodeURIComponent(nbId)}`,
      color,
      blurb: 'Notebook',
    }
    setDesk((prev) => {
      if (prev.some((p) => p.id === item.id)) return prev
      const next = [...prev, item].slice(0, 12)
      saveStudyDesk(next)
      return next
    })
    showToast('Pinned to Study Desk')
  }

  const removeDeskItem = (id: string) => {
    setDesk((prev) => {
      const next = prev.filter((p) => p.id !== id)
      saveStudyDesk(next)
      return next
    })
  }

  // Deep-link bucket=revision scrolls to revision section via state
  const showRevisionFocus = bucketParam === 'revision'

  return (
    <div className="np-home">
      <header className="np-top">
        <div className="np-search-wrap">
          <input
            className="np-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search notes, topics, or ask anything…"
            aria-label="Search notes"
          />
          <kbd className="np-kbd">⌘K</kbd>
        </div>
        <div className="np-top-meta" aria-label="Study pulse">
          <span className="np-chip">{progressStats.pct}% mastery</span>
          <span className="np-chip">{progressStats.streak}d streak</span>
        </div>
      </header>

      <div className="np-greeting-row">
        <div>
          <p className="np-eyebrow">Notes</p>
          <h1>
            {greeting}, {name}
          </h1>
          <p className="lede np-lede">
            Your calm study desk — notebooks, revision, and capture in one place.
          </p>
        </div>
        <div className="np-greeting-actions">
          <button type="button" className="btn primary" onClick={quickCapture}>
            Quick capture
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => setGalleryOpen((v) => !v)}
          >
            Templates
          </button>
          <Link to="/notes/canvas" className="ghost">
            Canvas
          </Link>
          <Link to="/notes/highlights" className="ghost">
            Highlights
          </Link>
        </div>
      </div>

      {galleryOpen && (
        <section className="np-gallery" aria-label="Template gallery">
          {TEMPLATE_GALLERY.map((t) => (
            <button
              key={t.id}
              type="button"
              className="np-gallery-card"
              onClick={() =>
                void create(
                  t.kind,
                  t.id === 'cornell' ? CORNELL_TEMPLATE_BODY : undefined,
                )
              }
            >
              <strong>{t.label}</strong>
              <span>{t.blurb}</span>
            </button>
          ))}
        </section>
      )}

      {q.trim() ? (
        <section className="np-panel" aria-label="Search results">
          <header className="np-panel-head">
            <h2>Search</h2>
            <span>{searchHits.length} matches</span>
          </header>
          {searchHits.length === 0 ? (
            <p className="empty-inline">No notes match that search.</p>
          ) : (
            <ul className="np-list">
              {searchHits.map((n) => (
                <NoteRow key={n.id} note={n} />
              ))}
            </ul>
          )}
        </section>
      ) : (
        <>
          <section className="np-hero-grid" aria-label="Continue studying">
            <div className="np-continue">
              {continueNote ? (
                <>
                  <p className="np-eyebrow">Continue studying</p>
                  <h2>{noteTitle(continueNote)}</h2>
                  <p>
                    {NOTE_KIND_LABELS[continueNote.kind ?? 'blank']}
                    {' · '}
                    Updated {relativeTime(continueNote.updatedAt)}
                  </p>
                  <div className="np-continue-bar" aria-hidden>
                    <i
                      style={{
                        width: `${Math.min(
                          92,
                          24 + (continueNote.recallHistory?.length ?? 0) * 12,
                        )}%`,
                      }}
                    />
                  </div>
                  <Link
                    to={openNoteHref(continueNote)}
                    className="btn primary"
                  >
                    Resume →
                  </Link>
                </>
              ) : (
                <>
                  <p className="np-eyebrow">Start fresh</p>
                  <h2>Your first study note</h2>
                  <p>Capture a concept, formula, or mistake log.</p>
                  <button
                    type="button"
                    className="btn primary"
                    onClick={quickCapture}
                  >
                    Create note
                  </button>
                </>
              )}
            </div>
            <div className="np-goal">
              <p className="np-eyebrow">Today</p>
              <strong className="np-goal-num">{revisionDue.length}</strong>
              <span>due for revision</span>
              <Link to="/notes?bucket=revision" className="ghost">
                Open queue
              </Link>
            </div>
          </section>

          <section className="np-desk" aria-label="Study Desk">
            <header className="np-panel-head">
              <div>
                <h2>Study Desk</h2>
                <p>Pin notebooks, formulas, revision lists, and maps.</p>
              </div>
              <button
                type="button"
                className="ghost"
                onClick={() => setDeskEdit((v) => !v)}
              >
                {deskEdit ? 'Done' : 'Customize'}
              </button>
            </header>
            <div className="np-desk-row">
              {desk.map((item) => (
                <div key={item.id} className="np-desk-tile-wrap">
                  <Link
                    to={item.href}
                    className="np-desk-tile"
                    style={
                      {
                        ['--desk-accent' as string]: item.color || '#0d6b5c',
                      } as CSSProperties
                    }
                  >
                    <strong>{item.label}</strong>
                    {item.blurb ? <span>{item.blurb}</span> : null}
                  </Link>
                  {deskEdit && (
                    <button
                      type="button"
                      className="np-desk-x"
                      onClick={() => removeDeskItem(item.id)}
                      title="Remove"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                className="np-desk-add"
                onClick={() =>
                  void addNotebook('New notebook').then((nb) => {
                    pinNotebookToDesk(nb.id, nb.title, notebookColor(nb.color))
                    showToast('Notebook created')
                  })
                }
              >
                + Add
              </button>
            </div>
          </section>

          <section className="np-notebooks" aria-label="Notebooks">
            <header className="np-panel-head">
              <div>
                <h2>Notebooks</h2>
                <p>Optional collections — standalone notes still work.</p>
              </div>
              <button
                type="button"
                className="ghost"
                onClick={() =>
                  void addNotebook().then(() => showToast('Notebook added'))
                }
              >
                New notebook
              </button>
            </header>
            {!nbReady ? (
              <p className="muted-line">Loading notebooks…</p>
            ) : (
              <div className="np-nb-grid">
                {notebooks.map((nb) => (
                  <article
                    key={nb.id}
                    className={`np-nb-card cover-${nb.cover}`}
                    style={
                      {
                        ['--nb-color' as string]: notebookColor(nb.color),
                      } as CSSProperties
                    }
                  >
                    <header>
                      <strong>{nb.title}</strong>
                      {nb.pinned ? <em>Pinned</em> : null}
                    </header>
                    <p>
                      {nb.chapters.length
                        ? `${nb.chapters.length} chapters`
                        : 'No chapters yet'}
                      {' · '}
                      {
                        active.filter((n) => n.notebookId === nb.id).length
                      }{' '}
                      notes
                    </p>
                    <div className="np-nb-actions">
                      <button
                        type="button"
                        className="ghost"
                        onClick={() =>
                          void create('concept').then(() => undefined)
                        }
                      >
                        New note
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() =>
                          pinNotebookToDesk(
                            nb.id,
                            nb.title,
                            notebookColor(nb.color),
                          )
                        }
                      >
                        Pin to desk
                      </button>
                    </div>
                  </article>
                ))}
                {pinnedNotebooks.length === 0 && notebooks.length === 0 ? (
                  <p className="empty-inline">No notebooks yet.</p>
                ) : null}
              </div>
            )}
          </section>

          <section
            className={`np-columns${showRevisionFocus ? ' focus-rev' : ''}`}
            aria-label="Recent activity"
          >
            <div className="np-panel">
              <header className="np-panel-head">
                <h2>Recent notes</h2>
                <Link to="/notes/workspace" className="ghost">
                  Workspace
                </Link>
              </header>
              {!ready ? (
                <p className="muted-line">Loading…</p>
              ) : recentEdited.length === 0 ? (
                <p className="empty-inline">No notes yet — quick capture to begin.</p>
              ) : (
                <ul className="np-list">
                  {recentEdited.map((n) => (
                    <NoteRow key={n.id} note={n} />
                  ))}
                </ul>
              )}
            </div>

            <div className="np-panel" id="revision-queue">
              <header className="np-panel-head">
                <h2>Due for revision</h2>
              </header>
              {revisionDue.length === 0 ? (
                <p className="empty-inline">Nothing due — nice work.</p>
              ) : (
                <ul className="np-list">
                  {revisionDue.map((n) => (
                    <li key={n.id} className="np-row">
                      <div>
                        <Link to={openNoteHref(n)} className="np-title">
                          {noteTitle(n)}
                        </Link>
                        <p className="np-meta">
                          Due {n.revision?.due}
                          {n.recallHistory?.[0]
                            ? ` · last ${n.recallHistory[0].result}`
                            : ''}
                        </p>
                      </div>
                      <div className="np-row-actions">
                        <button
                          type="button"
                          className="ghost"
                          onClick={() => void reviewNoteRevision(n.id, 1)}
                        >
                          Remembered
                        </button>
                        <Link to={openNoteHref(n)} className="btn primary np-mini">
                          Revise
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="np-panel">
              <header className="np-panel-head">
                <h2>Recent highlights</h2>
                <Link to="/notes/highlights" className="ghost">
                  All
                </Link>
              </header>
              {highlights.length === 0 ? (
                <p className="empty-inline">
                  Mark text with ==cloze== or callouts to collect highlights.
                </p>
              ) : (
                <ul className="np-highlights">
                  {highlights.map((h) => (
                    <li key={h.id} className={`np-hl np-hl-${h.category}`}>
                      <Link to={h.href}>{h.text}</Link>
                      <span>{h.noteTitle}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="np-panel np-opened" aria-label="Recently opened">
            <header className="np-panel-head">
              <h2>Recently opened</h2>
              <div className="np-greeting-actions">
                <button
                  type="button"
                  className="ghost"
                  onClick={() => exportNotesJson()}
                >
                  Export
                </button>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => fileRef.current?.click()}
                >
                  Import
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json,.json"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (!file) return
                    const reader = new FileReader()
                    reader.onload = () => {
                      try {
                        const data = JSON.parse(String(reader.result || ''))
                        void importNotesJson(data).then((n) =>
                          showToast(`Imported ${n} notes`),
                        )
                      } catch {
                        showToast('Could not read that file')
                      }
                    }
                    reader.readAsText(file)
                  }}
                />
              </div>
            </header>
            {recentOpened.length === 0 ? (
              <p className="empty-inline">Open a note to build this list.</p>
            ) : (
              <ul className="np-list np-list-inline">
                {recentOpened.map((n) => (
                  <NoteRow key={n.id} note={n} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}

    </div>
  )
}

function NoteRow({ note }: { note: VideoNoteEntry }) {
  return (
    <li className="np-row">
      <div>
        <Link to={openNoteHref(note)} className="np-title">
          {noteTitle(note)}
        </Link>
        <p className="np-meta">
          {NOTE_KIND_LABELS[note.kind ?? 'blank']}
          {note.starred ? ' · ★' : ''}
          {' · '}
          {relativeTime(note.updatedAt)}
        </p>
      </div>
    </li>
  )
}
