import { useMemo, useRef, useState, type ClipboardEvent } from 'react'
import { NoteBlocksRead } from './NoteRichText'
import {
  blocksHaveContent,
  compressNoteImageFile,
  emptyDraftBlocks,
  formatNoteClock,
  insertImageAfterText,
  newNoteId,
  noteBlocks,
  parseNoteTime,
  type VideoNoteBlock,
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
    body?: string
    libraryVideoId?: string
    timestampSec?: number
    images?: VideoNoteImage[]
    blocks?: VideoNoteBlock[]
  }) => Promise<unknown>
  onRemove: (id: string) => Promise<void>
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
  const [blocks, setBlocks] = useState<VideoNoteBlock[]>(() => emptyDraftBlocks())
  const [timeDraft, setTimeDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [activeTextId, setActiveTextId] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const sorted = useMemo(
    () => [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [notes],
  )

  const setText = (id: string, text: string) => {
    setBlocks((prev) =>
      prev.map((b) => (b.id === id && b.type === 'text' ? { ...b, text } : b)),
    )
  }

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
      // Paste at caret in the focused textarea when possible
      let caret: number | null = null
      const active = document.activeElement
      if (
        active instanceof HTMLTextAreaElement &&
        activeTextId &&
        active.dataset.blockId === activeTextId
      ) {
        caret = active.selectionStart
      }
      setBlocks((prev) => {
        const result = insertImageAfterText(prev, activeTextId, next, caret)
        setActiveTextId(result.focusTextId)
        return result.blocks
      })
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

  const save = async () => {
    setBusy(true)
    setMsg('')
    try {
      await onAdd({
        videoId,
        section,
        libraryVideoId,
        timestampSec: parseNoteTime(timeDraft),
        blocks,
      })
      const fresh = emptyDraftBlocks()
      setBlocks(fresh)
      setActiveTextId(fresh[0]?.id ?? null)
      setTimeDraft('')
      setMsg('Saved.')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  const firstTextId = blocks.find((b) => b.type === 'text')?.id

  return (
    <div className={`yt-notebook${compact ? ' compact' : ''}`}>
      <div className="yt-notebook-head">
        <strong>Notebook</strong>
        {title ? <span className="muted-line">{title}</span> : null}
      </div>

      <div className="yt-notebook-composer" onPaste={onPaste}>
        <div className="yt-notebook-blocks">
          {blocks.map((b) => {
            if (b.type === 'text') {
              return (
                <textarea
                  key={b.id}
                  data-block-id={b.id}
                  rows={compact ? 2 : 3}
                  value={b.text}
                  onFocus={() => setActiveTextId(b.id)}
                  onChange={(e) => setText(b.id, e.target.value)}
                  placeholder={
                    b.id === firstTextId
                      ? 'Write a note… paste a screenshot with Ctrl/Cmd+V'
                      : 'Notes under this screenshot…'
                  }
                />
              )
            }
            if (b.type === 'qa') {
              return (
                <div key={b.id} className="yt-notebook-qa">
                  <strong>Q.</strong> {b.qa.question}
                  <em> A. {b.qa.answer}</em>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() =>
                      setBlocks((prev) => {
                        const next = prev.filter((x) => x.id !== b.id)
                        return next.length ? next : emptyDraftBlocks()
                      })
                    }
                  >
                    Remove
                  </button>
                </div>
              )
            }
            return (
              <figure key={b.id} className="yt-notebook-shot">
                <img src={b.image.dataUrl} alt="" />
                <button
                  type="button"
                  className="ghost"
                  onClick={() =>
                    setBlocks((prev) => {
                      const next = prev.filter((x) => x.id !== b.id)
                      return next.length ? next : emptyDraftBlocks()
                    })
                  }
                >
                  Remove
                </button>
              </figure>
            )
          })}
        </div>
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
            disabled={busy || !blocksHaveContent(blocks)}
            onClick={() => void save()}
          >
            {busy ? 'Saving…' : 'Save note'}
          </button>
        </div>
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
              <NoteBlocksRead blocks={noteBlocks(n)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
