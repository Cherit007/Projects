import { useEffect, useId, useState } from 'react'
import type { NoteQaPayload } from '../utils/videoNotes'

type CardProps = {
  index: number
  qa: NoteQaPayload
  readOnly?: boolean
  onChange?: (qa: NoteQaPayload) => void
  onRemove?: () => void
}

/** Study Q&A card — reveal / hide answer (mockup). */
export function NoteQaCard({
  index,
  qa,
  readOnly = false,
  onChange,
  onRemove,
}: CardProps) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draftQ, setDraftQ] = useState(qa.question)
  const [draftA, setDraftA] = useState(qa.answer)
  const [draftD, setDraftD] = useState(qa.description ?? '')
  const panelId = useId()

  useEffect(() => {
    setDraftQ(qa.question)
    setDraftA(qa.answer)
    setDraftD(qa.description ?? '')
  }, [qa.question, qa.answer, qa.description])

  const saveEdit = () => {
    const next: NoteQaPayload = {
      question: draftQ.trim(),
      answer: draftA.trim(),
      description: draftD.trim() || undefined,
    }
    if (!next.question || !next.answer) return
    onChange?.(next)
    setEditing(false)
  }

  if (editing && !readOnly) {
    return (
      <section className="an-qa an-qa--edit" aria-label={`Edit Q${index}`}>
        <label className="an-qa-field">
          <span>Question</span>
          <textarea
            rows={2}
            value={draftQ}
            onChange={(e) => setDraftQ(e.target.value)}
            placeholder="How does an oligarchy differ from a totalitarian state?"
          />
        </label>
        <label className="an-qa-field">
          <span>Answer</span>
          <textarea
            rows={3}
            value={draftA}
            onChange={(e) => setDraftA(e.target.value)}
            placeholder="Write the answer…"
          />
        </label>
        <label className="an-qa-field">
          <span>Description (optional)</span>
          <textarea
            rows={2}
            value={draftD}
            onChange={(e) => setDraftD(e.target.value)}
            placeholder="Short hint or context"
          />
        </label>
        <div className="an-qa-edit-actions">
          <button type="button" className="an-qa-save" onClick={saveEdit}>
            Save card
          </button>
          <button
            type="button"
            className="an-qa-cancel"
            onClick={() => {
              setDraftQ(qa.question)
              setDraftA(qa.answer)
              setDraftD(qa.description ?? '')
              setEditing(false)
            }}
          >
            Cancel
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className={`an-qa${open ? ' is-open' : ''}`}>
      <header className="an-qa-head">
        <span className="an-qa-badge" aria-hidden>
          Q{index}
        </span>
        <p className="an-qa-question">{qa.question}</p>
        <button
          type="button"
          className={`an-qa-reveal${open ? ' on' : ''}`}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="material-symbols-outlined" aria-hidden>
            {open ? 'visibility_off' : 'visibility'}
          </span>
          {open ? 'Hide' : 'Reveal Answer'}
        </button>
      </header>

      {open ? (
        <div id={panelId} className="an-qa-body">
          <p className="an-qa-answer">{qa.answer}</p>
          {qa.description?.trim() ? (
            <p className="an-qa-desc">{qa.description.trim()}</p>
          ) : null}
        </div>
      ) : null}

      {!readOnly ? (
        <div className="an-qa-tools">
          <button
            type="button"
            className="an-qa-tool"
            onClick={() => setEditing(true)}
          >
            Edit
          </button>
          {onRemove ? (
            <button
              type="button"
              className="an-qa-tool danger"
              onClick={onRemove}
            >
              Remove
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

type FormProps = {
  open: boolean
  onClose: () => void
  onSubmit: (qa: NoteQaPayload) => void
}

/** Modal to create a Q&A card anywhere in the note. */
export function NoteQaInsertForm({ open, onClose, onSubmit }: FormProps) {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [description, setDescription] = useState('')

  useEffect(() => {
    if (!open) return
    setQuestion('')
    setAnswer('')
    setDescription('')
  }, [open])

  if (!open) return null

  const canSave = question.trim() && answer.trim()

  return (
    <div className="an-qa-modal" role="dialog" aria-label="Add question card">
      <button
        type="button"
        className="an-qa-modal-backdrop"
        aria-label="Close"
        onClick={onClose}
      />
      <div className="an-qa-modal-panel">
        <header className="an-qa-modal-head">
          <strong>Add question</strong>
          <button type="button" className="an-qa-modal-x" onClick={onClose}>
            ×
          </button>
        </header>
        <p className="an-qa-modal-hint">
          Inserts a reveal-answer card at the cursor — same as dropping a
          screenshot mid-note.
        </p>
        <label className="an-qa-field">
          <span>Question</span>
          <textarea
            rows={2}
            autoFocus
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="How does an oligarchy differ from a totalitarian state?"
          />
        </label>
        <label className="an-qa-field">
          <span>Answer</span>
          <textarea
            rows={3}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="Write the answer…"
          />
        </label>
        <label className="an-qa-field">
          <span>Description (optional)</span>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short hint or context"
          />
        </label>
        <div className="an-qa-edit-actions">
          <button
            type="button"
            className="an-qa-save"
            disabled={!canSave}
            onClick={() => {
              if (!canSave) return
              onSubmit({
                question: question.trim(),
                answer: answer.trim(),
                description: description.trim() || undefined,
              })
              onClose()
            }}
          >
            Insert card
          </button>
          <button type="button" className="an-qa-cancel" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
