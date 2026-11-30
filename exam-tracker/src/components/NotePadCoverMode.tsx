import { useEffect, useMemo, useState } from 'react'
import {
  extractClozesFromNote,
  type ClozeItem,
} from '../utils/noteStudy'
import { noteTitle, type VideoNoteEntry } from '../utils/videoNotes'

type Card = ClozeItem & { noteTitle: string }

type Props = {
  notes: VideoNoteEntry[]
  onClose: () => void
}

/**
 * Full-screen cover/reveal study: one cloze at a time with progress.
 */
export function NotePadCoverMode({ notes, onClose }: Props) {
  const deck = useMemo(() => {
    const out: Card[] = []
    for (const n of notes) {
      const title = noteTitle(n)
      for (const c of extractClozesFromNote(n)) {
        out.push({ ...c, noteTitle: title })
      }
    }
    return out
  }, [notes])

  const [order, setOrder] = useState<number[]>([])
  const [cursor, setCursor] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [cleared, setCleared] = useState(0)

  useEffect(() => {
    setOrder(deck.map((_, i) => i))
    setCursor(0)
    setRevealed(false)
    setCleared(0)
  }, [deck])

  const total = deck.length
  const remaining = order.length - cursor
  const done = total > 0 && remaining <= 0
  const card = !done && order[cursor] != null ? deck[order[cursor]!] : null
  const progress =
    total === 0 ? 0 : Math.round((cleared / total) * 100)

  const advance = (knew: boolean) => {
    if (order[cursor] == null) return
    setRevealed(false)
    if (knew) {
      setCleared((c) => c + 1)
      setCursor((c) => c + 1)
      return
    }
    // Push weak card to the end
    const i = order[cursor]!
    setOrder((prev) => [...prev.slice(0, cursor), ...prev.slice(cursor + 1), i])
  }

  if (!total) {
    return (
      <div className="an-cover" role="dialog" aria-label="Cover study">
        <header className="an-cover-top">
          <strong>Cover mode</strong>
          <button type="button" className="an-cover-close" onClick={onClose}>
            Done
          </button>
        </header>
        <p className="an-cover-empty">
          No ==highlights== yet. Mark answers in a note, then come back.
        </p>
      </div>
    )
  }

  if (done) {
    return (
      <div className="an-cover" role="dialog" aria-label="Cover study">
        <header className="an-cover-top">
          <strong>Cover mode</strong>
          <button type="button" className="an-cover-close" onClick={onClose}>
            Done
          </button>
        </header>
        <div className="an-cover-done">
          <p>
            Nice — you cleared {total} tape{total === 1 ? '' : 's'}.
          </p>
          <button type="button" className="an-cover-primary" onClick={onClose}>
            Back to notes
          </button>
          <button
            type="button"
            className="an-cover-ghost"
            onClick={() => {
              setOrder(deck.map((_, i) => i))
              setCursor(0)
              setRevealed(false)
              setCleared(0)
            }}
          >
            Run again
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="an-cover" role="dialog" aria-label="Cover study">
      <header className="an-cover-top">
        <strong>Cover mode</strong>
        <span className="an-cover-count">
          {cleared + 1} / {total}
        </span>
        <button type="button" className="an-cover-close" onClick={onClose}>
          Done
        </button>
      </header>
      <div className="an-cover-progress" aria-hidden>
        <i style={{ width: `${progress}%` }} />
      </div>
      {card && (
        <div className="an-cover-card">
          <p className="an-cover-from">{card.noteTitle}</p>
          <p className="an-cover-stem">{card.stem}</p>
          <button
            type="button"
            className={`an-cover-tape${revealed ? ' open' : ''}`}
            onClick={() => setRevealed(true)}
          >
            {revealed ? card.answer : 'Tap to reveal'}
          </button>
          {revealed && (
            <div className="an-cover-actions">
              <button
                type="button"
                className="an-cover-again"
                onClick={() => advance(false)}
              >
                Again
              </button>
              <button
                type="button"
                className="an-cover-knew"
                onClick={() => advance(true)}
              >
                Knew
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
