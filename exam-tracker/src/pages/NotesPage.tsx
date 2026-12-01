import { useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ProgressRing } from '../components/ProgressRing'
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

function deskIcon(type: StudyDeskItem['type']): string {
  switch (type) {
    case 'notebook':
      return '📘'
    case 'revision':
      return '↺'
    case 'highlights':
      return '✦'
    case 'canvas':
      return '◈'
    case 'pdf':
      return '☰'
    case 'topic':
      return '◎'
    default:
      return '·'
  }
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
    exportNotesJson,
    importNotesJson,
  } = useVideoNotes()
  const { ready: nbReady, notebooks, addNotebook } = useNotebooks()
  const fileRef = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState('')
  const [galleryOpen, setGalleryOpen] = useState(false)
  const [nbOpen, setNbOpen] = useState(false)
  const [desk, setDesk] = useState<StudyDeskItem[]>(() => loadStudyDesk())
  const [deskEdit, setDeskEdit] = useState(false)
  const showRevisionFocus = params.get('bucket') === 'revision'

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
    () => sortNotes(active, 'edited').slice(0, 5),
    [active],
  )
  const revisionDue = useMemo(
    () => active.filter((n) => isRevisionDue(n)).slice(0, 5),
    [active],
  )
  const highlights = useMemo(
    () => collectHighlights(active, openNoteHref).slice(0, 5),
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

  const greeting = greetingForHour()
  const name =
    user?.displayName?.split(' ')[0] ||
    user?.email?.split('@')[0] ||
    'Scholar'

  const revisionPct = Math.min(
    100,
    revisionDue.length === 0 ? 100 : Math.round((1 / (1 + revisionDue.length)) * 100),
  )
  const continuePct = continueNote
    ? Math.min(92, 28 + (continueNote.recallHistory?.length ?? 0) * 14)
    : 0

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
      href: `/notes/workspace`,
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

  return (
    <div className="np-home np-home--clean">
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
          <span className="np-chip">{progressStats.pct}%</span>
          <span className="np-chip np-chip--amber">{progressStats.streak}d</span>
          <span className="np-chip np-chip--soft">{progressStats.starredCount || 0}★</span>
        </div>
      </header>

      <div className="np-greeting-row">
        <div>
          <h1>
            {greeting}, {name}
          </h1>
        </div>
        <button type="button" className="btn primary np-capture" onClick={quickCapture}>
          Quick Capture
        </button>
      </div>

      <nav className="np-quick" aria-label="Quick actions">
        <Link to="/notes/workspace" className="np-quick-item">
          <i className="np-qi np-qi-notes" aria-hidden />
          Notes
        </Link>
        <Link to="/practice" className="np-quick-item">
          <i className="np-qi np-qi-practice" aria-hidden />
          Practice
        </Link>
        <Link to="/pdf" className="np-quick-item">
          <i className="np-qi np-qi-pdf" aria-hidden />
          PDF
        </Link>
        <Link to="/youtube" className="np-quick-item">
          <i className="np-qi np-qi-yt" aria-hidden />
          YouTube
        </Link>
      </nav>

      <div className="np-more-row">
        <button
          type="button"
          className="np-text-btn"
          onClick={() => setGalleryOpen((v) => !v)}
        >
          {galleryOpen ? 'Hide templates' : 'Templates'}
        </button>
        <Link to="/notes/canvas" className="np-text-btn">
          Mind maps
        </Link>
        <Link to="/notes/highlights" className="np-text-btn">
          Highlights
        </Link>
        <button
          type="button"
          className="np-text-btn"
          onClick={() => setNbOpen((v) => !v)}
        >
          Notebooks
        </button>
        <button type="button" className="np-text-btn" onClick={() => exportNotesJson()}>
          Export
        </button>
        <button
          type="button"
          className="np-text-btn"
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
        <section className="np-surface" aria-label="Search results">
          <header className="np-surface-head">
            <h2>Search</h2>
            <span>{searchHits.length}</span>
          </header>
          {searchHits.length === 0 ? (
            <p className="np-empty">No notes match that search.</p>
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
              <div className="np-continue-copy">
                {continueNote ? (
                  <>
                    <p className="np-eyebrow">Continue studying</p>
                    <h2>{noteTitle(continueNote)}</h2>
                    <p className="np-continue-meta">
                      {NOTE_KIND_LABELS[continueNote.kind ?? 'blank']} ·{' '}
                      {relativeTime(continueNote.updatedAt)}
                    </p>
                    <div className="np-continue-bar" aria-hidden>
                      <i style={{ width: `${continuePct}%` }} />
                    </div>
                    <p className="np-continue-pct">{continuePct}% ready</p>
                    <Link to={openNoteHref(continueNote)} className="btn primary">
                      Resume →
                    </Link>
                  </>
                ) : (
                  <>
                    <p className="np-eyebrow">Start fresh</p>
                    <h2>Your first study note</h2>
                    <p className="np-continue-meta">
                      Capture a concept, formula, or mistake log.
                    </p>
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
              <div className="np-continue-art" aria-hidden>
                <div className="np-art-shape" />
                <div className="np-art-shape np-art-shape--2" />
              </div>
            </div>

            <div className="np-goal">
              <p className="np-eyebrow">Today&apos;s goal</p>
              <ProgressRing
                pct={revisionPct}
                size={88}
                stroke={7}
                label="Revision"
              />
              <strong className="np-goal-label">
                {revisionDue.length === 0
                  ? 'Queue clear'
                  : `${revisionDue.length} due`}
              </strong>
              <span className="np-goal-sub">
                {progressStats.minutesToday}m studied today
              </span>
            </div>
          </section>

          <section className="np-desk np-desk--bare" aria-label="Study Desk">
            <header className="np-surface-head">
              <h2>Your Study Desk</h2>
              <button
                type="button"
                className="np-text-btn"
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
                    <span className="np-desk-ico" aria-hidden>
                      {deskIcon(item.type)}
                    </span>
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
                <span aria-hidden>+</span>
                Add
              </button>
            </div>
          </section>

          {nbOpen && (
            <section className="np-surface" aria-label="Notebooks">
              <header className="np-surface-head">
                <h2>Notebooks</h2>
                <button
                  type="button"
                  className="np-text-btn"
                  onClick={() =>
                    void addNotebook().then(() => showToast('Notebook added'))
                  }
                >
                  New
                </button>
              </header>
              {!nbReady ? (
                <p className="np-empty">Loading…</p>
              ) : notebooks.length === 0 ? (
                <p className="np-empty">No notebooks yet.</p>
              ) : (
                <div className="np-nb-strip">
                  {notebooks.map((nb) => (
                    <button
                      key={nb.id}
                      type="button"
                      className="np-nb-pill"
                      style={
                        {
                          ['--nb-color' as string]: notebookColor(nb.color),
                        } as CSSProperties
                      }
                      onClick={() =>
                        pinNotebookToDesk(
                          nb.id,
                          nb.title,
                          notebookColor(nb.color),
                        )
                      }
                    >
                      <strong>{nb.title}</strong>
                      <span>
                        {active.filter((n) => n.notebookId === nb.id).length}{' '}
                        notes
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          <section
            className={`np-columns${showRevisionFocus ? ' focus-rev' : ''}`}
            aria-label="Recent activity"
          >
            <div className="np-surface">
              <header className="np-surface-head">
                <h2>Recent Notes</h2>
              </header>
              {!ready ? (
                <p className="np-empty">Loading…</p>
              ) : recentEdited.length === 0 ? (
                <p className="np-empty">Nothing here yet.</p>
              ) : (
                <ul className="np-list">
                  {recentEdited.map((n) => (
                    <NoteRow key={n.id} note={n} />
                  ))}
                </ul>
              )}
            </div>

            <div className="np-surface" id="revision-queue">
              <header className="np-surface-head">
                <h2>Due for Revision</h2>
              </header>
              {revisionDue.length === 0 ? (
                <p className="np-empty">You&apos;re clear for now.</p>
              ) : (
                <ul className="np-list">
                  {revisionDue.map((n) => (
                    <li key={n.id} className="np-row">
                      <div className="np-row-main">
                        <span className="np-dot" aria-hidden />
                        <div>
                          <Link to={openNoteHref(n)} className="np-title">
                            {noteTitle(n)}
                          </Link>
                          <p className="np-meta">Due {n.revision?.due}</p>
                        </div>
                      </div>
                      <Link to={openNoteHref(n)} className="np-revise-btn">
                        Revise
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="np-surface">
              <header className="np-surface-head">
                <h2>Recent Highlights</h2>
                <Link to="/notes/highlights" className="np-text-btn">
                  All
                </Link>
              </header>
              {highlights.length === 0 ? (
                <p className="np-empty">Mark text with ==cloze== while writing.</p>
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
        </>
      )}
    </div>
  )
}

function NoteRow({ note }: { note: VideoNoteEntry }) {
  return (
    <li className="np-row">
      <div className="np-row-main">
        <span className="np-dot np-dot--soft" aria-hidden />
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
      </div>
    </li>
  )
}
