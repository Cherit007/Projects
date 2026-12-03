import { useEffect, useMemo, useRef, useState } from 'react'
import {
  formatNoteClock,
  noteTitle,
  type VideoNoteEntry,
} from '../utils/videoNotes'

type Props = {
  currentId: string | null
  currentLabel: string
  /** Current watch video — marks notes from Part 1 / other ids. */
  videoId?: string
  notes: VideoNoteEntry[]
  onContinue: (note: VideoNoteEntry) => void
  onFresh: () => void
  /** Mockup-style Continue / Fresh pills beside the title. */
  showActionPills?: boolean
}

/**
 * Pad title dropdown — continue an existing section note or start fresh.
 */
export function NoteContinueMenu({
  currentId,
  currentLabel,
  videoId,
  notes,
  onContinue,
  onFresh,
  showActionPills = false,
}: Props) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  const rows = useMemo(
    () =>
      [...notes]
        .filter((n) => !n.trashedAt && !n.archived)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 24),
    [notes],
  )

  const latest = rows[0] ?? null

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const continueLatest = () => {
    if (latest && latest.id !== currentId) {
      onContinue(latest)
      return
    }
    if (!currentId && latest) {
      onContinue(latest)
      return
    }
    setOpen(true)
  }

  return (
    <div
      className={`an-note-switch${open ? ' is-open' : ''}${
        showActionPills ? ' an-note-switch--pills' : ''
      }`}
      ref={rootRef}
    >
      <button
        type="button"
        className="an-note-switch-btn"
        aria-expanded={open}
        aria-haspopup="listbox"
        title="Continue an existing note or start fresh"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="an-note-switch-label">{currentLabel}</span>
        <span className="an-note-switch-caret" aria-hidden>
          ▾
        </span>
      </button>

      {showActionPills ? (
        <div className="an-note-switch-pills" role="group" aria-label="Note actions">
          <button
            type="button"
            className="an-note-pill an-note-pill--continue"
            onClick={continueLatest}
            title="Continue the latest note in this section"
          >
            Continue
          </button>
          <button
            type="button"
            className={`an-note-pill an-note-pill--fresh${!currentId ? ' on' : ''}`}
            onClick={onFresh}
            title="Start a fresh note sheet"
          >
            Fresh
          </button>
        </div>
      ) : null}

      {open && (
        <div
          className="an-note-switch-menu"
          role="listbox"
          aria-label="Continue or fresh note"
        >
          <button
            type="button"
            role="option"
            className={`an-note-switch-opt fresh${
              !currentId ? ' on' : ''
            }`}
            aria-selected={!currentId}
            onClick={() => {
              setOpen(false)
              onFresh()
            }}
          >
            <strong>Fresh note</strong>
            <em>Start a new sheet for this video</em>
          </button>
          {rows.length > 0 && (
            <p className="an-note-switch-hint">Continue existing</p>
          )}
          {rows.map((n) => {
            const on = n.id === currentId
            const when = new Date(n.updatedAt).toLocaleString(undefined, {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
            return (
              <button
                key={n.id}
                type="button"
                role="option"
                className={`an-note-switch-opt${on ? ' on' : ''}`}
                aria-selected={on}
                onClick={() => {
                  setOpen(false)
                  if (!on) onContinue(n)
                }}
              >
                <strong>{noteTitle(n)}</strong>
                <em>
                  {when}
                  {n.timestampSec != null
                    ? ` · ${formatNoteClock(n.timestampSec)}`
                    : ''}
                  {videoId && n.videoId && n.videoId !== videoId
                    ? ' · earlier part'
                    : ''}
                </em>
              </button>
            )
          })}
          {rows.length === 0 && (
            <p className="an-note-switch-empty">
              No earlier notes in this section yet
            </p>
          )}
        </div>
      )}
    </div>
  )
}
