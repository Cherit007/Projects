import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuestionBank } from '../hooks/useQuestionBank'
import { useVideoNotes } from '../hooks/useVideoNotes'
import { openNoteHref } from '../utils/noteKnowledge'
import {
  collectHighlights,
  HIGHLIGHT_CATEGORIES,
  type HighlightCategory,
  type NoteHighlight,
} from '../utils/noteHighlights'
import { clozeToBankInput } from '../utils/noteStudy'
import {
  selectionToCloze,
  selectionToFlashcard,
} from '../utils/notePipeline'
import {
  emptyTextBlock,
  STANDALONE_NOTE_VIDEO_ID,
} from '../utils/videoNotes'
import { showToast } from '../utils/toastBus'

export function NotesHighlightsPage() {
  const navigate = useNavigate()
  const { notes, ready, addNote } = useVideoNotes()
  const { addQuestions } = useQuestionBank()
  const [filter, setFilter] = useState<HighlightCategory | 'all'>('all')
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Set<string>>(() => new Set())

  const all = useMemo(
    () =>
      collectHighlights(
        notes.filter((n) => !n.trashedAt && !n.archived),
        openNoteHref,
      ),
    [notes],
  )

  const list = useMemo(() => {
    return all.filter((h) => {
      if (filter !== 'all' && h.category !== filter) return false
      if (!q.trim()) return true
      const hay = `${h.text} ${h.noteTitle}`.toLowerCase()
      return hay.includes(q.trim().toLowerCase())
    })
  }, [all, filter, q])

  const toggle = (id: string) => {
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const selected = list.filter((h) => picked.has(h.id))

  const toFlashcards = async () => {
    const rows = selected.length ? selected : list.slice(0, 12)
    if (!rows.length) {
      showToast('No highlights to convert')
      return
    }
    try {
      const inputs = rows.map((h) => {
        const marked = selectionToCloze(h.text)
        const answer = h.text.includes('—')
          ? h.text.split('—').slice(1).join('—').trim() || h.text
          : h.text
        return clozeToBankInput(
          {
            id: h.id,
            stem: marked.includes('==')
              ? marked.replace(/==([^=]+)==/, '____')
              : `Recall: ${h.text.slice(0, 120)}`,
            answer: answer.slice(0, 120),
            sourceLine: h.text,
          },
          {
            topicId: h.topicIds[0] || 'misc',
            sourceNoteId: h.noteId,
          },
        )
      })
      await addQuestions(inputs)
      showToast(`Sent ${rows.length} to Practice`)
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not add flashcards')
    }
  }

  const toRevisionSheet = async () => {
    const rows = selected.length ? selected : list.slice(0, 20)
    if (!rows.length) return
    const body = `# Revision from highlights

${rows
  .map(
    (h) =>
      `## ${h.noteTitle}\n> [${h.category}]\n${selectionToFlashcard(h.text)}\n`,
  )
  .join('\n')}`
    const note = await addNote({
      videoId: STANDALONE_NOTE_VIDEO_ID,
      section: 'Notes',
      kind: 'revision',
      blocks: [emptyTextBlock(body)],
    })
    showToast('Revision sheet created')
    navigate(openNoteHref(note))
  }

  return (
    <div className="np-hl-page np-hl-page--ref">
      <header className="np-hl-top">
        <div>
          <Link to="/notes" className="np-text-btn">
            ← Notes
          </Link>
          <h1>Highlights</h1>
        </div>
        <button
          type="button"
          className="btn primary np-hl-desktop-cta"
          onClick={() => void toFlashcards()}
        >
          Convert to Flashcards
        </button>
      </header>

      <div className="np-hl-toolbar">
        <input
          className="np-search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search highlights…"
          aria-label="Search highlights"
        />
        <div className="np-hl-filters" role="tablist">
          <button
            type="button"
            className={filter === 'all' ? 'on' : ''}
            onClick={() => setFilter('all')}
          >
            All ({all.length})
          </button>
          <button
            type="button"
            className={filter === 'important' ? 'on' : ''}
            onClick={() => setFilter('important')}
          >
            Important
          </button>
          <button
            type="button"
            className={filter === 'remember' ? 'on' : ''}
            onClick={() => setFilter('remember')}
          >
            Must Remember
          </button>
          {HIGHLIGHT_CATEGORIES.filter(
            (c) => c.id !== 'important' && c.id !== 'remember',
          ).map((c) => (
            <button
              key={c.id}
              type="button"
              className={`np-hl-filter-more${filter === c.id ? ' on' : ''}`}
              onClick={() => setFilter(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {!ready ? (
        <p className="muted-line">Loading…</p>
      ) : list.length === 0 ? (
        <p className="empty-inline">
          No highlights yet. Use ==marks== or /important callouts while writing.
        </p>
      ) : (
        <ul className="np-hl-list">
          {list.map((h) => (
            <HighlightRow
              key={h.id}
              h={h}
              checked={picked.has(h.id)}
              onToggle={() => toggle(h.id)}
            />
          ))}
        </ul>
      )}

      <div className="np-hl-dock">
        <button
          type="button"
          className="np-text-btn"
          onClick={() => void toRevisionSheet()}
        >
          Revision sheet
        </button>
        <button
          type="button"
          className="btn primary np-hl-dock-cta"
          onClick={() => void toFlashcards()}
        >
          Convert to Flashcards
        </button>
      </div>
    </div>
  )
}

function HighlightRow({
  h,
  checked,
  onToggle,
}: {
  h: NoteHighlight
  checked: boolean
  onToggle: () => void
}) {
  return (
    <li className={`np-hl-row np-hl-${h.category}`}>
      <label className="check">
        <input type="checkbox" checked={checked} onChange={onToggle} />
        <span className="sr-only">Select</span>
      </label>
      <div>
        <p className="np-hl-text">{h.text}</p>
        <p className="np-meta">
          {HIGHLIGHT_CATEGORIES.find((c) => c.id === h.category)?.label} ·{' '}
          <Link to={h.href}>{h.noteTitle}</Link>
        </p>
        <p className="np-meta muted-line">{selectionToCloze(h.text).slice(0, 60)}</p>
      </div>
    </li>
  )
}
