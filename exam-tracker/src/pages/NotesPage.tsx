import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { PaneResizeHandle } from '../components/PaneResizeHandle'
import { VideoNotesPad } from '../components/VideoNotesPad'
import { useAuth } from '../auth/AuthContext'
import { useNotebooks } from '../hooks/useNotebooks'
import { useResizableColumns } from '../hooks/useResizableColumns'
import { useVideoNotes } from '../hooks/useVideoNotes'
import {
  filterNotes,
  isRevisionDue,
  relatedNotes,
  sortNotes,
  type NotesFilter,
} from '../utils/noteKnowledge'
import {
  extractKeyPoints,
  extractSummaryBlurb,
} from '../utils/noteSidePanels'
import { notebookColor } from '../utils/notebooks'
import {
  buildRevisionSheet,
  buildSummaryStub,
  localIntelligenceHints,
  selectionToCloze,
} from '../utils/notePipeline'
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
  isStandaloneNote,
  noteBlocks,
  noteTitle,
  STANDALONE_NOTE_VIDEO_ID,
  type NoteKind,
  type VideoNoteEntry,
} from '../utils/videoNotes'
import { showToast } from '../utils/toastBus'

type StudioBucket =
  | 'all'
  | 'quick'
  | 'starred'
  | 'revision'
  | 'locked'
  | 'trash'
  | 'notebooks'
  | 'tags'

type ListFilter = 'all' | 'ink' | 'templates'
type DocMode = 'edit' | 'read' | 'revise'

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
      .map((l) =>
        l
          .replace(/^#+\s*/, '')
          .replace(/^>\s*/, '')
          .replace(/^[-*•]\s+/, '')
          .replace(/\*\*(.*?)\*\*/g, '$1')
          .replace(/\*(.*?)\*/g, '$1')
          .replace(/`([^`]+)`/g, '$1')
          .trim(),
      )
      .find((l) => l.length > 8)
    if (line) return line.slice(0, 110)
  }
  return 'Empty note'
}

function wordCount(note: VideoNoteEntry): number {
  let n = 0
  for (const b of noteBlocks(note)) {
    if (b.type !== 'text') continue
    const words = b.text.trim().match(/\S+/g)
    if (words) n += words.length
  }
  return n
}

function bucketFromParam(raw: string | null): StudioBucket {
  if (
    raw === 'quick' ||
    raw === 'starred' ||
    raw === 'revision' ||
    raw === 'locked' ||
    raw === 'trash' ||
    raw === 'notebooks' ||
    raw === 'tags' ||
    raw === 'recent' ||
    raw === 'archived'
  ) {
    if (raw === 'recent') return 'all'
    if (raw === 'archived') return 'all'
    return raw as StudioBucket
  }
  return 'all'
}

function Icon({ name }: { name: string }) {
  return (
    <span className="material-symbols-outlined ns-icon" aria-hidden>
      {name}
    </span>
  )
}

export function NotesPage() {
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const {
    ready,
    notes,
    notesForVideo,
    createFromTemplate,
    addNote,
    updateNote,
    removeNote,
    exportNotesJson,
    importNotesJson,
    toggleStar,
    togglePin,
    trashNote,
    restoreNote,
    duplicateNote,
    markViewed,
    reviewNoteRevision,
    scheduleNoteRevision,
  } = useVideoNotes()
  const { ready: nbReady, notebooks, addNotebook } = useNotebooks()
  const fileRef = useRef<HTMLInputElement>(null)

  const [q, setQ] = useState('')
  const [view, setView] = useState<NotesStudioView>(() => loadNotesStudioView())
  const [sort, setSort] = useState<NotesStudioSort>(() => loadNotesStudioSort())
  const [listFilter, setListFilter] = useState<ListFilter>('all')
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [mobilePane, setMobilePane] = useState<'library' | 'list' | 'editor'>(
    'list',
  )
  const [mode, setMode] = useState<DocMode>('edit')
  const [insightsOpen, setInsightsOpen] = useState(false)
  const [readProgress, setReadProgress] = useState(0)
  const paperScrollRef = useRef<HTMLDivElement>(null)
  const [tabs, setTabs] = useState<NoteTab[]>(() => loadTabs())
  const cols = useResizableColumns({
    storageKey: 'exampulse-ns-cols-v1',
    defaults: [16, 40],
    mins: [12, 16, 28],
    maxs: [28, 42],
  })

  const bucket = bucketFromParam(params.get('bucket'))
  const tagFilter = params.get('tag') || 'all'
  const notebookFilter = params.get('notebook') || 'all'
  const noteId = params.get('note')

  const current = noteId ? notes.find((n) => n.id === noteId) ?? null : null
  const padVideoId = current
    ? isStandaloneNote(current)
      ? STANDALONE_NOTE_VIDEO_ID
      : current.videoId
    : STANDALONE_NOTE_VIDEO_ID
  const padNotes = notesForVideo(padVideoId)

  useEffect(() => {
    document.title = current
      ? `${noteTitle(current)} · Notes Studio`
      : 'Notes Studio · ExamPulse'
  }, [current])

  // Thin reading-progress line while in Read mode
  useEffect(() => {
    if (mode !== 'read') {
      setReadProgress(0)
      return
    }
    const root = paperScrollRef.current
    if (!root) return
    const scroller =
      (root.querySelector('.an-pad-canvas') as HTMLElement | null) ||
      (root.querySelector('.an-pad-canvas-wrap') as HTMLElement | null) ||
      root
    const onScroll = () => {
      const max = scroller.scrollHeight - scroller.clientHeight
      const pct =
        max <= 0 ? 100 : Math.min(100, Math.round((scroller.scrollTop / max) * 100))
      setReadProgress(pct)
    }
    onScroll()
    scroller.addEventListener('scroll', onScroll, { passive: true })
    return () => scroller.removeEventListener('scroll', onScroll)
  }, [mode, noteId, current?.updatedAt])

  const noteMastered = Boolean(
    current?.revision &&
      (current.revision.reps >= 3 || current.revision.interval >= 21),
  )

  useEffect(() => {
    saveNotesStudioView(view)
  }, [view])

  useEffect(() => {
    saveNotesStudioSort(sort)
  }, [sort])

  useEffect(() => {
    if (!noteId) return
    setMobilePane('editor')
    void markViewed(noteId)
    // Only when the open note changes — markViewed updates notes and would loop if listed as a dep.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, [noteId])

  useEffect(() => {
    if (!current || current.trashedAt) return
    void import('../utils/continueStudying').then(({ touchContinueStudying }) => {
      touchContinueStudying({
        kind: 'note',
        id: current.id,
        title: noteTitle(current),
        href: `/notes?note=${encodeURIComponent(current.id)}`,
        detail: isStandaloneNote(current) ? 'Note' : 'Video note',
        at: current.updatedAt,
      })
    })
  }, [current?.id])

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

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('np-mode-read', mode === 'read')
    root.classList.toggle('np-mode-revise', mode === 'revise')
    return () => {
      root.classList.remove('np-mode-read', 'np-mode-revise')
    }
  }, [mode])

  const setBucket = (next: StudioBucket) => {
    const p = new URLSearchParams(params)
    if (next === 'all') p.delete('bucket')
    else p.set('bucket', next)
    if (next !== 'tags') p.delete('tag')
    if (next !== 'notebooks') p.delete('notebook')
    setParams(p, { replace: true })
    setMobilePane('list')
  }

  const openNote = (note: VideoNoteEntry) => {
    const p = new URLSearchParams(params)
    p.set('note', note.id)
    setParams(p, { replace: true })
    setMobilePane('editor')
  }

  const closeTab = (id: string) => {
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== id)
      saveTabs(next)
      if (noteId === id) {
        const fallback = next[0]
        const p = new URLSearchParams(params)
        if (fallback) p.set('note', fallback.id)
        else p.delete('note')
        setParams(p, { replace: true })
      }
      return next
    })
  }

  const counts = useMemo(() => {
    const active = notes.filter((n) => !n.trashedAt && !n.archived)
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
    return {
      all: active.length,
      quick: active.filter(
        (n) => new Date(n.updatedAt).getTime() >= weekAgo && wordCount(n) < 80,
      ).length,
      starred: active.filter((n) => n.starred).length,
      revision: active.filter((n) => isRevisionDue(n)).length,
      locked: active.filter((n) => n.kind === 'formula').length,
      trash: notes.filter((n) => !!n.trashedAt).length,
    }
  }, [notes])

  const tagUniverse = useMemo(() => {
    const map = new Map<string, number>()
    for (const n of notes) {
      if (n.trashedAt) continue
      for (const t of n.tags ?? []) {
        map.set(t, (map.get(t) ?? 0) + 1)
      }
    }
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12)
  }, [notes])

  const filterSpec = useMemo((): NotesFilter => {
    const base: NotesFilter = {
      q,
      kind: 'all',
      topicId: 'all',
      examId: 'all',
      notebookId:
        bucket === 'notebooks' && notebookFilter !== 'all'
          ? notebookFilter
          : 'all',
    }
    if (bucket === 'starred') base.bucket = 'starred'
    else if (bucket === 'revision') base.bucket = 'revision'
    else if (bucket === 'trash') base.bucket = 'trash'
    else base.bucket = 'active'
    return base
  }, [q, bucket, notebookFilter])

  const listed = useMemo(() => {
    let rows = filterNotes(notes, filterSpec)
    if (bucket === 'quick') {
      const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
      rows = rows.filter(
        (n) =>
          new Date(n.updatedAt).getTime() >= weekAgo && wordCount(n) < 80,
      )
    }
    if (bucket === 'locked') {
      rows = rows.filter((n) => n.kind === 'formula')
    }
    if (bucket === 'tags' && tagFilter !== 'all') {
      rows = rows.filter((n) => (n.tags ?? []).includes(tagFilter))
    }
    if (listFilter === 'ink') {
      rows = rows.filter((n) =>
        noteBlocks(n).some((b) => b.type === 'image'),
      )
    }
    if (listFilter === 'templates') {
      rows = rows.filter((n) => (n.kind ?? 'blank') !== 'blank')
    }
    rows = sortNotes(
      rows,
      sort === 'alpha' ? 'alpha' : sort === 'created' ? 'created' : 'edited',
    )
    return rows
  }, [notes, filterSpec, bucket, tagFilter, sort, listFilter])

  const pinnedInList = useMemo(
    () => listed.filter((n) => n.pinned),
    [listed],
  )
  const unpinnedInList = useMemo(
    () => listed.filter((n) => !n.pinned),
    [listed],
  )

  const listTitle = (() => {
    if (bucket === 'notebooks' && notebookFilter !== 'all') {
      return notebooks.find((n) => n.id === notebookFilter)?.title || 'Notebook'
    }
    if (bucket === 'starred') return 'Starred'
    if (bucket === 'revision') return 'SM-2 Due'
    if (bucket === 'quick') return 'Quick Notes'
    if (bucket === 'trash') return 'Trash'
    if (bucket === 'tags' && tagFilter !== 'all') return `#${tagFilter}`
    if (bucket === 'locked') return 'Locked'
    return 'All Notes'
  })()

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

  const create = async (k: NoteKind, body?: string) => {
    try {
      const notebookId =
        notebookFilter !== 'all' ? notebookFilter : undefined
      if (body) {
        const note = await addNote({
          videoId: STANDALONE_NOTE_VIDEO_ID,
          section: 'Notes',
          blocks: [emptyTextBlock(body)],
          kind: k,
          notebookId,
        })
        showToast('Note created')
        openNote(note)
        return
      }
      const note = await createFromTemplate(k, { notebookId })
      showToast('Note created')
      openNote(note)
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not create note')
    }
  }

  const shareNote = async () => {
    if (!current) return
    const url = `${window.location.origin}/notes?note=${encodeURIComponent(current.id)}`
    try {
      await navigator.clipboard.writeText(url)
      showToast('Link copied')
    } catch {
      showToast(url)
    }
  }

  const notesInNotebook = (nbId: string) =>
    notes.filter((n) => n.notebookId === nbId && !n.trashedAt && !n.archived)

  const name =
    user?.displayName?.split(' ')[0] ||
    user?.email?.split('@')[0] ||
    'Scholar'

  const smartFolders: Array<{
    id: StudioBucket
    label: string
    icon: string
    count: number
    warn?: boolean
  }> = [
    { id: 'all', label: 'All Notes', icon: 'folder_open', count: counts.all },
    { id: 'quick', label: 'Quick Notes', icon: 'bolt', count: counts.quick },
    {
      id: 'revision',
      label: 'SM-2 Due',
      icon: 'psychology',
      count: counts.revision,
      warn: true,
    },
    { id: 'starred', label: 'Starred', icon: 'star', count: counts.starred },
    { id: 'locked', label: 'Locked', icon: 'lock', count: counts.locked },
    { id: 'trash', label: 'Trash', icon: 'delete', count: counts.trash },
  ]

  return (
    <div
      ref={(node) => {
        cols.containerRef.current = node
      }}
      className={`ns-root ns-studio ns-studio--resizable${insightsOpen ? '' : ' ns-studio--insights-off'}${
        noteId ? ' has-note' : ''
      }${cols.isResizing ? ' is-resizing' : ''} mobile-${mobilePane}`}
      style={cols.style}
    >
      {/* PANE 1 — Library */}
      <aside className="ns-library" aria-label="Library views">
        <div className="ns-library-head">
          <h1>Notes</h1>
          <button
            type="button"
            className="ns-new-btn"
            onClick={() => void create('blank')}
          >
            <Icon name="edit_square" />
            New
          </button>
        </div>

        <div className="ns-search-wrap">
          <Icon name="search" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search or ⌘K…"
            aria-label="Search notes and tags"
          />
        </div>

        <section className="ns-section" aria-label="Smart folders">
          <span className="ns-section-label">Smart folders</span>
          {smartFolders.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`ns-folder-btn${bucket === item.id && notebookFilter === 'all' && tagFilter === 'all' ? ' on' : ''}`}
              onClick={() => setBucket(item.id)}
            >
              <span className="ns-folder-btn-left">
                <Icon name={item.icon} />
                <span>{item.label}</span>
              </span>
              <em className={item.warn && item.count > 0 ? 'ns-due-pill' : ''}>
                {item.count}
              </em>
            </button>
          ))}
        </section>

        <section className="ns-section" aria-label="Notebooks">
          <div className="ns-section-row">
            <span className="ns-section-label">Notebooks</span>
            <button
              type="button"
              className="ns-icon-btn"
              aria-label="New notebook"
              onClick={() =>
                void addNotebook().then(() => showToast('Notebook added'))
              }
            >
              <Icon name="add" />
            </button>
          </div>
          {!nbReady ? (
            <p className="ns-muted">Loading…</p>
          ) : notebooks.length === 0 ? (
            <p className="ns-muted">No notebooks yet</p>
          ) : (
            notebooks.map((nb) => {
              const count = notesInNotebook(nb.id).length
              const on =
                bucket === 'notebooks' && notebookFilter === nb.id
              return (
                <button
                  key={nb.id}
                  type="button"
                  className={`ns-folder-btn${on ? ' on' : ''}`}
                  style={{ borderLeftColor: notebookColor(nb.color) }}
                  onClick={() => {
                    const p = new URLSearchParams(params)
                    p.set('bucket', 'notebooks')
                    p.set('notebook', nb.id)
                    p.delete('tag')
                    setParams(p, { replace: true })
                    setMobilePane('list')
                  }}
                >
                  <span className="ns-folder-btn-left">
                    <Icon name="menu_book" />
                    <span>{nb.title}</span>
                  </span>
                  <em>{count}</em>
                </button>
              )
            })
          )}
        </section>

        <section className="ns-section" aria-label="Tags">
          <span className="ns-section-label">Tags</span>
          <div className="ns-tag-row">
            {tagUniverse.length === 0 ? (
              <p className="ns-muted">Tags appear as you label notes</p>
            ) : (
              tagUniverse.map(([tag, count]) => (
                <button
                  key={tag}
                  type="button"
                  className={`ns-tag-chip${bucket === 'tags' && tagFilter === tag ? ' on' : ''}`}
                  onClick={() => {
                    const p = new URLSearchParams(params)
                    p.set('bucket', 'tags')
                    p.set('tag', tag)
                    p.delete('notebook')
                    setParams(p, { replace: true })
                    setMobilePane('list')
                  }}
                >
                  #{tag}
                  <em>{count}</em>
                </button>
              ))
            )}
          </div>
        </section>

        <div className="ns-library-foot">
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
          <Link to="/notes/workspace" className="ns-text-btn">
            Fullscreen pad
          </Link>
        </div>

        {templatesOpen && (
          <div className="ns-template-list">
            {TEMPLATE_GALLERY.map((t) => (
              <button
                key={t.id}
                type="button"
                className="ns-template-item"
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
          </div>
        )}
      </aside>

      <PaneResizeHandle
        index={0}
        active={cols.activeHandle === 0}
        label="Resize library and note list"
        onResizeStart={cols.startResize}
        onReset={cols.reset}
      />

      {/* PANE 2 — Note list */}
      <section className="ns-list" aria-label="Note list">
        <div className="ns-list-head">
          <div className="ns-list-title-row">
            <button
              type="button"
              className="ns-mobile-back ns-icon-btn"
              aria-label="Library"
              onClick={() => setMobilePane('library')}
            >
              <Icon name="menu" />
            </button>
            <h2>{listTitle}</h2>
            <div className="ns-view-toggle" role="group" aria-label="View">
              {(
                [
                  ['list', 'view_list', 'List view'],
                  ['grid', 'grid_view', 'Gallery grid view'],
                  ['compact', 'density_small', 'Compact view'],
                ] as const
              ).map(([id, icon, label]) => (
                <button
                  key={id}
                  type="button"
                  className={view === id ? 'on' : ''}
                  aria-label={label}
                  onClick={() => setView(id)}
                >
                  <Icon name={icon} />
                </button>
              ))}
            </div>
          </div>
          <div className="ns-list-filters">
            <div className="ns-chip-row">
              {(
                [
                  ['all', 'All'],
                  ['ink', 'With Ink'],
                  ['templates', 'Templates'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={listFilter === id ? 'on' : ''}
                  onClick={() => setListFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="ns-sort">
              <Icon name="sort" />
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as NotesStudioSort)}
                aria-label="Sort notes"
              >
                <option value="edited">Edited</option>
                <option value="created">Created</option>
                <option value="alpha">Title</option>
              </select>
            </label>
          </div>
        </div>

        <div className={`ns-list-scroll ns-notes--${view}`}>
          {!ready ? (
            <p className="ns-muted ns-pad">Loading notes…</p>
          ) : listed.length === 0 ? (
            <div className="ns-empty-block">
              <p>No notes here yet, {name}.</p>
              <button
                type="button"
                className="ns-new-btn"
                onClick={() => void create('blank')}
              >
                Create your first note
              </button>
            </div>
          ) : (
            <>
              {pinnedInList.length > 0 && (
                <>
                  <span className="ns-section-label ns-list-group">Pinned</span>
                  {pinnedInList.map((n) => (
                    <NoteListCard
                      key={`pin-${n.id}`}
                      note={n}
                      active={noteId === n.id}
                      view={view}
                      onOpen={() => openNote(n)}
                      onStar={() => void toggleStar(n.id)}
                      onPin={() => void togglePin(n.id)}
                      onTrash={
                        bucket === 'trash'
                          ? () =>
                              void restoreNote(n.id).then(() =>
                                showToast('Restored'),
                              )
                          : () =>
                              void trashNote(n.id).then(() =>
                                showToast('Moved to trash'),
                              )
                      }
                      onDuplicate={() =>
                        void duplicateNote(n.id).then((copy) => {
                          showToast('Duplicated')
                          openNote(copy)
                        })
                      }
                      trashMode={bucket === 'trash'}
                    />
                  ))}
                </>
              )}
              <span className="ns-section-label ns-list-group">
                {pinnedInList.length ? 'Today & this week' : 'Notes'}
              </span>
              {unpinnedInList.map((n) => (
                <NoteListCard
                  key={n.id}
                  note={n}
                  active={noteId === n.id}
                  view={view}
                  onOpen={() => openNote(n)}
                  onStar={() => void toggleStar(n.id)}
                  onPin={() => void togglePin(n.id)}
                  onTrash={
                    bucket === 'trash'
                      ? () =>
                          void restoreNote(n.id).then(() =>
                            showToast('Restored'),
                          )
                      : () =>
                          void trashNote(n.id).then(() =>
                            showToast('Moved to trash'),
                          )
                  }
                  onDuplicate={() =>
                    void duplicateNote(n.id).then((copy) => {
                      showToast('Duplicated')
                      openNote(copy)
                    })
                  }
                  trashMode={bucket === 'trash'}
                />
              ))}
            </>
          )}
        </div>
      </section>

      <PaneResizeHandle
        index={1}
        active={cols.activeHandle === 1}
        label="Resize note list and editor"
        onResizeStart={cols.startResize}
        onReset={cols.reset}
      />

      {/* PANE 3 — Editor + Insights */}
      <section className="ns-editor" aria-label="Note editor workspace">
        <div className="ns-editor-bar">
          <div className="ns-tabs-row">
            <button
              type="button"
              className="ns-mobile-back ns-icon-btn"
              aria-label="Back to list"
              onClick={() => setMobilePane('list')}
            >
              <Icon name="arrow_back" />
            </button>
            {tabs.length === 0 ? (
              <span className="ns-muted">No open tabs</span>
            ) : (
              tabs.map((t) => (
                <div
                  key={t.id}
                  className={`ns-tab${noteId === t.id ? ' on' : ''}`}
                >
                  <button
                    type="button"
                    className="ns-tab-open"
                    onClick={() => {
                      const p = new URLSearchParams(params)
                      p.set('note', t.id)
                      setParams(p, { replace: true })
                    }}
                  >
                    {t.title}
                  </button>
                  <button
                    type="button"
                    className="ns-tab-x"
                    aria-label={`Close ${t.title}`}
                    onClick={() => closeTab(t.id)}
                  >
                    <Icon name="close" />
                  </button>
                </div>
              ))
            )}
            <button
              type="button"
              className="ns-icon-btn"
              aria-label="New note tab"
              onClick={() => void create('blank')}
            >
              <Icon name="add" />
            </button>
          </div>

          <div className="ns-mode-toggle" role="tablist" aria-label="Editor modes">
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
                role="tab"
                aria-selected={mode === id}
                className={mode === id ? 'on' : ''}
                onClick={() => setMode(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="ns-editor-actions">
            <button
              type="button"
              className={`ns-insights-toggle${insightsOpen ? ' on' : ''}`}
              onClick={() => setInsightsOpen((v) => !v)}
            >
              <Icon name="auto_awesome" />
              Insights
            </button>
            <button
              type="button"
              className="ns-icon-btn bordered"
              aria-label="Share note"
              disabled={!current}
              onClick={() => void shareNote()}
            >
              <Icon name="ios_share" />
            </button>
            <button
              type="button"
              className="ns-icon-btn bordered"
              aria-label="Note history"
              disabled={!current}
              onClick={() =>
                current
                  ? showToast(
                      `Created ${current.createdAt.slice(0, 10)} · Edited ${current.updatedAt.slice(0, 10)}`,
                    )
                  : undefined
              }
            >
              <Icon name="history" />
            </button>
          </div>
        </div>

        {mode === 'revise' && current && (
          <div className="ns-revise-banner">
            <span>Revision mode — grade yourself when ready.</span>
            <button
              type="button"
              onClick={() => {
                void (async () => {
                  if (!noteId) return
                  if (!current.revision) await scheduleNoteRevision(noteId)
                  showToast('Open Study → Quick / Progressive to revise')
                })()
              }}
            >
              Schedule SM-2
            </button>
          </div>
        )}

        <div className="ns-editor-body">
          <div className="ns-paper-stage" ref={paperScrollRef}>
            {mode === 'read' && current ? (
              <div className="ns-read-chrome" aria-hidden={false}>
                <div
                  className="ns-read-progress"
                  role="progressbar"
                  aria-valuenow={readProgress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Reading progress"
                >
                  <i style={{ width: `${readProgress}%` }} />
                </div>
                <div className="ns-read-cover">
                  <span className="ns-cover-chip" title="Note cover">
                    <Icon name="menu_book" />
                    Cover
                  </span>
                  {noteMastered ? (
                    <span className="ns-mastered-stamp">
                      <Icon name="task_alt" />
                      SM-2 Mastered
                    </span>
                  ) : current.revision ? (
                    <span className="ns-pill">SM-2 Active</span>
                  ) : null}
                  <span className="ns-read-pct">{readProgress}% read</span>
                </div>
              </div>
            ) : null}
            {!noteId || !current ? (
              <div className="ns-editor-empty">
                <Icon name="edit_note" />
                <h3>Pick a note to write</h3>
                <p>
                  Select from the list, or start a blank sheet. Your library,
                  tags, and SM-2 queue stay on the left.
                </p>
                <button
                  type="button"
                  className="ns-new-btn"
                  onClick={() => void create('blank')}
                >
                  <Icon name="edit_square" />
                  New note
                </button>
              </div>
            ) : (
              <VideoNotesPad
                videoId={padVideoId}
                section={current.section || 'Notes'}
                folderTitle="Study notes"
                notes={padNotes}
                ready={ready}
                initialNoteId={noteId}
                embedded
                studioMode={mode}
                standalone={
                  !current || isStandaloneNote(current) || padVideoId === STANDALONE_NOTE_VIDEO_ID
                }
                onEnsureLibrary={async () => ({ id: 'standalone-notes' })}
                onAdd={(input) =>
                  addNote({
                    ...input,
                    videoId: padVideoId,
                    section: input.section || 'Notes',
                  })
                }
                onUpdate={updateNote}
                onRemove={removeNote}
                onRecallGrade={(result) => {
                  if (!noteId) return
                  const qGrade =
                    result === 'remembered' ? 1 : result === 'partial' ? 2 : 0
                  void (async () => {
                    const n = notes.find((x) => x.id === noteId)
                    if (!n?.revision) await scheduleNoteRevision(noteId)
                    await reviewNoteRevision(noteId, qGrade)
                  })()
                }}
              />
            )}
          </div>

          {insightsOpen && (
            <aside className="ns-insights" aria-label="Study insights">
              <div className="ns-insights-head">
                <h3>Study Insights</h3>
                {current?.revision ? (
                  <span className="ns-pill">SM-2 Active</span>
                ) : (
                  <span className="ns-pill soft">Idle</span>
                )}
              </div>

              <article className="ns-insight-card">
                <h4>Key Points</h4>
                {keyPoints.length === 0 ? (
                  <p className="ns-muted">
                    {summaryBlurb ||
                      'Write a few lines — key points will appear here.'}
                  </p>
                ) : (
                  <ul>
                    {keyPoints.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                )}
              </article>

              <article className="ns-insight-card">
                <h4>Recall Queue</h4>
                <p className="ns-muted">
                  {current?.revision
                    ? `Next due ${current.revision.due}`
                    : 'Schedule this note into SM-2 when ready.'}
                </p>
                <div className="ns-insight-actions">
                  <button
                    type="button"
                    className="ns-new-btn"
                    disabled={!current || noteMastered}
                    onClick={() => {
                      if (!noteId || !current) return
                      void (async () => {
                        // Complete the SM-2 cycle in one action → Mastered stamp
                        await updateNote(noteId, {
                          revision: {
                            due: current.revision?.due ?? new Date().toISOString().slice(0, 10),
                            interval: Math.max(21, current.revision?.interval ?? 21),
                            ease: current.revision?.ease ?? 2.5,
                            reps: Math.max(3, (current.revision?.reps ?? 0) + 1),
                          },
                        })
                        showToast('SM-2 Mastered')
                      })()
                    }}
                  >
                    <Icon name="task_alt" />
                    {noteMastered ? 'Mastered' : 'Mark Mastered'}
                  </button>
                  <button
                    type="button"
                    className="ns-ghost-btn"
                    disabled={!current}
                    onClick={() => {
                      if (!current) return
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
                        openNote(n)
                      })
                    }}
                  >
                    <Icon name="quiz" />
                    Send to Practice Drill
                  </button>
                </div>
              </article>

              {(hints.length > 0 || related.length > 0) && (
                <article className="ns-insight-card">
                  <h4>Suggestions</h4>
                  {hints.length > 0 ? (
                    <ul>
                      {hints.map((h) => (
                        <li key={h}>{h}</li>
                      ))}
                    </ul>
                  ) : null}
                  {related.length > 0 && (
                    <div className="ns-related">
                      {related.slice(0, 4).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          className="ns-text-btn"
                          onClick={() => openNote(n)}
                        >
                          {noteTitle(n)}
                        </button>
                      ))}
                    </div>
                  )}
                  {current && (
                    <button
                      type="button"
                      className="ns-ghost-btn"
                      onClick={() =>
                        void addNote({
                          videoId: STANDALONE_NOTE_VIDEO_ID,
                          section: 'Notes',
                          kind: 'revision',
                          titleOverride: `Summary · ${noteTitle(current)}`,
                          linkedNoteIds: [current.id],
                          blocks: [
                            emptyTextBlock(
                              buildSummaryStub(current, noteTitle(current)),
                            ),
                          ],
                        }).then((n) => {
                          showToast('Summary draft created')
                          openNote(n)
                        })
                      }
                    >
                      Generate summary draft
                    </button>
                  )}
                </article>
              )}
            </aside>
          )}
        </div>
      </section>

      <button
        type="button"
        className="ns-fab"
        aria-label="New note"
        onClick={() => void create('blank')}
      >
        <Icon name="edit_square" />
      </button>
    </div>
  )
}

function NoteListCard({
  note,
  active,
  view,
  onOpen,
  onStar,
  onPin,
  onTrash,
  onDuplicate,
  trashMode,
}: {
  note: VideoNoteEntry
  active: boolean
  view: NotesStudioView
  onOpen: () => void
  onStar: () => void
  onPin: () => void
  onTrash: () => void
  onDuplicate: () => void
  trashMode: boolean
}) {
  const due = isRevisionDue(note)
  const words = wordCount(note)
  const isYt = !isStandaloneNote(note)

  const kindLabel = due
    ? 'Recall due'
    : isYt
      ? 'Video'
      : NOTE_KIND_LABELS[note.kind ?? 'blank']

  return (
    <article
      className={`ns-note-card${active ? ' on' : ''}${note.pinned ? ' pinned' : ''}${view === 'compact' ? ' compact' : ''}`}
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
    >
      <div className="ns-note-card-main">
        <header>
          <h3>{noteTitle(note)}</h3>
          <span className="ns-note-card-mark" aria-hidden>
            {note.pinned ? (
              <Icon name="push_pin" />
            ) : due ? (
              <Icon name="psychology" />
            ) : isYt ? (
              <Icon name="smart_display" />
            ) : note.starred ? (
              <Icon name="star" />
            ) : null}
          </span>
        </header>
        {view !== 'compact' && <p>{notePreview(note)}</p>}
        <footer>
          <span className="ns-note-meta">
            {relativeTime(note.updatedAt)}
            {words > 0 ? ` · ${words}w` : ''}
          </span>
          <span className={`ns-badge${due ? ' due' : ''}`}>{kindLabel}</span>
        </footer>
      </div>
      <div
        className="ns-note-card-actions"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <button type="button" title="Star" onClick={onStar}>
          {note.starred ? '★' : '☆'}
        </button>
        <button type="button" title="Pin" onClick={onPin}>
          {note.pinned ? 'Unpin' : 'Pin'}
        </button>
        <button type="button" title="Duplicate" onClick={onDuplicate}>
          Dup
        </button>
        <button
          type="button"
          title={trashMode ? 'Restore' : 'Trash'}
          onClick={onTrash}
        >
          {trashMode ? 'Restore' : 'Trash'}
        </button>
      </div>
    </article>
  )
}
