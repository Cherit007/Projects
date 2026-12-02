import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { useNotebooks } from '../hooks/useNotebooks'
import { useProgress } from '../hooks/useProgress'
import { useVideoNotes } from '../hooks/useVideoNotes'
import { TOPIC_BY_ID } from '../data/topics'
import {
  filterNotes,
  isRevisionDue,
  openNoteHref,
  sortNotes,
  type NotesFilter,
} from '../utils/noteKnowledge'
import { notebookColor } from '../utils/notebooks'
import {
  CORNELL_TEMPLATE_BODY,
  NOTE_KIND_LABELS,
  TEMPLATE_GALLERY,
} from '../utils/noteTemplates'
import {
  loadNotesStudioSort,
  loadNotesStudioView,
  saveNotesStudioSort,
  saveNotesStudioView,
  type NotesStudioSort,
  type NotesStudioView,
} from '../utils/notesStudioPrefs'
import {
  emptyTextBlock,
  noteBlocks,
  noteTitle,
  STANDALONE_NOTE_VIDEO_ID,
  type NoteKind,
  type VideoNoteEntry,
} from '../utils/videoNotes'
import { showToast } from '../utils/toastBus'

type StudioBucket =
  | 'all'
  | 'recent'
  | 'starred'
  | 'revision'
  | 'archived'
  | 'trash'
  | 'notebooks'
  | 'tags'

type KindChip = 'all' | 'concept' | 'formula' | 'revision'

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

function notePreview(note: VideoNoteEntry): string {
  for (const b of noteBlocks(note)) {
    if (b.type !== 'text') continue
    const line = b.text
      .split('\n')
      .map((l) => l.replace(/^#+\s*/, '').replace(/^>\s*/, '').trim())
      .find((l) => l.length > 8)
    if (line) return line.slice(0, 110)
  }
  return 'Empty note'
}

function bucketFromParam(raw: string | null): StudioBucket {
  if (
    raw === 'recent' ||
    raw === 'starred' ||
    raw === 'revision' ||
    raw === 'archived' ||
    raw === 'trash' ||
    raw === 'notebooks' ||
    raw === 'tags'
  ) {
    return raw
  }
  return 'all'
}

export function NotesPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const { stats: progressStats } = useProgress()
  const {
    ready,
    notes,
    createFromTemplate,
    addNote,
    exportNotesJson,
    importNotesJson,
    toggleStar,
    togglePin,
    archiveNote,
    trashNote,
    restoreNote,
    duplicateNote,
  } = useVideoNotes()
  const { ready: nbReady, notebooks, addNotebook } = useNotebooks()
  const fileRef = useRef<HTMLInputElement>(null)

  const [q, setQ] = useState('')
  const [kindChip, setKindChip] = useState<KindChip>('all')
  const [view, setView] = useState<NotesStudioView>(() => loadNotesStudioView())
  const [sort, setSort] = useState<NotesStudioSort>(() => loadNotesStudioSort())
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [filterSheet, setFilterSheet] = useState(false)
  const [selectMode, setSelectMode] = useState(false)

  const bucket = bucketFromParam(params.get('bucket'))
  const tagFilter = params.get('tag') || 'all'
  const notebookFilter = params.get('notebook') || 'all'

  useEffect(() => {
    document.title = 'Notes Studio · ExamPulse'
  }, [])

  useEffect(() => {
    saveNotesStudioView(view)
  }, [view])

  useEffect(() => {
    saveNotesStudioSort(sort)
  }, [sort])

  useEffect(() => {
    setSelected(new Set())
    setSelectMode(false)
  }, [bucket, kindChip, tagFilter, notebookFilter])

  const setBucket = (next: StudioBucket) => {
    const p = new URLSearchParams(params)
    if (next === 'all') p.delete('bucket')
    else p.set('bucket', next)
    if (next !== 'tags') p.delete('tag')
    if (next !== 'notebooks') p.delete('notebook')
    setParams(p, { replace: true })
  }

  const counts = useMemo(() => {
    const active = notes.filter((n) => !n.trashedAt && !n.archived)
    return {
      all: active.length,
      recent: active.length,
      starred: active.filter((n) => n.starred).length,
      revision: active.filter((n) => isRevisionDue(n)).length,
      archived: notes.filter((n) => n.archived && !n.trashedAt).length,
      trash: notes.filter((n) => !!n.trashedAt).length,
      pinned: active.filter((n) => n.pinned).length,
    }
  }, [notes])

  const tagUniverse = useMemo(() => {
    const map = new Map<string, number>()
    for (const n of notes) {
      if (n.trashedAt) continue
      for (const t of n.tags ?? []) {
        map.set(t, (map.get(t) ?? 0) + 1)
      }
      const kind = n.kind ?? 'blank'
      if (kind !== 'blank') {
        const label = NOTE_KIND_LABELS[kind] || kind
        map.set(label, (map.get(label) ?? 0) + 1)
      }
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [notes])

  const filterSpec = useMemo((): NotesFilter => {
    const base: NotesFilter = {
      q,
      kind: kindChip === 'all' ? 'all' : kindChip,
      topicId: 'all',
      examId: 'all',
      notebookId:
        bucket === 'notebooks' && notebookFilter !== 'all'
          ? notebookFilter
          : 'all',
    }
    if (bucket === 'starred') base.bucket = 'starred'
    else if (bucket === 'revision') base.bucket = 'revision'
    else if (bucket === 'archived') base.bucket = 'archived'
    else if (bucket === 'trash') base.bucket = 'trash'
    else if (bucket === 'recent') base.bucket = 'recent'
    else base.bucket = 'active'
    return base
  }, [q, kindChip, bucket, notebookFilter])

  const listed = useMemo(() => {
    let rows = filterNotes(notes, filterSpec)
    if (bucket === 'tags' && tagFilter !== 'all') {
      const kindHit = (Object.keys(NOTE_KIND_LABELS) as NoteKind[]).find(
        (k) => NOTE_KIND_LABELS[k] === tagFilter || k === tagFilter,
      )
      if (kindHit) {
        rows = rows.filter((n) => (n.kind ?? 'blank') === kindHit)
      } else {
        rows = rows.filter((n) => (n.tags ?? []).includes(tagFilter))
      }
    }
    rows = sortNotes(
      rows,
      sort === 'alpha' ? 'alpha' : sort === 'created' ? 'created' : 'edited',
    )
    if (bucket === 'recent') rows = rows.slice(0, 40)
    return rows
  }, [notes, filterSpec, bucket, tagFilter, sort])

  const pinnedNotes = useMemo(
    () =>
      sortNotes(
        notes.filter((n) => n.pinned && !n.trashedAt && !n.archived),
        'edited',
      ).slice(0, 8),
    [notes],
  )

  const revisionDue = useMemo(
    () =>
      notes
        .filter((n) => !n.trashedAt && !n.archived && isRevisionDue(n))
        .slice(0, 6),
    [notes],
  )

  const greeting = (() => {
    const h = new Date().getHours()
    if (h < 12) return 'Good morning'
    if (h < 17) return 'Good afternoon'
    return 'Good evening'
  })()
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

  const toggleSelect = (id: string) => {
    setSelectMode(true)
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const selectedIds = [...selected]

  const runBulk = async (
    action: 'archive' | 'trash' | 'restore' | 'star' | 'unstar',
  ) => {
    if (!selectedIds.length) return
    try {
      for (const id of selectedIds) {
        if (action === 'archive') await archiveNote(id, true)
        else if (action === 'trash') await trashNote(id)
        else if (action === 'restore') await restoreNote(id)
        else if (action === 'star') await toggleStar(id)
        else if (action === 'unstar') {
          const n = notes.find((x) => x.id === id)
          if (n?.starred) await toggleStar(id)
        }
      }
      showToast(
        action === 'trash'
          ? 'Moved to trash'
          : action === 'restore'
            ? 'Restored'
            : action === 'archive'
              ? 'Archived'
              : 'Updated',
      )
      setSelected(new Set())
      setSelectMode(false)
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Bulk action failed')
    }
  }

  const railItems: Array<{ id: StudioBucket; label: string; count?: number }> =
    [
      { id: 'all', label: 'All Notes', count: counts.all },
      { id: 'recent', label: 'Recent', count: counts.recent },
      { id: 'starred', label: 'Starred', count: counts.starred },
      { id: 'revision', label: 'Needs Revision', count: counts.revision },
      { id: 'archived', label: 'Archived', count: counts.archived },
      { id: 'notebooks', label: 'Notebooks' },
      { id: 'tags', label: 'Tags' },
      { id: 'trash', label: 'Trash', count: counts.trash },
    ]

  return (
    <div className="ns-root">
      <aside className="ns-rail" aria-label="Notes library">
        <p className="ns-rail-kicker">Library</p>
        <ul className="ns-rail-list">
          {railItems.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={`ns-rail-btn${bucket === item.id ? ' on' : ''}`}
                onClick={() => setBucket(item.id)}
              >
                <span>{item.label}</span>
                {typeof item.count === 'number' ? (
                  <em>{item.count}</em>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
        <div className="ns-rail-foot">
          <Link to="/notes/highlights" className="ns-text-link">
            Highlights
          </Link>
          <Link to="/notes/workspace" className="ns-text-link">
            Open editor
          </Link>
        </div>
      </aside>

      <div className="ns-main">
        <header className="ns-top">
          <div className="ns-top-copy">
            <p className="ns-eyebrow">
              {greeting}, {name}
            </p>
            <h1>My Notes</h1>
          </div>
          <div className="ns-top-actions">
            <div className="ns-pulse" aria-label="Study pulse">
              <span>{progressStats.pct}%</span>
              <span>{progressStats.streak}d</span>
              <span>{progressStats.starredCount || 0}★</span>
            </div>
            <div className="ns-view-toggle" role="group" aria-label="View">
              {(
                [
                  ['list', 'List'],
                  ['grid', 'Grid'],
                  ['compact', 'Compact'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={view === id ? 'on' : ''}
                  onClick={() => setView(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn primary ns-new"
              onClick={() => void create('blank')}
            >
              + New Note
            </button>
          </div>
        </header>

        <div className="ns-toolbar">
          <input
            className="ns-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search notes…"
            aria-label="Search notes"
          />
          <button
            type="button"
            className="ns-sheet-btn"
            onClick={() => setFilterSheet(true)}
          >
            Filters
          </button>
          <div className="ns-chips" role="tablist" aria-label="Note type">
            {(
              [
                ['all', 'All'],
                ['concept', 'Concepts'],
                ['formula', 'Formulas'],
                ['revision', 'Revision'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={kindChip === id ? 'on' : ''}
                onClick={() => setKindChip(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="ns-sort">
            <span className="sr-only">Sort</span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as NotesStudioSort)}
            >
              <option value="edited">Last edited</option>
              <option value="created">Created</option>
              <option value="alpha">Title</option>
            </select>
          </label>
          <button
            type="button"
            className={`ns-text-btn${selectMode ? ' on' : ''}`}
            onClick={() => {
              setSelectMode((v) => !v)
              if (selectMode) setSelected(new Set())
            }}
          >
            {selectMode ? 'Cancel' : 'Select'}
          </button>
        </div>

        <div className="ns-more-row">
          <button
            type="button"
            className="ns-text-btn"
            onClick={() => setTemplatesOpen((v) => !v)}
          >
            {templatesOpen ? 'Hide templates' : 'Templates'}
          </button>
          <button
            type="button"
            className="ns-text-btn"
            onClick={() => exportNotesJson()}
          >
            Export
          </button>
          <button
            type="button"
            className="ns-text-btn"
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

        {templatesOpen && (
          <section className="ns-templates" aria-label="Templates">
            {TEMPLATE_GALLERY.map((t) => (
              <button
                key={t.id}
                type="button"
                className="ns-template"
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

        {bucket === 'notebooks' && (
          <section className="ns-panel" aria-label="Notebooks">
            <header className="ns-panel-head">
              <h2>Notebooks</h2>
              <button
                type="button"
                className="ns-text-btn"
                onClick={() =>
                  void addNotebook().then(() => showToast('Notebook added'))
                }
              >
                + New
              </button>
            </header>
            {!nbReady ? (
              <p className="ns-empty">Loading…</p>
            ) : notebooks.length === 0 ? (
              <p className="ns-empty">No notebooks yet. Create one to group notes.</p>
            ) : (
              <ul className="ns-nb-grid">
                <li>
                  <button
                    type="button"
                    className={`ns-nb-card${notebookFilter === 'all' ? ' on' : ''}`}
                    onClick={() => {
                      const p = new URLSearchParams(params)
                      p.set('bucket', 'notebooks')
                      p.delete('notebook')
                      setParams(p, { replace: true })
                    }}
                  >
                    <strong>All notebooks</strong>
                    <span>{counts.all} notes</span>
                  </button>
                </li>
                {notebooks.map((nb) => {
                  const count = notes.filter(
                    (n) =>
                      n.notebookId === nb.id && !n.trashedAt && !n.archived,
                  ).length
                  return (
                    <li key={nb.id}>
                      <button
                        type="button"
                        className={`ns-nb-card${notebookFilter === nb.id ? ' on' : ''}`}
                        style={
                          {
                            ['--ns-nb' as string]: notebookColor(nb.color),
                          } as CSSProperties
                        }
                        onClick={() => {
                          const p = new URLSearchParams(params)
                          p.set('bucket', 'notebooks')
                          p.set('notebook', nb.id)
                          setParams(p, { replace: true })
                        }}
                      >
                        <strong>{nb.title}</strong>
                        <span>{count} notes</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        )}

        {bucket === 'tags' && (
          <section className="ns-panel" aria-label="Tags">
            <header className="ns-panel-head">
              <h2>Tags</h2>
            </header>
            {tagUniverse.length === 0 ? (
              <p className="ns-empty">
                Tags appear from note labels and kinds. Full tag editing lands in
                Phase 3.
              </p>
            ) : (
              <div className="ns-tag-cloud">
                <button
                  type="button"
                  className={tagFilter === 'all' ? 'on' : ''}
                  onClick={() => {
                    const p = new URLSearchParams(params)
                    p.set('bucket', 'tags')
                    p.delete('tag')
                    setParams(p, { replace: true })
                  }}
                >
                  All
                </button>
                {tagUniverse.map(([tag, count]) => (
                  <button
                    key={tag}
                    type="button"
                    className={tagFilter === tag ? 'on' : ''}
                    onClick={() => {
                      const p = new URLSearchParams(params)
                      p.set('bucket', 'tags')
                      p.set('tag', tag)
                      setParams(p, { replace: true })
                    }}
                  >
                    {tag} <em>{count}</em>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {bucket === 'all' && !q.trim() && pinnedNotes.length > 0 && (
          <section className="ns-panel" aria-label="Pinned">
            <header className="ns-panel-head">
              <h2>Pinned</h2>
            </header>
            <ul className={`ns-notes ns-notes--${view}`}>
              {pinnedNotes.map((n) => (
                <NoteCard
                  key={`pin-${n.id}`}
                  note={n}
                  view={view}
                  selected={selected.has(n.id)}
                  selectMode={selectMode}
                  onToggleSelect={() => toggleSelect(n.id)}
                  onStar={() => void toggleStar(n.id)}
                  onPin={() => void togglePin(n.id)}
                  onDuplicate={() =>
                    void duplicateNote(n.id).then((copy) => {
                      showToast('Duplicated')
                      navigate(openNoteHref(copy))
                    })
                  }
                />
              ))}
            </ul>
          </section>
        )}

        {bucket === 'all' && !q.trim() && revisionDue.length > 0 && (
          <section className="ns-panel ns-panel--rev" aria-label="Revision due">
            <header className="ns-panel-head">
              <h2>Revision due</h2>
              <button
                type="button"
                className="ns-text-btn"
                onClick={() => setBucket('revision')}
              >
                See all
              </button>
            </header>
            <ul className="ns-rev-list">
              {revisionDue.map((n) => (
                <li key={n.id}>
                  <span className="ns-rev-dot" aria-hidden />
                  <div>
                    <Link to={openNoteHref(n)}>{noteTitle(n)}</Link>
                    <p>Due {n.revision?.due}</p>
                  </div>
                  <Link to={openNoteHref(n)} className="ns-revise">
                    Revise
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="ns-panel" aria-label="Notes">
          <header className="ns-panel-head">
            <h2>
              {bucket === 'all'
                ? 'Recent notes'
                : railItems.find((r) => r.id === bucket)?.label || 'Notes'}
            </h2>
            <span className="ns-count">{listed.length}</span>
          </header>
          {!ready ? (
            <p className="ns-empty">Loading notes…</p>
          ) : listed.length === 0 ? (
            <div className="ns-empty-block">
              <p className="ns-empty">No notes here yet.</p>
              <button
                type="button"
                className="btn primary"
                onClick={() => void create('blank')}
              >
                Create your first note
              </button>
            </div>
          ) : (
            <ul className={`ns-notes ns-notes--${view}`}>
              {listed.map((n) => (
                <NoteCard
                  key={n.id}
                  note={n}
                  view={view}
                  selected={selected.has(n.id)}
                  selectMode={selectMode || selected.size > 0}
                  onToggleSelect={() => toggleSelect(n.id)}
                  onStar={() => void toggleStar(n.id)}
                  onPin={() => void togglePin(n.id)}
                  onDuplicate={() =>
                    void duplicateNote(n.id).then((copy) => {
                      showToast('Duplicated')
                      navigate(openNoteHref(copy))
                    })
                  }
                  onRestore={
                    bucket === 'trash'
                      ? () => void restoreNote(n.id).then(() => showToast('Restored'))
                      : undefined
                  }
                />
              ))}
            </ul>
          )}
        </section>

        {bucket === 'all' && notebooks.length > 0 && (
          <section className="ns-panel" aria-label="Collections">
            <header className="ns-panel-head">
              <h2>Collections</h2>
              <button
                type="button"
                className="ns-text-btn"
                onClick={() => setBucket('notebooks')}
              >
                Manage
              </button>
            </header>
            <div className="ns-collections">
              {notebooks.slice(0, 6).map((nb) => (
                <button
                  key={nb.id}
                  type="button"
                  className="ns-collection"
                  style={
                    {
                      ['--ns-nb' as string]: notebookColor(nb.color),
                    } as CSSProperties
                  }
                  onClick={() => {
                    const p = new URLSearchParams(params)
                    p.set('bucket', 'notebooks')
                    p.set('notebook', nb.id)
                    setParams(p, { replace: true })
                  }}
                >
                  <strong>{nb.title}</strong>
                  <span>
                    {
                      notes.filter(
                        (n) =>
                          n.notebookId === nb.id &&
                          !n.trashedAt &&
                          !n.archived,
                      ).length
                    }
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      {selectedIds.length > 0 && (
        <div className="ns-bulk" role="toolbar" aria-label="Bulk actions">
          <span>{selectedIds.length} selected</span>
          {bucket === 'trash' ? (
            <button type="button" onClick={() => void runBulk('restore')}>
              Restore
            </button>
          ) : (
            <>
              <button type="button" onClick={() => void runBulk('star')}>
                Star
              </button>
              <button type="button" onClick={() => void runBulk('archive')}>
                Archive
              </button>
              <button type="button" onClick={() => void runBulk('trash')}>
                Trash
              </button>
            </>
          )}
          <button
            type="button"
            className="ns-text-btn"
            onClick={() => {
              setSelected(new Set())
              setSelectMode(false)
            }}
          >
            Clear
          </button>
        </div>
      )}

      <button
        type="button"
        className="ns-fab"
        aria-label="New note"
        onClick={() => void create('blank')}
      >
        +
      </button>

      {filterSheet && (
        <div className="ns-sheet" role="dialog" aria-label="Filters">
          <button
            type="button"
            className="ns-sheet-backdrop"
            aria-label="Close"
            onClick={() => setFilterSheet(false)}
          />
          <div className="ns-sheet-panel">
            <header>
              <strong>Library</strong>
              <button
                type="button"
                className="ns-text-btn"
                onClick={() => setFilterSheet(false)}
              >
                Done
              </button>
            </header>
            <ul>
              {railItems.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={bucket === item.id ? 'on' : ''}
                    onClick={() => {
                      setBucket(item.id)
                      setFilterSheet(false)
                    }}
                  >
                    {item.label}
                    {typeof item.count === 'number' ? (
                      <em>{item.count}</em>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  )
}

function NoteCard({
  note,
  view,
  selected,
  selectMode,
  onToggleSelect,
  onStar,
  onPin,
  onDuplicate,
  onRestore,
}: {
  note: VideoNoteEntry
  view: NotesStudioView
  selected: boolean
  selectMode: boolean
  onToggleSelect: () => void
  onStar: () => void
  onPin: () => void
  onDuplicate: () => void
  onRestore?: () => void
}) {
  const topics = (note.topicIds ?? [])
    .map((id) => TOPIC_BY_ID[id]?.title || id)
    .slice(0, 2)

  return (
    <li
      className={`ns-card${selected ? ' selected' : ''}${note.pinned ? ' pinned' : ''}`}
    >
      {selectMode && (
        <label className="ns-check">
          <input
            type="checkbox"
            checked={selected}
            onChange={onToggleSelect}
          />
          <span className="sr-only">Select {noteTitle(note)}</span>
        </label>
      )}
      <Link to={openNoteHref(note)} className="ns-card-body">
        <div className="ns-card-top">
          <strong>{noteTitle(note)}</strong>
          {note.starred ? (
            <span className="ns-star" aria-label="Starred">
              ★
            </span>
          ) : null}
        </div>
        {view !== 'compact' && (
          <p className="ns-card-preview">{notePreview(note)}</p>
        )}
        <p className="ns-card-meta">
          {NOTE_KIND_LABELS[note.kind ?? 'blank']}
          {topics.length ? ` · ${topics.join(', ')}` : ''}
          {' · '}
          {relativeTime(note.updatedAt)}
        </p>
      </Link>
      <div className="ns-card-actions">
        <button type="button" title="Star" onClick={onStar}>
          {note.starred ? '★' : '☆'}
        </button>
        <button type="button" title="Pin" onClick={onPin}>
          {note.pinned ? 'Unpin' : 'Pin'}
        </button>
        <button type="button" title="Duplicate" onClick={onDuplicate}>
          Dup
        </button>
        {onRestore ? (
          <button type="button" title="Restore" onClick={onRestore}>
            Restore
          </button>
        ) : null}
      </div>
    </li>
  )
}
