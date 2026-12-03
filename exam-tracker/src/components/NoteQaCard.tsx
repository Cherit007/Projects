import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  newNoteId,
  qaIsComplete,
  type NoteQaPayload,
  type VideoNoteImage,
} from '../utils/videoNotes'
import {
  captureFrameForSnip,
  getTabCaptureStream,
  type CaptureFrame,
} from '../utils/videoFrameCapture'
import { getYouTubePlayerBridge } from '../utils/youtubePlayerBridge'
import { VideoFrameSnip } from './VideoFrameSnip'

function pausePlayerQuietly() {
  try {
    getYouTubePlayerBridge()?.pause()
  } catch {
    /* ignore */
  }
}

function dataUrlToQaImage(dataUrl: string, caption: string): VideoNoteImage {
  return {
    id: newNoteId('img'),
    dataUrl,
    createdAt: new Date().toISOString(),
    caption,
  }
}

type CardProps = {
  index: number
  qa: NoteQaPayload
  readOnly?: boolean
  onChange?: (qa: NoteQaPayload) => void
  onRemove?: () => void
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

async function fileToQaImage(file: File): Promise<VideoNoteImage | null> {
  if (!file.type.startsWith('image/')) return null
  const dataUrl = await readFileAsDataUrl(file)
  if (!dataUrl.startsWith('data:')) return null
  return {
    id: newNoteId('img'),
    dataUrl,
    createdAt: new Date().toISOString(),
    caption: file.name || 'Q&A image',
  }
}

function imageSrc(img?: VideoNoteImage): string {
  return img?.dataUrl || ''
}

function QaMedia({
  text,
  image,
  textClass,
}: {
  text: string
  image?: VideoNoteImage
  textClass: string
}) {
  const src = imageSrc(image)
  return (
    <div className="an-qa-media">
      {text.trim() ? <p className={textClass}>{text.trim()}</p> : null}
      {src ? (
        <img className="an-qa-shot" src={src} alt="" draggable={false} />
      ) : null}
    </div>
  )
}

type SideDraft = {
  text: string
  image?: VideoNoteImage
}

function QaSideFields({
  label,
  placeholder,
  rows,
  value,
  onChange,
  autoFocus,
  allowVideoSnip = true,
}: {
  label: string
  placeholder: string
  rows: number
  value: SideDraft
  onChange: (next: SideDraft) => void
  autoFocus?: boolean
  /** Freeze / crop from the playing video (same whiteboard snip as notes). */
  allowVideoSnip?: boolean
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [snipOpen, setSnipOpen] = useState(false)
  const [snipFrame, setSnipFrame] = useState<CaptureFrame | null>(null)
  const [snipStarting, setSnipStarting] = useState(false)
  const src = imageSrc(value.image)

  const openFromVideo = () => {
    if (snipStarting) return
    setSnipStarting(true)
    pausePlayerQuietly()
    // Start Allow / reuse stream on the click gesture (before any await gap)
    void getTabCaptureStream().catch(() => null)
    // Hide Q&A chrome before tab freeze so the still has no form buttons
    document.documentElement.classList.add('yt-frame-capturing')
    void (async () => {
      try {
        const frame = await captureFrameForSnip({ keepPaused: true })
        setSnipFrame(frame)
        setSnipOpen(true)
      } catch {
        setSnipFrame(null)
        setSnipOpen(true)
      } finally {
        document.documentElement.classList.remove('yt-frame-capturing')
        setSnipStarting(false)
        pausePlayerQuietly()
      }
    })()
  }

  return (
    <div className="an-qa-field">
      <span>{label}</span>
      <textarea
        rows={rows}
        autoFocus={autoFocus}
        value={value.text}
        onChange={(e) => onChange({ ...value, text: e.target.value })}
        placeholder={placeholder}
      />
      <div className="an-qa-img-row">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            try {
              const img = await fileToQaImage(file)
              if (img) onChange({ ...value, image: img })
            } catch {
              /* ignore bad file */
            }
          }}
        />
        {allowVideoSnip ? (
          <button
            type="button"
            className="an-qa-img-btn"
            title="Freeze and crop from the video"
            disabled={snipStarting}
            onClick={() => openFromVideo()}
          >
            <span className="material-symbols-outlined" aria-hidden>
              crop
            </span>
            {snipStarting ? 'Freezing…' : 'From video'}
          </button>
        ) : null}
        <button
          type="button"
          className="an-qa-img-btn"
          onClick={() => fileRef.current?.click()}
        >
          <span className="material-symbols-outlined" aria-hidden>
            image
          </span>
          {src ? 'Upload' : 'Upload image'}
        </button>
        {src ? (
          <button
            type="button"
            className="an-qa-img-btn danger"
            onClick={() => onChange({ ...value, image: undefined })}
          >
            Remove image
          </button>
        ) : null}
      </div>
      {src ? (
        <img className="an-qa-shot an-qa-shot--draft" src={src} alt="" />
      ) : null}
      <p className="an-qa-side-hint">
        Text, image from video, upload, or both
      </p>
      {snipOpen ? (
        <VideoFrameSnip
          initialFrame={snipFrame}
          autoCapture={false}
          onCancel={() => {
            setSnipOpen(false)
            setSnipFrame(null)
          }}
          onCapture={(dataUrl) => {
            onChange({
              ...value,
              image: dataUrlToQaImage(dataUrl, `${label} snip`),
            })
            setSnipOpen(false)
            setSnipFrame(null)
          }}
        />
      ) : null}
    </div>
  )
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
  const [draftQ, setDraftQ] = useState<SideDraft>({
    text: qa.question,
    image: qa.questionImage,
  })
  const [draftA, setDraftA] = useState<SideDraft>({
    text: qa.answer,
    image: qa.answerImage,
  })
  const [draftD, setDraftD] = useState(qa.description ?? '')
  const panelId = useId()

  useEffect(() => {
    setDraftQ({ text: qa.question, image: qa.questionImage })
    setDraftA({ text: qa.answer, image: qa.answerImage })
    setDraftD(qa.description ?? '')
  }, [
    qa.question,
    qa.answer,
    qa.description,
    qa.questionImage,
    qa.answerImage,
  ])

  const saveEdit = () => {
    const next: NoteQaPayload = {
      question: draftQ.text.trim(),
      answer: draftA.text.trim(),
      description: draftD.trim() || undefined,
      ...(draftQ.image ? { questionImage: draftQ.image } : {}),
      ...(draftA.image ? { answerImage: draftA.image } : {}),
    }
    if (!qaIsComplete(next)) return
    onChange?.(next)
    setEditing(false)
  }

  if (editing && !readOnly) {
    return (
      <section className="an-qa an-qa--edit" aria-label={`Edit Q${index}`}>
        <QaSideFields
          label="Question"
          placeholder="Type the question — or add an image"
          rows={2}
          value={draftQ}
          onChange={setDraftQ}
          autoFocus
        />
        <QaSideFields
          label="Answer"
          placeholder="Write the answer — or add an image"
          rows={3}
          value={draftA}
          onChange={setDraftA}
        />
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
          <button
            type="button"
            className="an-qa-save"
            disabled={!qaIsComplete({
              question: draftQ.text,
              answer: draftA.text,
              questionImage: draftQ.image,
              answerImage: draftA.image,
            })}
            onClick={saveEdit}
          >
            Save card
          </button>
          <button
            type="button"
            className="an-qa-cancel"
            onClick={() => {
              setDraftQ({ text: qa.question, image: qa.questionImage })
              setDraftA({ text: qa.answer, image: qa.answerImage })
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
        <div className="an-qa-question-wrap">
          <QaMedia
            text={qa.question}
            image={qa.questionImage}
            textClass="an-qa-question"
          />
        </div>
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
          <QaMedia
            text={qa.answer}
            image={qa.answerImage}
            textClass="an-qa-answer"
          />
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
  const [question, setQuestion] = useState<SideDraft>({ text: '' })
  const [answer, setAnswer] = useState<SideDraft>({ text: '' })
  const [description, setDescription] = useState('')

  useEffect(() => {
    if (!open) return
    setQuestion({ text: '' })
    setAnswer({ text: '' })
    setDescription('')
  }, [open])

  if (!open) return null

  const draft: NoteQaPayload = {
    question: question.text,
    answer: answer.text,
    questionImage: question.image,
    answerImage: answer.image,
  }
  const canSave = qaIsComplete(draft)

  // Portal to <body> so position:fixed is not trapped by the notes pane
  return createPortal(
    <div className="an-qa-modal" role="dialog" aria-modal="true" aria-label="Add question card">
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
        <div className="an-qa-modal-body">
          <p className="an-qa-modal-hint">
            Inserts a reveal-answer card at the cursor. Question and answer can
            each be text, a video snip, an upload, or both.
          </p>
          <QaSideFields
            label="Question"
            placeholder="Type the question — or add an image"
            rows={2}
            value={question}
            onChange={setQuestion}
            autoFocus
          />
          <QaSideFields
            label="Answer"
            placeholder="Write the answer — or add an image"
            rows={3}
            value={answer}
            onChange={setAnswer}
          />
          <label className="an-qa-field">
            <span>Description (optional)</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short hint or context"
            />
          </label>
        </div>
        <div className="an-qa-edit-actions an-qa-modal-actions">
          <button
            type="button"
            className="an-qa-save"
            disabled={!canSave}
            onClick={() => {
              if (!canSave) return
              onSubmit({
                question: question.text.trim(),
                answer: answer.text.trim(),
                description: description.trim() || undefined,
                ...(question.image ? { questionImage: question.image } : {}),
                ...(answer.image ? { answerImage: answer.image } : {}),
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
    </div>,
    document.body,
  )
}
