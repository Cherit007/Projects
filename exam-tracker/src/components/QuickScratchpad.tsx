import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { TOPICS } from '../data/topics'
import {
  emptyTextBlock,
  newNoteId,
  NOTE_SCHEMA_VERSION,
  STANDALONE_NOTE_VIDEO_ID,
  type VideoNoteEntry,
} from '../utils/videoNotes'
import { putVideoNote } from '../utils/videoNotesDb'
import { scheduleNotesCloudSave } from '../utils/notesCloudSync'

function autoTagFromPath(pathname: string, search: string): {
  label: string
  tags: string[]
  topicIds: string[]
  section: string
} {
  const q = new URLSearchParams(search)
  if (pathname.startsWith('/topics')) {
    const topicId = q.get('topic') || pathname.split('/')[2]
    const topic = TOPICS.find((t) => t.id === topicId)
    if (topic) {
      return {
        label: `${topic.title} · GS`,
        tags: [topic.title.split(' ')[0] || 'Topic'],
        topicIds: [topic.id],
        section: 'Quick Notes',
      }
    }
    return {
      label: 'Topics',
      tags: ['Topics'],
      topicIds: [],
      section: 'Quick Notes',
    }
  }
  if (pathname.startsWith('/pdf')) {
    return {
      label: 'PDF · Study',
      tags: ['PDF'],
      topicIds: [],
      section: 'Quick Notes',
    }
  }
  if (pathname.startsWith('/practice')) {
    return {
      label: 'Practice · Drill',
      tags: ['Practice'],
      topicIds: [],
      section: 'Quick Notes',
    }
  }
  if (pathname.startsWith('/youtube')) {
    return {
      label: 'YouTube · Watch',
      tags: ['YouTube'],
      topicIds: [],
      section: 'Quick Notes',
    }
  }
  if (pathname.startsWith('/notes')) {
    return {
      label: 'Notes · Studio',
      tags: ['Notes'],
      topicIds: [],
      section: 'Quick Notes',
    }
  }
  return {
    label: 'Inbox',
    tags: ['Quick'],
    topicIds: [],
    section: 'Quick Notes',
  }
}

type Props = {
  open: boolean
  onClose: () => void
  onSaved?: (note: VideoNoteEntry) => void
}

export function QuickScratchpad({ open, onClose, onSaved }: Props) {
  const location = useLocation()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [flash, setFlash] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const ctx = useMemo(
    () => autoTagFromPath(location.pathname, location.search),
    [location.pathname, location.search],
  )

  useEffect(() => {
    if (!open) return
    const t = window.setTimeout(() => inputRef.current?.focus(), 40)
    return () => window.clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const save = useCallback(async () => {
    const line = text.trim()
    if (!line || busy) return
    setBusy(true)
    try {
      const now = new Date().toISOString()
      const note: VideoNoteEntry = {
        id: newNoteId('qn'),
        videoId: STANDALONE_NOTE_VIDEO_ID,
        section: ctx.section,
        body: line,
        images: [],
        blocks: [emptyTextBlock(line)],
        topicIds: ctx.topicIds.length ? ctx.topicIds : undefined,
        tags: ctx.tags,
        kind: 'blank',
        schemaVersion: NOTE_SCHEMA_VERSION,
        createdAt: now,
        updatedAt: now,
        titleOverride: line.slice(0, 72),
      }
      await putVideoNote(note)
      scheduleNotesCloudSave(note)
      setText('')
      setFlash('Saved to Quick Notes')
      onSaved?.(note)
      window.setTimeout(() => setFlash(''), 1600)
    } catch (e) {
      setFlash(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }, [text, busy, ctx, onSaved])

  if (!open) return null

  return (
    <aside className="qs-pad" role="dialog" aria-label="Quick Scratchpad">
      <header className="qs-pad-head">
        <div className="qs-pad-title">
          <span className="qs-bolt" aria-hidden>
            ⚡
          </span>
          <strong>Quick Scratchpad</strong>
        </div>
        <button
          type="button"
          className="qs-close"
          aria-label="Close scratchpad"
          onClick={onClose}
        >
          ×
        </button>
      </header>
      <p className="qs-auto">
        Auto-tagged: <strong>{ctx.label}</strong>
      </p>
      <input
        ref={inputRef}
        className="qs-input"
        type="text"
        placeholder="Jot 1-line note from any page."
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            void save()
          }
        }}
      />
      <button
        type="button"
        className="qs-save"
        disabled={busy || !text.trim()}
        onClick={() => void save()}
      >
        {busy ? 'Saving…' : 'Save to Quick Notes'}
      </button>
      {flash ? <p className="qs-flash">{flash}</p> : null}
    </aside>
  )
}

/** Global ⌘. / Ctrl+. listener + toolbar button host. */
export function useQuickScratchpadShortcut(
  _open: boolean,
  setOpen: (v: boolean | ((p: boolean) => boolean)) => void,
) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return
      if (e.key !== '.' && e.code !== 'Period') return
      const t = e.target as HTMLElement | null
      // Allow from inputs too — scratchpad is global capture
      if (t?.closest?.('.qs-pad')) return
      e.preventDefault()
      e.stopPropagation()
      setOpen((v) => !v)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [setOpen])
}
