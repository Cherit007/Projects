import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
} from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { NoteBlocksRead } from '../components/NoteRichText'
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
  blocksHaveContent,
  buildCaptureBookmarklet,
  compressNoteImageFile,
  emptyDraftBlocks,
  formatNoteClock,
  insertImageAfterText,
  newNoteId,
  noteBlocks,
  noteTitle,
  prefixTextareaLine,
  wrapTextareaSelection,
  type VideoNoteBlock,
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
  const { ready, notesForVideo, addNote, updateNote, removeNote } =
    useVideoNotes()

  const pad = params.get('pad') === '1'
  const [urlDraft, setUrlDraft] = useState('')
  const [section, setSection] = useState('GK Static')
  const [lookup, setLookup] = useState('')
  const [bookmarkCopied, setBookmarkCopied] = useState(false)
  const [blocks, setBlocks] = useState<VideoNoteBlock[]>(() => emptyDraftBlocks())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [timeDraft, setTimeDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [activeTextId, setActiveTextId] = useState<string | null>(null)
  const [focusTextId, setFocusTextId] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const textRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map())

  const paramV = params.get('v') || ''
  const paramT = params.get('t')
  const paramSection = params.get('section')

  useEffect(() => {
    if (paramV) setUrlDraft(`https://www.youtube.com/watch?v=${paramV}`)
    if (paramSection) setSection(canonicalizeVideoSection(paramSection))
  }, [paramV, paramSection])

  useEffect(() => {
    if (pad) document.title = 'Notes'
  }, [pad])

  useEffect(() => {
    if (!focusTextId) return
    const el = textRefs.current.get(focusTextId)
    if (el) {
      el.focus()
      const len = el.value.length
      el.setSelectionRange(len, len)
    }
    setFocusTextId(null)
  }, [focusTextId, blocks])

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

  const setText = (id: string, text: string) => {
    setBlocks((prev) =>
      prev.map((b) => (b.id === id && b.type === 'text' ? { ...b, text } : b)),
    )
  }

  const removeBlock = (id: string) => {
    setBlocks((prev) => {
      const next = prev.filter((b) => b.id !== id)
      return next.length ? next : emptyDraftBlocks()
    })
  }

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
      if (!next.length) return
      setBlocks((prev) => {
        const result = insertImageAfterText(prev, activeTextId, next)
        setFocusTextId(result.focusTextId)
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

  const parseTime = (raw: string): number | undefined => {
    const t = raw.trim()
    if (!t) return undefined
    if (/^\d+$/.test(t)) return Number(t)
    const m = t.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/)
    if (!m) return undefined
    const h = m[1] ? Number(m[1]) : 0
    return h * 3600 + Number(m[2]) * 60 + Number(m[3])
  }

  const resetDraft = () => {
    const fresh = emptyDraftBlocks()
    setBlocks(fresh)
    setEditingId(null)
    setActiveTextId(fresh[0]?.id ?? null)
    setFocusTextId(fresh[0]?.id ?? null)
    setTimeDraft(
      timestampSec != null ? formatNoteClock(timestampSec) : '',
    )
  }

  const save = async () => {
    if (!videoId) return
    setBusy(true)
    setMsg('')
    try {
      const row = await ensureLibraryRow()
      const payload = {
        videoId,
        section: canonicalizeVideoSection(section),
        libraryVideoId: row.id,
        timestampSec: parseTime(timeDraft) ?? timestampSec,
        blocks,
      }
      if (editingId) {
        await updateNote(editingId, {
          blocks,
          timestampSec: payload.timestampSec,
          section: payload.section,
        })
      } else {
        await addNote(payload)
      }
      resetDraft()
      setMsg(editingId ? 'Updated' : 'Saved')
      window.setTimeout(() => setMsg(''), 1400)
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  const loadNote = (id: string) => {
    const note = videoNotes.find((n) => n.id === id)
    if (!note) return
    const blocksCopy = noteBlocks(note).map((b) =>
      b.type === 'text'
        ? { ...b, text: b.text }
        : { ...b, image: { ...b.image } },
    )
    setBlocks(blocksCopy)
    setEditingId(note.id)
    setTimeDraft(
      note.timestampSec != null ? formatNoteClock(note.timestampSec) : '',
    )
    const firstText = blocksCopy.find((b) => b.type === 'text')
    setActiveTextId(firstText?.id ?? null)
    setFocusTextId(firstText?.id ?? null)
    setMsg('Editing')
  }

  const withActiveTextarea = (
    apply: (el: HTMLTextAreaElement) => string,
  ) => {
    const id = activeTextId
    if (!id) return
    const el = textRefs.current.get(id)
    if (!el) return
    setText(id, apply(el))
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
    libraryHit?.title || (videoId ? 'New note' : 'Notes')

  const autoSize = (el: HTMLTextAreaElement) => {
    el.style.height = 'auto'
    el.style.height = `${Math.max(72, el.scrollHeight)}px`
  }

  if (pad) {
    return (
      <div className="an-pad" onPaste={onPaste}>
        <header className="an-pad-top">
          <div className="an-pad-folder">
            <span className="an-pad-dot" aria-hidden />
            <div>
              <strong title={folderTitle}>{folderTitle}</strong>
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
            {editingId && (
              <button
                type="button"
                className="an-pad-link-btn"
                onClick={() => resetDraft()}
              >
                New
              </button>
            )}
            <button
              type="button"
              className="an-pad-done"
              disabled={busy || !blocksHaveContent(blocks)}
              onClick={() => void save()}
            >
              {busy ? '…' : editingId ? 'Update' : 'Done'}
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
          <div className="an-pad-split">
            <section className="an-pad-compose" aria-label="Write note">
              <div className="an-pad-toolbar" role="toolbar">
                <button
                  type="button"
                  title="Heading"
                  onClick={() =>
                    withActiveTextarea((el) => prefixTextareaLine(el, '# '))
                  }
                >
                  H
                </button>
                <button
                  type="button"
                  title="Bold"
                  onClick={() =>
                    withActiveTextarea((el) =>
                      wrapTextareaSelection(el, '**', '**'),
                    )
                  }
                >
                  B
                </button>
                <button
                  type="button"
                  title="Bullet"
                  onClick={() =>
                    withActiveTextarea((el) => prefixTextareaLine(el, '- '))
                  }
                >
                  •
                </button>
                <button
                  type="button"
                  title="Highlight"
                  onClick={() =>
                    withActiveTextarea((el) =>
                      wrapTextareaSelection(el, '==', '=='),
                    )
                  }
                >
                  ▮
                </button>
                <span className="an-pad-toolbar-sep" />
                <input
                  type="text"
                  value={timeDraft}
                  onChange={(e) => setTimeDraft(e.target.value)}
                  placeholder="12:40"
                  aria-label="Timestamp"
                  className="an-pad-time"
                />
                <button
                  type="button"
                  className="an-pad-photo"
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

              <div className="an-pad-doc">
                {blocks.map((b, i) =>
                  b.type === 'text' ? (
                    <textarea
                      key={b.id}
                      ref={(el) => {
                        if (el) {
                          textRefs.current.set(b.id, el)
                          autoSize(el)
                        } else textRefs.current.delete(b.id)
                      }}
                      className="an-pad-text"
                      value={b.text}
                      placeholder={
                        i === 0
                          ? 'Title or notes… paste a screenshot anytime'
                          : 'Notes under this screenshot…'
                      }
                      rows={3}
                      onFocus={() => setActiveTextId(b.id)}
                      onChange={(e) => {
                        setText(b.id, e.target.value)
                        autoSize(e.target)
                      }}
                    />
                  ) : (
                    <figure key={b.id} className="an-pad-shot">
                      <img src={b.image.dataUrl} alt="" />
                      <button
                        type="button"
                        className="an-pad-shot-x"
                        onClick={() => removeBlock(b.id)}
                        title="Remove screenshot"
                      >
                        ×
                      </button>
                      <figcaption>Screenshot — type notes below</figcaption>
                    </figure>
                  ),
                )}
              </div>
              <p className="an-pad-tip">
                Paste screenshots with Ctrl/Cmd+V. Each photo gets a notes space
                under it. Use H / B / • / ▮ for study formatting.
              </p>
            </section>

            <section className="an-pad-study" aria-label="Saved notes">
              <div className="an-pad-study-head">
                <strong>Notes</strong>
                <span>
                  {ready
                    ? `${videoNotes.length} saved`
                    : 'Loading…'}
                </span>
              </div>
              <div className="an-pad-study-scroll">
                {!ready ? null : videoNotes.length === 0 ? (
                  <p className="an-pad-hint">
                    Saved notes show here — text, then screenshots, then notes
                    under each shot.
                  </p>
                ) : (
                  videoNotes.map((n) => {
                    const blocksRead = noteBlocks(n)
                    return (
                      <article
                        key={n.id}
                        className={`an-pad-card${
                          editingId === n.id ? ' editing' : ''
                        }`}
                      >
                        <header>
                          <button
                            type="button"
                            className="an-pad-card-title"
                            onClick={() => loadNote(n.id)}
                          >
                            {noteTitle(n)}
                          </button>
                          <div className="an-pad-card-meta">
                            <time>
                              {new Date(n.updatedAt).toLocaleString(undefined, {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </time>
                            {n.timestampSec != null && (
                              <a
                                href={youtubeWatchUrl(videoId, {
                                  startSec: n.timestampSec,
                                })}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                ▶ {formatNoteClock(n.timestampSec)}
                              </a>
                            )}
                            <button
                              type="button"
                              className="an-pad-delete"
                              onClick={() => {
                                if (confirm('Delete this note?')) {
                                  void removeNote(n.id)
                                  if (editingId === n.id) resetDraft()
                                }
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        </header>
                        <NoteBlocksRead blocks={blocksRead} />
                      </article>
                    )
                  })
                )}
              </div>
            </section>
          </div>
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
