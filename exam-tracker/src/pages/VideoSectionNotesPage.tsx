import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { NoteBlocksRead } from '../components/NoteRichText'
import { TOPICS } from '../data/topics'
import { useProgress } from '../hooks/useProgress'
import { useVideoNotes } from '../hooks/useVideoNotes'
import {
  canonicalizeVideoSection,
  youtubeThumbnailUrl,
  youtubeWatchUrl,
} from '../utils/videoLibrary'
import { formatNoteClock, noteBlocks } from '../utils/videoNotes'

/** Rollup of all notebook entries for one YouTube section (e.g. GK Static). */
export function VideoSectionNotesPage() {
  const [params, setParams] = useSearchParams()
  const { videoLibrary } = useProgress()
  const { ready, notes, notesForSection } = useVideoNotes()
  const [tapeOn, setTapeOn] = useState(true)

  const section = canonicalizeVideoSection(
    params.get('section') || 'GK Static',
  )

  const sectionNotes = useMemo(
    () => notesForSection(section),
    [notesForSection, section, notes],
  )

  const byVideo = useMemo(() => {
    const map = new Map<
      string,
      {
        videoId: string
        title: string
        entries: typeof sectionNotes
      }
    >()
    for (const n of sectionNotes) {
      const lib = videoLibrary.find(
        (v) => v.videoId === n.videoId || v.id === n.libraryVideoId,
      )
      const title = lib?.title || `YouTube ${n.videoId}`
      const cur = map.get(n.videoId) ?? {
        videoId: n.videoId,
        title,
        entries: [],
      }
      cur.entries.push(n)
      map.set(n.videoId, cur)
    }
    return [...map.values()].sort((a, b) => a.title.localeCompare(b.title))
  }, [sectionNotes, videoLibrary])

  const sectionOptions = useMemo(() => {
    const set = new Set<string>()
    for (const v of videoLibrary) set.add(canonicalizeVideoSection(v.section))
    for (const n of notes) set.add(canonicalizeVideoSection(n.section))
    set.add(section)
    set.add('GK Static')
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [videoLibrary, notes, section])

  return (
    <div className="yt-section-notes-page">
      <header className="section-head">
        <div>
          <p className="eyebrow">
            <Link to="/youtube">← YouTube library</Link>
          </p>
          <h1>Section notes · {section}</h1>
          <p className="lede">
            All captured notes for this section — grouped by video, with
            screenshots.
          </p>
        </div>
      </header>

      <div className="yt-section-notes-toolbar cardish">
        <label>
          <span>Section</span>
          <select
            value={section}
            onChange={(e) => {
              const next = canonicalizeVideoSection(e.target.value)
              setParams({ section: next })
            }}
          >
            {sectionOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <p className="muted-line">
          {ready
            ? `${sectionNotes.length} note${sectionNotes.length === 1 ? '' : 's'} · ${byVideo.length} video${byVideo.length === 1 ? '' : 's'}`
            : 'Loading…'}
        </p>
        <label className="an-pad-tape-toggle">
          <input
            type="checkbox"
            checked={tapeOn}
            onChange={(e) => setTapeOn(e.target.checked)}
          />
          Cover highlights
        </label>
        <Link className="btn primary" to="/youtube/capture">
          Capture note
        </Link>
      </div>

      {byVideo.length === 0 ? (
        <p className="group-empty">
          No notes in {section} yet. Open Capture while watching on YouTube, or
          add notes from a video in the library.
        </p>
      ) : (
        byVideo.map((group) => (
          <section key={group.videoId} className="yt-section-note-group cardish">
            <div className="yt-section-note-group-head">
              <img
                src={youtubeThumbnailUrl(group.videoId, 'mq') || undefined}
                alt=""
              />
              <div>
                <h2>{group.title}</h2>
                <p className="muted-line">
                  {group.entries.length} note
                  {group.entries.length === 1 ? '' : 's'}
                </p>
                <div className="yt-watch-actions">
                  <a
                    className="yt-action solid"
                    href={youtubeWatchUrl(group.videoId)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    YouTube ↗
                  </a>
                  <Link
                    className="yt-action"
                    to={`/youtube/capture?v=${group.videoId}&pad=1&section=${encodeURIComponent(section)}`}
                  >
                    Add note
                  </Link>
                </div>
              </div>
            </div>
            <ul className="yt-notebook-list">
              {group.entries.map((n) => (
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
                        href={youtubeWatchUrl(group.videoId, {
                          startSec: n.timestampSec,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        ▶ {formatNoteClock(n.timestampSec)}
                      </a>
                    )}
                  </header>
                  {(n.topicIds?.length ?? 0) > 0 && (
                    <div className="an-pad-topic-chips" style={{ marginBottom: '0.4rem' }}>
                      {n.topicIds!.map((id) => (
                        <span key={id} className="an-pad-chip">
                          {TOPICS.find((t) => t.id === id)?.title ?? id}
                        </span>
                      ))}
                    </div>
                  )}
                  <NoteBlocksRead blocks={noteBlocks(n)} tape={tapeOn} />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  )
}
