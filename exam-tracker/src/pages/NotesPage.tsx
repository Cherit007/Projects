import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { EXAMS } from '../data/exams'
import { TOPICS } from '../data/topics'
import { useVideoNotes } from '../hooks/useVideoNotes'
import {
  NOTE_KIND_LABELS,
  NOTE_TEMPLATES,
} from '../utils/noteTemplates'
import {
  filterNotes,
  isRevisionDue,
  notesDashboardStats,
  noteExamLabels,
  noteTopicLabels,
  openNoteHref,
  sortNotes,
  type NotesFilter,
  type NotesSort,
} from '../utils/noteKnowledge'
import {
  findDuplicateNotes,
  noteGraphEdges,
} from '../utils/noteExtras'
import { noteTitle, type NoteKind } from '../utils/videoNotes'
import { showToast } from '../utils/toastBus'

export function NotesPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const {
    ready,
    notes,
    createFromTemplate,
    trashNote,
    restoreNote,
    archiveNote,
    toggleStar,
    duplicateNote,
    scheduleNoteRevision,
    reviewNoteRevision,
    purgeTrash,
    mergeNotes,
    exportNotesJson,
    importNotesJson,
  } = useVideoNotes()
  const fileRef = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState('')
  const [bucket, setBucket] =
    useState<NotesFilter['bucket']>('active')
  const [kind, setKind] = useState<NoteKind | 'all'>('all')
  const [topicId, setTopicId] = useState<string | 'all' | 'unmapped'>(
    () => params.get('topic') || 'all',
  )
  const [examId, setExamId] = useState<string | 'all'>('all')
  const [sort, setSort] = useState<NotesSort>('edited')
  const [tplOpen, setTplOpen] = useState(false)
  const [toolsOpen, setToolsOpen] = useState(false)

  const stats = useMemo(() => notesDashboardStats(notes), [notes])
  const list = useMemo(() => {
    const filtered = filterNotes(notes, {
      q,
      bucket,
      kind,
      topicId,
      examId,
    })
    return sortNotes(filtered, sort)
  }, [notes, q, bucket, kind, topicId, examId, sort])

  const duplicates = useMemo(() => findDuplicateNotes(notes), [notes])
  const graph = useMemo(() => {
    const active = notes.filter((n) => !n.trashedAt && !n.archived)
    const edges = noteGraphEdges(active).slice(0, 48)
    const byId = new Map(active.map((n) => [n.id, n]))
    return edges
      .map((e) => ({
        ...e,
        fromTitle: noteTitle(byId.get(e.from)!),
        toTitle: noteTitle(byId.get(e.to)!),
      }))
      .filter((e) => e.fromTitle && e.toTitle)
  }, [notes])

  const create = async (k: NoteKind) => {
    try {
      const note = await createFromTemplate(k)
      showToast('Note created')
      navigate(openNoteHref(note))
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not create note')
    }
  }

  return (
    <div className="nk-page">
      <header className="nk-hero">
        <div>
          <p className="nk-eyebrow">Knowledge</p>
          <h1>Notes</h1>
          <p className="lede">
            Study notes home — templates, search, revision, and links into the
            pad you already use.
          </p>
        </div>
        <div className="nk-hero-actions">
          <button
            type="button"
            className="btn primary"
            onClick={() => void create('blank')}
          >
            New note
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => setTplOpen((v) => !v)}
          >
            From template
          </button>
          <button type="button" className="ghost" onClick={() => exportNotesJson()}>
            Export notes
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => fileRef.current?.click()}
          >
            Import notes
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => setToolsOpen((v) => !v)}
          >
            {toolsOpen ? 'Hide tools' : 'Graph & dedupe'}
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

      {tplOpen && (
        <section className="nk-templates" aria-label="Templates">
          {NOTE_TEMPLATES.map((t) => (
            <button
              key={t.kind}
              type="button"
              className="nk-tpl-card"
              onClick={() => void create(t.kind)}
            >
              <strong>{t.label}</strong>
              <span>{t.blurb}</span>
            </button>
          ))}
        </section>
      )}

      {toolsOpen && (
        <section className="nk-tools" aria-label="Knowledge tools">
          <div className="nk-tool-panel">
            <header>
              <h2>Near-duplicates</h2>
              <p>Same title + opening text — merge or trash extras.</p>
            </header>
            {duplicates.length === 0 ? (
              <p className="muted-line">No near-duplicates found.</p>
            ) : (
              <ul className="nk-dupe-list">
                {duplicates.map((group) => (
                  <li key={group.map((n) => n.id).join('-')}>
                    <strong>{noteTitle(group[0]!)}</strong>
                    <span className="muted-line">
                      {group.length} copies
                    </span>
                    <div className="nk-dupe-actions">
                      {group.map((n, i) => (
                        <span key={n.id} className="nk-dupe-chip">
                          <Link to={openNoteHref(n)}>
                            {i === 0 ? 'Keep' : `Copy ${i + 1}`}
                          </Link>
                          {i > 0 && (
                            <button
                              type="button"
                              className="ghost"
                              onClick={() =>
                                void mergeNotes(group[0]!.id, n.id).then(() =>
                                  showToast('Merged into first copy'),
                                )
                              }
                            >
                              Merge → first
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="nk-tool-panel">
            <header>
              <h2>Knowledge graph</h2>
              <p>Links from topics, [[wiki]] titles, and manual links.</p>
            </header>
            {graph.length === 0 ? (
              <p className="muted-line">
                Link notes with [[Title]] or shared topics to see edges.
              </p>
            ) : (
              <ul className="nk-graph">
                {graph.map((e) => (
                  <li key={`${e.from}-${e.to}-${e.reason}`}>
                    <Link to={`/notes/workspace?note=${encodeURIComponent(e.from)}`}>
                      {e.fromTitle}
                    </Link>
                    <span className={`nk-edge nk-edge-${e.reason}`}>
                      {e.reason}
                    </span>
                    <Link to={`/notes/workspace?note=${encodeURIComponent(e.to)}`}>
                      {e.toTitle}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <section className="nk-stats" aria-label="Notes overview">
        {(
          [
            ['active', 'Total', stats.total],
            ['starred', 'Starred', stats.starred],
            ['revision', 'Revision due', stats.revisionDue],
            ['unmapped', 'No topic', stats.unmapped],
            ['archived', 'Archived', stats.archived],
            ['trash', 'Trash', stats.trash],
          ] as const
        ).map(([id, label, n]) => (
          <button
            key={id}
            type="button"
            className={`nk-stat${bucket === id ? ' on' : ''}`}
            onClick={() => setBucket(id)}
          >
            <strong>{n}</strong>
            <span>{label}</span>
          </button>
        ))}
      </section>

      <div className="nk-toolbar">
        <input
          className="nk-search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search all note content…"
          aria-label="Search notes"
        />
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as NoteKind | 'all')}
          aria-label="Note type"
        >
          <option value="all">All types</option>
          {Object.entries(NOTE_KIND_LABELS).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <select
          value={topicId}
          onChange={(e) =>
            setTopicId(e.target.value as string | 'all' | 'unmapped')
          }
          aria-label="Topic"
        >
          <option value="all">All topics</option>
          <option value="unmapped">Unmapped</option>
          {TOPICS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
        <select
          value={examId}
          onChange={(e) => setExamId(e.target.value as string | 'all')}
          aria-label="Exam"
        >
          <option value="all">All exams</option>
          {EXAMS.map((e) => (
            <option key={e.id} value={e.id}>
              {e.shortName}
            </option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as NotesSort)}
          aria-label="Sort"
        >
          <option value="edited">Recently edited</option>
          <option value="created">Created</option>
          <option value="viewed">Recently viewed</option>
          <option value="alpha">Alphabetical</option>
          <option value="revision">Revision due</option>
        </select>
        {bucket === 'trash' && (
          <button
            type="button"
            className="ghost"
            onClick={() => {
              if (confirm('Permanently delete all trashed notes?')) {
                void purgeTrash().then(() => showToast('Trash emptied'))
              }
            }}
          >
            Empty trash
          </button>
        )}
      </div>

      {!ready ? (
        <p className="muted-line">Loading notes…</p>
      ) : list.length === 0 ? (
        <p className="empty-inline">No notes in this view.</p>
      ) : (
        <ul className="nk-list">
          {list.map((n) => {
            const due = isRevisionDue(n)
            return (
              <li key={n.id} className="nk-row">
                <div className="nk-row-main">
                  <Link to={openNoteHref(n)} className="nk-title">
                    {noteTitle(n)}
                  </Link>
                  <p className="nk-meta">
                    {NOTE_KIND_LABELS[n.kind ?? 'blank']}
                    {n.starred ? ' · ★' : ''}
                    {due ? ' · Revision due' : ''}
                    {noteTopicLabels(n).length
                      ? ` · ${noteTopicLabels(n).join(', ')}`
                      : ' · No topic'}
                    {noteExamLabels(n).length
                      ? ` · ${noteExamLabels(n).slice(0, 3).join(', ')}`
                      : ''}
                    {` · ${n.updatedAt.slice(0, 10)}`}
                  </p>
                </div>
                <div className="nk-row-actions">
                  {bucket === 'trash' ? (
                    <>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => void restoreNote(n.id)}
                      >
                        Restore
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => void toggleStar(n.id)}
                        title="Star"
                      >
                        {n.starred ? '★' : '☆'}
                      </button>
                      {due ? (
                        <>
                          <button
                            type="button"
                            className="ghost"
                            onClick={() => void reviewNoteRevision(n.id, 1)}
                          >
                            Remembered
                          </button>
                          <button
                            type="button"
                            className="ghost"
                            onClick={() => void reviewNoteRevision(n.id, 2)}
                          >
                            Partial
                          </button>
                          <button
                            type="button"
                            className="ghost"
                            onClick={() => void reviewNoteRevision(n.id, 0)}
                          >
                            Forgot
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="ghost"
                          onClick={() =>
                            void scheduleNoteRevision(n.id).then(() =>
                              showToast('Revision scheduled'),
                            )
                          }
                        >
                          Schedule
                        </button>
                      )}
                      <button
                        type="button"
                        className="ghost"
                        onClick={() =>
                          void duplicateNote(n.id).then((c) => {
                            showToast('Duplicated')
                            navigate(openNoteHref(c))
                          })
                        }
                      >
                        Duplicate
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() =>
                          void archiveNote(n.id, !n.archived).then(() =>
                            showToast(n.archived ? 'Restored' : 'Archived'),
                          )
                        }
                      >
                        {n.archived ? 'Unarchive' : 'Archive'}
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => void trashNote(n.id)}
                      >
                        Trash
                      </button>
                    </>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
