import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { VideoNotesPad } from '../components/VideoNotesPad'
import { useProgress } from '../hooks/useProgress'
import { useVideoNotes } from '../hooks/useVideoNotes'
import {
  VIDEO_SECTION_SUGGESTIONS,
  canonicalizeVideoSection,
  fetchYoutubeDetails,
  parseYouTubeId,
  youtubeWatchUrl,
} from '../utils/videoLibrary'
import { buildCaptureBookmarklet } from '../utils/videoNotes'

/**
 * Notes capture — landing page, or Apple Notes + Excalidraw pad (?pad=1).
 * Deep link: /youtube/capture?v=VIDEO_ID&t=120&section=GK%20Static&pad=1
 */
export function VideoNotesCapturePage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { videoLibrary, addVideo, updateVideo } = useProgress()
  const {
    ready,
    notesForVideo,
    notesForSection,
    addNote,
    updateNote,
    removeNote,
  } = useVideoNotes()

  const pad = params.get('pad') === '1'
  const initialNoteId = params.get('note')
  const [urlDraft, setUrlDraft] = useState('')
  const [section, setSection] = useState('GK Static')
  const [lookup, setLookup] = useState('')
  const [bookmarkCopied, setBookmarkCopied] = useState(false)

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
  const sectionNotes = notesForSection(canonicalizeVideoSection(section))
  const folderTitle =
    libraryHit?.title || (videoId ? 'New note' : 'Notes')

  const copyBookmarklet = async () => {
    try {
      await navigator.clipboard.writeText(buildCaptureBookmarklet())
      setBookmarkCopied(true)
      window.setTimeout(() => setBookmarkCopied(false), 2000)
    } catch {
      setLookup('Could not copy bookmarklet.')
    }
  }

  if (pad) {
    if (!videoId) {
      return (
        <div className="an-pad">
          <header className="an-pad-top">
            <div className="an-pad-folder">
              <strong>Notes</strong>
              <em>Link a YouTube video</em>
            </div>
          </header>
          <div className="an-pad-empty">
            <p>Paste a YouTube link to open the study pad.</p>
            <input
              type="url"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder="youtube.com/watch?v=…"
              autoFocus
            />
            {lookup ? <p className="an-pad-hint">{lookup}</p> : null}
          </div>
        </div>
      )
    }

    return (
      <VideoNotesPad
        videoId={videoId}
        section={canonicalizeVideoSection(section)}
        folderTitle={folderTitle}
        timestampSec={timestampSec}
        notes={videoNotes}
        continueNotes={sectionNotes}
        ready={ready}
        libraryVideoId={libraryHit?.id}
        defaultTopicIds={libraryHit?.topicIds}
        initialNoteId={initialNoteId}
        onEnsureLibrary={ensureLibraryRow}
        onAdd={addNote}
        onUpdate={updateNote}
        onRemove={removeNote}
      />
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
            Opens a floating Apple Notes–style pad beside YouTube. Paste
            screenshots into the note flow — text, then pic, then notes under
            it.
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
