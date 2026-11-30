import { useMemo, useRef, useState, type ClipboardEvent } from 'react'
import {
  compressNoteImageFile,
  formatNoteClock,
  newNoteId,
  type VideoNoteEntry,
  type VideoNoteImage,
} from '../utils/videoNotes'
import { youtubeWatchUrl } from '../utils/videoLibrary'

type Props = {
  videoId: string
  section: string
  libraryVideoId?: string
  title?: string
  notes: VideoNoteEntry[]
  onAdd: (input: {
    videoId: string
    section: string
    body: string
    libraryVideoId?: string
    timestampSec?: number
    images?: VideoNoteImage[]
  }) => Promise<unknown>
  onRemove: (id: string) => Promise<void>
  /** When external watch is preferred, open YouTube at t= */
  preferExternal?: boolean
  compact?: boolean
}

export function VideoNotebook({
  videoId,
  section,
  libraryVideoId,
  title,
  notes,
  onAdd,
  onRemove,
  preferExternal = true,
  compact = false,
}: Props) {
  const [body, setBody] = useState('')
  const [timeDraft, setTimeDraft] = useState('')
  const [images, setImages] = useState<VideoNoteImage[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const sorted = useMemo(
    () => [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [notes],
  )

  const addFiles = async (files: FileList | File[] | null) => {
    if (!files) return
    setMsg('')
    try {
      const next: VideoNoteImage[] = []
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue
        const dataUrl = await compressNoteImageFile(file)
        next.push({
          id: newNoteId('img'),
          dataUrl,
          createdAt: new Date().toISOString(),
        })
      }
      if (!next.length) {
        setMsg('Paste or pick an image file.')
        return
      }
      setImages((prev) => [...prev, ...next].slice(0, 8))
    } catch {
      setMsg('Could not read that image.')
    }
  }

  const onPaste = (e: ClipboardEvent) => {
    const items = e.clipboardData?.items
    if (!items) return
    const files: File[] = []
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const f = item.getAsFile()
        if (f) files.push(f)
      }
    }
    if (files.length) {
      e.preventDefault()
      void addFiles(files)
    }
  }

  const parseTime = (raw: string): number | undefined => {
    const t = raw.trim()
    if (!t) return undefined
    if (/^\d+$/.test(t)) return Number(t)
    const m = t.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/)
    if (!m) return undefined
    const h = m[1] ? Number(m[1]) : 0
    return h * 3600 + Number(m[2]) * 60 + Number(m[3])
  }

  const save = async () => {
    setBusy(true)
    setMsg('')
    try {
      const timestampSec = parseTime(timeDraft)
      await onAdd({
        videoId,
        section,
        libraryVideoId,
        body,
        timestampSec,
        images,
      })
      setBody('')
      setTimeDraft('')
      setImages([])
      setMsg('Saved.')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={`yt-notebook${compact ? ' compact' : ''}`}>
      <div className="yt-notebook-head">
        <strong>Notebook</strong>
        {title ? <span className="muted-line">{title}</span> : null}
      </div>

      <div className="yt-notebook-composer" onPaste={onPaste}>
        <textarea
          rows={compact ? 3 : 4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write a note… paste a screenshot with Ctrl/Cmd+V"
        />
        <div className="yt-notebook-tools">
          <label>
            <span>Time (optional)</span>
            <input
              type="text"
              value={timeDraft}
              onChange={(e) => setTimeDraft(e.target.value)}
              placeholder="12:40"
            />
          </label>
          <button
            type="button"
            className="ghost"
            onClick={() => fileRef.current?.click()}
          >
            Add screenshot
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              void addFiles(e.target.files)
              e.target.value = ''
            }}
          />
          <button
            type="button"
            className="btn primary"
            disabled={busy}
            onClick={() => void save()}
          >
            {busy ? 'Saving…' : 'Save note'}
          </button>
        </div>
        {images.length > 0 && (
          <div className="yt-notebook-draft-imgs">
            {images.map((img) => (
              <figure key={img.id}>
                <img src={img.dataUrl} alt="" />
                <button
                  type="button"
                  className="ghost"
                  onClick={() =>
                    setImages((prev) => prev.filter((x) => x.id !== img.id))
                  }
                >
                  Remove
                </button>
              </figure>
            ))}
          </div>
        )}
        {msg ? <p className="yt-lookup ok">{msg}</p> : null}
      </div>

      {sorted.length === 0 ? (
        <p className="muted-line">No notes yet for this video.</p>
      ) : (
        <ul className="yt-notebook-list">
          {sorted.map((n) => (
            <li key={n.id}>
              <header>
                <time dateTime={n.createdAt}>
                  {new Date(n.createdAt).toLocaleString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </time>
                {n.timestampSec != null && (
                  <a
                    className="yt-ts-chip"
                    href={youtubeWatchUrl(videoId, {
                      startSec: n.timestampSec,
                    })}
                    target={preferExternal ? '_blank' : undefined}
                    rel="noopener noreferrer"
                  >
                    ▶ {formatNoteClock(n.timestampSec)}
                  </a>
                )}
                <button
                  type="button"
                  className="ghost danger-text"
                  onClick={() => {
                    if (confirm('Delete this note?')) void onRemove(n.id)
                  }}
                >
                  Delete
                </button>
              </header>
              {n.body ? <p>{n.body}</p> : null}
              {n.images.length > 0 && (
                <div className="yt-notebook-imgs">
                  {n.images.map((img) => (
                    <a
                      key={img.id}
                      href={img.dataUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <img src={img.dataUrl} alt="" />
                    </a>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
