import { useEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useProgress } from '../hooks/useProgress'
import { useVideoNotes } from '../hooks/useVideoNotes'
import {
  VIDEO_SECTION_SUGGESTIONS,
  canonicalizeVideoSection,
  fetchYoutubeDetails,
  parseYouTubeId,
  youtubeWatchUrl,
} from '../utils/videoLibrary'
import {
  buildCaptureBookmarklet,
  compressNoteImageFile,
  formatNoteClock,
  newNoteId,
  type VideoNoteImage,
} from '../utils/videoNotes'

/**
 * Notes capture — full page or Apple Notes–style floating pad (?pad=1).
 * Deep link: /youtube/capture?v=VIDEO_ID&t=120&section=GK%20Static&pad=1
 */
export function VideoNotesCapturePage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { videoLibrary, addVideo, updateVideo } = useProgress()
  const { ready, notesForVideo, addNote, removeNote } = useVideoNotes()

  const pad = params.get('pad') === '1'
  const [urlDraft, setUrlDraft] = useState('')
  const [section, setSection] = useState('GK Static')
  const [lookup, setLookup] = useState('')
  const [bookmarkCopied, setBookmarkCopied] = useState(false)
  const [body, setBody] = useState('')
  const [timeDraft, setTimeDraft] = useState('')
  const [images, setImages] = useState<VideoNoteImage[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const editorRef = useRef<HTMLTextAreaElement>(null)

  const paramV = params.get('v') || ''
  const paramT = params.get('t')
  const paramSection = params.get('section')

  useEffect(() => {
    if (paramV) setUrlDraft(`https://www.youtube.com/watch?v=${paramV}`)
    if (paramSection) setSection(canonicalizeVideoSection(paramSection))
  }, [paramV, paramSection])

  useEffect(() => {
    if (pad) {
      document.title = 'Notes'
      window.setTimeout(() => editorRef.current?.focus(), 120)
    }
  }, [pad])

  const videoId = useMemo(
    () =>
      parseYouTubeId(urlDraft) ||
      (paramV.match(/^[\w-]{11}$/) ? paramV : null),
    [urlDraft, paramV],
  )

  const libraryHit = useMemo(
    () =>
      videoId
        ? (videoLibrary.find((v) => v.videoId === videoId) ?? null)
        : null,
    [videoLibrary, videoId],
  )

  useEffect(() => {
    if (libraryHit?.section) {
      setSection(canonicalizeVideoSection(libraryHit.section))
    }
  }, [libraryHit?.id, libraryHit?.section])

  const timestampSec = useMemo(() => {
    if (!paramT) return undefined
    const n = Number(paramT)
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined
  }, [paramT])

  useEffect(() => {
    if (timestampSec != null) {
      setTimeDraft((prev) => (prev ? prev : formatNoteClock(timestampSec)))
    }
  }, [timestampSec])

  const ensureLibraryRow = async () => {
    if (!videoId) throw new Error('Paste a valid YouTube link first.')
    if (libraryHit) {
      const sec = canonicalizeVideoSection(section)
      if (canonicalizeVideoSection(libraryHit.section) !== sec) {
        updateVideo(libraryHit.id, { section: sec })
      }
      return libraryHit
    }
    setLookup('Fetching title…')
    const details = await fetchYoutubeDetails(videoId)
    const created = addVideo({
      title: details?.title || `YouTube ${videoId}`,
      section: canonicalizeVideoSection(section),
      url: youtubeWatchUrl(videoId),
      channel: details?.channel,
    })
    setLookup('')
    if (!created) throw new Error('Could not add video to library.')
    return created
  }

  const sectionOptions = useMemo(() => {
    const set = new Set<string>(VIDEO_SECTION_SUGGESTIONS)
    set.add(canonicalizeVideoSection(section))
    for (const v of videoLibrary) set.add(canonicalizeVideoSection(v.section))
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [videoLibrary, section])

  const videoNotes = videoId ? notesForVideo(videoId) : []
  const selected =
    videoNotes.find((n) => n.id === selectedId) ?? videoNotes[0] ?? null

  const addFiles = async (files: FileList | File[] | null) => {
    if (!files) return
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
      if (next.length) setImages((prev) => [...prev, ...next].slice(0, 8))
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
    if (!videoId) return
    setBusy(true)
    setMsg('')
    try {
      const row = await ensureLibraryRow()
      const note = await addNote({
        videoId,
        section: canonicalizeVideoSection(section),
        libraryVideoId: row.id,
        body,
        timestampSec: parseTime(timeDraft) ?? timestampSec,
        images,
      })
      setBody('')
      setImages([])
      setSelectedId(note.id)
      setMsg('Saved')
      window.setTimeout(() => setMsg(''), 1200)
      editorRef.current?.focus()
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  const copyBookmarklet = async () => {
    try {
      await navigator.clipboard.writeText(buildCaptureBookmarklet())
      setBookmarkCopied(true)
      window.setTimeout(() => setBookmarkCopied(false), 2000)
    } catch {
      setLookup('Could not copy bookmarklet.')
    }
  }

  const folderTitle =
    libraryHit?.title ||
    (videoId ? 'New note' : 'Notes')

  if (pad) {
    return (
      <div className="an-pad" onPaste={onPaste}>
        <header className="an-pad-top">
          <div className="an-pad-folder">
            <span className="an-pad-dot" aria-hidden />
            <div>
              <strong>{folderTitle}</strong>
              <em>{canonicalizeVideoSection(section)}</em>
            </div>
          </div>
          <div className="an-pad-top-actions">
            {videoId && (
              <a
                href={youtubeWatchUrl(videoId, { startSec: timestampSec })}
                target="_blank"
                rel="noopener noreferrer"
                className="an-pad-link"
              >
                YouTube
              </a>
            )}
            <button
              type="button"
              className="an-pad-done"
              disabled={busy || (!body.trim() && !images.length)}
              onClick={() => void save()}
            >
              {busy ? '…' : 'Done'}
            </button>
          </div>
        </header>

        {!videoId ? (
          <div className="an-pad-empty">
            <p>Paste a YouTube link to start.</p>
            <input
              type="url"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder="youtube.com/watch?v=…"
            />
          </div>
        ) : (
          <>
            <div className="an-pad-composer">
              <textarea
                ref={editorRef}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Start a new note…"
                rows={8}
              />
              <div className="an-pad-tools">
                <input
                  type="text"
                  value={timeDraft}
                  onChange={(e) => setTimeDraft(e.target.value)}
                  placeholder="12:40"
                  aria-label="Timestamp"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                >
                  Photo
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
                {msg ? <span className="an-pad-msg">{msg}</span> : null}
              </div>
              {images.length > 0 && (
                <div className="an-pad-draft-imgs">
                  {images.map((img) => (
                    <button
                      key={img.id}
                      type="button"
                      className="an-pad-thumb"
                      onClick={() =>
                        setImages((prev) =>
                          prev.filter((x) => x.id !== img.id),
                        )
                      }
                      title="Remove"
                    >
                      <img src={img.dataUrl} alt="" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="an-pad-list" role="list">
              {!ready ? (
                <p className="an-pad-hint">Loading…</p>
              ) : videoNotes.length === 0 ? (
                <p className="an-pad-hint">
                  No notes yet — type above and tap Done. Paste screenshots with
                  Ctrl/Cmd+V.
                </p>
              ) : (
                videoNotes.map((n) => {
                  const title =
                    n.body.trim().split('\n')[0]?.slice(0, 72) || 'Photo note'
                  const preview = n.body.trim().split('\n').slice(1).join(' ')
                  return (
                    <button
                      key={n.id}
                      type="button"
                      role="listitem"
                      className={`an-pad-row${
                        selected?.id === n.id ? ' active' : ''
                      }`}
                      onClick={() => setSelectedId(n.id)}
                    >
                      <strong>{title || 'Untitled'}</strong>
                      <span>
                        {new Date(n.createdAt).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })}
                        {n.timestampSec != null
                          ? ` · ${formatNoteClock(n.timestampSec)}`
                          : ''}
                        {preview ? ` — ${preview.slice(0, 80)}` : ''}
                      </span>
                      {n.images[0] && (
                        <img src={n.images[0].dataUrl} alt="" />
                      )}
                    </button>
                  )
                })
              )}
            </div>

            {selected && (
              <article className="an-pad-detail">
                <header>
                  <time>
                    {new Date(selected.createdAt).toLocaleString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                  {selected.timestampSec != null && (
                    <a
                      href={youtubeWatchUrl(videoId, {
                        startSec: selected.timestampSec,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      ▶ {formatNoteClock(selected.timestampSec)}
                    </a>
                  )}
                  <button
                    type="button"
                    className="an-pad-delete"
                    onClick={() => {
                      if (confirm('Delete this note?')) {
                        void removeNote(selected.id)
                        setSelectedId(null)
                      }
                    }}
                  >
                    Delete
                  </button>
                </header>
                {selected.body ? (
                  <p className="an-pad-body">{selected.body}</p>
                ) : null}
                {selected.images.length > 0 && (
                  <div className="an-pad-imgs">
                    {selected.images.map((img) => (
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
              </article>
            )}
          </>
        )}
        {lookup ? <p className="an-pad-hint">{lookup}</p> : null}
      </div>
    )
  }

  return (
    <div className="yt-capture-page">
      <header className="section-head">
        <div>
          <p className="eyebrow">
            <Link to="/youtube">← YouTube library</Link>
          </p>
          <h1>Notes for this video</h1>
          <p className="lede">
            Prefer the floating pad from Watch + notes. Or paste a link here.
          </p>
        </div>
      </header>

      <section className="yt-capture-card cardish">
        <div className="yt-capture-bookmark">
          <strong>Bookmarklet</strong>
          <p className="muted-line">
            Drag to bookmarks — opens the floating pad from any YouTube watch
            page.
          </p>
          <div className="yt-capture-bookmark-actions">
            <a
              className="btn primary"
              href={buildCaptureBookmarklet()}
              onClick={(e) => e.preventDefault()}
              title="Drag me to the bookmarks bar"
            >
              ExamPulse Note
            </a>
            <button
              type="button"
              className="ghost"
              onClick={() => void copyBookmarklet()}
            >
              {bookmarkCopied ? 'Copied' : 'Copy bookmarklet'}
            </button>
          </div>
        </div>

        <label>
          <span>YouTube link</span>
          <input
            type="url"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=…"
          />
        </label>

        <label>
          <span>Section</span>
          <select
            value={canonicalizeVideoSection(section)}
            onChange={(e) => setSection(e.target.value)}
          >
            {sectionOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>

        {videoId && (
          <p className="muted-line">
            <Link
              to={`/youtube/capture?v=${videoId}&pad=1&section=${encodeURIComponent(
                canonicalizeVideoSection(section),
              )}`}
            >
              Open floating pad view
            </Link>
          </p>
        )}

        {lookup ? <p className="yt-lookup">{lookup}</p> : null}

        <div className="yt-capture-footer">
          <button
            type="button"
            className="ghost"
            onClick={() => navigate('/youtube')}
          >
            Back to library
          </button>
          <Link
            className="ghost"
            to={`/youtube/notes?section=${encodeURIComponent(
              canonicalizeVideoSection(section),
            )}`}
          >
            Section notes
          </Link>
        </div>
      </section>
    </div>
  )
}
