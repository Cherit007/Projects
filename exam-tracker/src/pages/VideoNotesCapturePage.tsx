import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { VideoNotebook } from '../components/VideoNotebook'
import { useProgress } from '../hooks/useProgress'
import { useVideoNotes } from '../hooks/useVideoNotes'
import {
  VIDEO_SECTION_SUGGESTIONS,
  canonicalizeVideoSection,
  fetchYoutubeDetails,
  parseYouTubeId,
  youtubeThumbnailUrl,
  youtubeWatchUrl,
} from '../utils/videoLibrary'
import { buildCaptureBookmarklet } from '../utils/videoNotes'

/**
 * Quick-capture notes while watching on youtube.com.
 * Deep link: /youtube/capture?v=VIDEO_ID&t=120&section=GK%20Static
 */
export function VideoNotesCapturePage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { videoLibrary, addVideo, updateVideo } = useProgress()
  const { ready, notesForVideo, addNote, removeNote } = useVideoNotes()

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

  const videoId = useMemo(
    () => parseYouTubeId(urlDraft) || (paramV.match(/^[\w-]{11}$/) ? paramV : null),
    [urlDraft, paramV],
  )

  const libraryHit = useMemo(
    () =>
      videoId
        ? videoLibrary.find((v) => v.videoId === videoId) ?? null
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
      notes: undefined,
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

  const copyBookmarklet = async () => {
    const code = buildCaptureBookmarklet()
    try {
      await navigator.clipboard.writeText(code)
      setBookmarkCopied(true)
      window.setTimeout(() => setBookmarkCopied(false), 2000)
    } catch {
      setLookup('Could not copy — select the bookmarklet text manually.')
    }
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
            Keep this tab beside YouTube. The link below is already tied to the
            video you opened — write notes and paste screenshots; they show up
            on that video and in section notes in ExamPulse.
          </p>
        </div>
      </header>

      <section className="yt-capture-card cardish">
        <div className="yt-capture-bookmark">
          <strong>Bookmarklet</strong>
          <p className="muted-line">
            Drag this to your bookmarks bar, or copy it. On a YouTube watch
            page, click it to open this Capture page with the video filled in.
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
            <button type="button" className="ghost" onClick={() => void copyBookmarklet()}>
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
          <div className="yt-capture-preview">
            <img
              src={youtubeThumbnailUrl(videoId, 'mq') || undefined}
              alt=""
            />
            <div>
              <strong>{libraryHit?.title || 'New / unmatched video'}</strong>
              <p className="muted-line">
                {libraryHit
                  ? `In library · ${canonicalizeVideoSection(libraryHit.section)}`
                  : 'Will be added to the library when you save a note'}
                {timestampSec != null
                  ? ` · at ${Math.floor(timestampSec / 60)}:${String(
                      timestampSec % 60,
                    ).padStart(2, '0')}`
                  : ''}
              </p>
              <a
                href={youtubeWatchUrl(videoId, {
                  startSec: timestampSec,
                })}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open on YouTube ↗
              </a>
            </div>
          </div>
        )}

        {lookup ? <p className="yt-lookup">{lookup}</p> : null}

        {videoId && ready ? (
          <VideoNotebook
            videoId={videoId}
            section={canonicalizeVideoSection(section)}
            libraryVideoId={libraryHit?.id}
            title={libraryHit?.title}
            notes={videoNotes}
            preferExternal
            onAdd={async (input) => {
              const row = await ensureLibraryRow()
              return addNote({
                ...input,
                libraryVideoId: row.id,
                section: canonicalizeVideoSection(section),
                timestampSec: input.timestampSec ?? timestampSec,
              })
            }}
            onRemove={removeNote}
          />
        ) : (
          <p className="muted-line">Paste a YouTube link to start noting.</p>
        )}

        <div className="yt-capture-footer">
          <button
            type="button"
            className="ghost"
            onClick={() =>
              navigate(
                videoId
                  ? `/youtube?v=${encodeURIComponent(videoId)}`
                  : '/youtube',
              )
            }
          >
            Back to library
          </button>
          {canonicalizeVideoSection(section) && (
            <Link
              className="ghost"
              to={`/youtube/notes?section=${encodeURIComponent(
                canonicalizeVideoSection(section),
              )}`}
            >
              Section notes · {canonicalizeVideoSection(section)}
            </Link>
          )}
        </div>
      </section>
    </div>
  )
}
