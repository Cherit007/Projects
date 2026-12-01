import { useMemo, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ProgressRing } from '../components/ProgressRing'
import { examsSharingTopic } from '../data/exams'
import { AREA_LABELS, TOPIC_BY_ID } from '../data/topics'
import { usePdfStudy } from '../hooks/usePdfStudy'
import { useProgress } from '../hooks/useProgress'
import { useQuestionBank } from '../hooks/useQuestionBank'
import { useVideoNotes } from '../hooks/useVideoNotes'
import { MASTERY_LABELS, resolveMastery } from '../utils/mastery'
import { notePreview, noteTitle } from '../utils/videoNotes'
import { topicNoteQuality } from '../utils/noteExtras'
import { openNoteHref } from '../utils/noteKnowledge'
import { progressPct } from '../utils/pdfStudy'
import { todayIso } from '../utils/spacedRepetition'
import { topicHours, topicProgress } from '../utils/topicMeta'
import { pyqLinksForTopic } from '../utils/topicPyq'
import {
  notesForTopic,
  pdfsForTopic,
  recommendForTopic,
  revisionItemCount,
  topicPracticeStats,
  videosForTopic,
  type WorkspacePanel,
} from '../utils/topicWorkspace'
import { showToast } from '../utils/toastBus'
import { youtubeWatchUrl } from '../utils/videoLibrary'

const PANELS: Array<{
  id: WorkspacePanel
  label: string
  blurb: string
}> = [
  { id: 'notes', label: 'Notes', blurb: 'Concepts and formulas' },
  { id: 'videos', label: 'Videos', blurb: 'Linked lectures' },
  { id: 'pdfs', label: 'PDFs', blurb: 'Study material' },
  { id: 'revision', label: 'Revision', blurb: 'Recall and flashcards' },
  { id: 'practice', label: 'Practice', blurb: 'Topic-wise questions' },
  { id: 'analytics', label: 'Analytics', blurb: 'Accuracy and weak areas' },
]

export function TopicWorkspacePage() {
  const { topicId = '' } = useParams()
  const topic = TOPIC_BY_ID[topicId]
  const {
    isDone,
    isSubDone,
    toggleTopic,
    toggleSubtopic,
    mastery,
    cycleMastery,
    revision,
    errorLog,
    reviewRevision,
    videoLibrary,
    setFocusTopic,
    setFocusExam,
    starred,
  } = useProgress()
  const { questions, attempts, countsByTopic, ready: bankReady } =
    useQuestionBank()
  const { notes, ready: notesReady } = useVideoNotes()
  const { docs, ready: pdfReady } = usePdfStudy(null, { syncOnMount: false })
  const [panel, setPanel] = useState<WorkspacePanel>('notes')

  const prog = useMemo(
    () => (topic ? topicProgress(topic, isDone, isSubDone) : null),
    [topic, isDone, isSubDone],
  )
  const level = topic
    ? resolveMastery(topic, mastery[topic.id], isDone, isSubDone)
    : null
  const shared = topic ? examsSharingTopic(topic.id) : []
  const hours = topic ? topicHours(topic) : 0
  const pyqs = topic ? pyqLinksForTopic(topic) : []

  const topicVideos = useMemo(
    () => (topic ? videosForTopic(videoLibrary, topic.id) : []),
    [topic, videoLibrary],
  )
  const topicNotes = useMemo(
    () => (topic ? notesForTopic(notes, topic.id) : []),
    [topic, notes],
  )
  const noteQuality = useMemo(
    () => (topic ? topicNoteQuality(notes, topic.id) : null),
    [topic, notes],
  )
  const topicPdfs = useMemo(
    () => (topic ? pdfsForTopic(docs, topic) : []),
    [topic, docs],
  )
  const topicErrors = useMemo(
    () => (topic ? errorLog.filter((e) => e.topicId === topic.id) : []),
    [topic, errorLog],
  )
  const bankCount = topic ? (countsByTopic.get(topic.id) ?? 0) : 0
  const practiceStats = useMemo(
    () =>
      topic
        ? topicPracticeStats(attempts, questions, topic.id)
        : { solved: 0, attempted: 0, accuracy: null, submitted: 0 },
    [topic, attempts, questions],
  )
  const revCount = topic
    ? revisionItemCount(topic.id, revision, errorLog)
    : 0
  const card = topic ? revision[topic.id] : undefined
  const cardDue = card ? card.due <= todayIso() : false

  const recommend = useMemo(() => {
    if (!topic) return null
    return recommendForTopic({
      topic,
      isDone,
      isSubDone,
      revision,
      errorLog,
      bankCount,
    })
  }, [topic, isDone, isSubDone, revision, errorLog, bankCount])

  if (!topic || !prog) {
    return <Navigate to="/topics" replace />
  }

  const panelCount = (id: WorkspacePanel): number | string => {
    switch (id) {
      case 'notes':
        return topicNotes.length
      case 'videos':
        return topicVideos.length
      case 'pdfs':
        return topicPdfs.length
      case 'revision':
        return revCount
      case 'practice':
        return bankCount
      case 'analytics':
        return practiceStats.accuracy != null
          ? `${practiceStats.accuracy}%`
          : '—'
      default:
        return 0
    }
  }

  const startFocus = () => {
    setFocusTopic(topic.id)
    const examId =
      starred.find((id) => shared.some((e) => e.id === id)) ?? shared[0]?.id
    if (examId) setFocusExam(examId)
    showToast('Focus set to this topic')
  }

  return (
    <div className="tw-page">
      <nav className="tw-crumb" aria-label="Breadcrumb">
        <Link to="/topics">Topics</Link>
        <span aria-hidden>/</span>
        <span>{topic.title}</span>
      </nav>

      <header className="tw-hero">
        <div className="tw-hero-copy">
          <p className="tw-eyebrow">Learning</p>
          <h1>{topic.title}</h1>
          <p className="tw-lede">
            {AREA_LABELS[topic.area]} · Shared topic
            {shared.length ? ` · ${shared.length} exams` : ''}
            {` · ~${hours}h`}
          </p>
          {topic.note && <p className="tw-note">{topic.note}</p>}
          <div className="tw-hero-actions">
            <label className="check tw-done-check">
              <input
                type="checkbox"
                checked={prog.fullyDone}
                onChange={() => {
                  const was = prog.fullyDone
                  toggleTopic(topic.id)
                  if (!was && shared.length > 1) {
                    showToast(
                      `Synced across ${shared.length} exams: ${shared
                        .slice(0, 3)
                        .map((e) => e.shortName)
                        .join(', ')}${shared.length > 3 ? '…' : ''}`,
                    )
                  }
                }}
              />
              <span>Mark topic done</span>
            </label>
            <button
              type="button"
              className="ghost"
              onClick={() => cycleMastery(topic.id)}
            >
              {level
                ? `Mastery: ${MASTERY_LABELS[level]}`
                : 'Set mastery'}
            </button>
            <Link to="/focus" className="ghost" onClick={startFocus}>
              Focus session
            </Link>
            <Link
              to={`/practice?topic=${encodeURIComponent(topic.id)}`}
              className="btn primary"
            >
              Open practice
            </Link>
          </div>
        </div>
        <div className="tw-hero-stats" aria-label="Topic stats">
          <div className="tw-stat tw-stat-ring">
            <ProgressRing pct={prog.pct} size={72} stroke={5} label="Mastery" />
            <div>
              <strong>{prog.pct}%</strong>
              <span>Mastery</span>
              {level && (
                <em className={`mastery-chip mastery-${level}`}>
                  {MASTERY_LABELS[level]}
                </em>
              )}
            </div>
          </div>
          <div className="tw-stat">
            <strong>{practiceStats.solved || bankCount}</strong>
            <span>Questions solved</span>
          </div>
          <div className="tw-stat">
            <strong>{revCount}</strong>
            <span>Revision cards</span>
          </div>
        </div>
      </header>

      {recommend && (
        <section className="tw-recommend" aria-labelledby="tw-rec-title">
          <div className="tw-recommend-copy">
            <p className="tw-eyebrow">Recommended next activity</p>
            <h2 id="tw-rec-title">{recommend.title}</h2>
            <p>
              {recommend.minutes} minutes · {recommend.detail}
            </p>
          </div>
          <div className="tw-recommend-actions">
            <span className="tw-rec-badge">Recommended</span>
            {recommend.href ? (
              <Link
                to={recommend.href}
                className="btn primary"
                onClick={() => {
                  if (recommend.panel) setPanel(recommend.panel)
                }}
              >
                Start
              </Link>
            ) : (
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  if (recommend.panel) setPanel(recommend.panel)
                }}
              >
                Start
              </button>
            )}
          </div>
        </section>
      )}

      <section className="tw-resources" aria-label="Learning resources">
        <header className="tw-section-head">
          <h2>Learning resources</h2>
          <p>Everything for this topic in one place</p>
        </header>
        <div className="tw-resource-grid" role="tablist">
          {PANELS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={panel === p.id}
              className={`tw-resource-card${panel === p.id ? ' on' : ''}`}
              onClick={() => setPanel(p.id)}
            >
              <span className="tw-resource-label">{p.label}</span>
              <strong className="tw-resource-count">{panelCount(p.id)}</strong>
              <span className="tw-resource-blurb">{p.blurb}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="tw-panel" aria-live="polite">
        {panel === 'notes' && (
          <div className="tw-panel-body">
            <header className="tw-panel-head">
              <h3>Notes</h3>
              <Link
                to={`/notes?topic=${encodeURIComponent(topic.id)}`}
                className="ghost"
              >
                Notes home
              </Link>
            </header>
            {noteQuality && noteQuality.total > 0 && (
              <div className="tw-note-quality" aria-label="Note quality">
                <p className="tw-eyebrow">Note coverage</p>
                <div className="tw-quality-grid">
                  {(
                    [
                      ['concept', 'Concepts', noteQuality.concept],
                      ['formula', 'Formulas', noteQuality.formula],
                      ['revision', 'Revision', noteQuality.revision],
                      ['mistake', 'Mistakes', noteQuality.mistake],
                      ['currentAffairs', 'CA', noteQuality.currentAffairs],
                      ['blank', 'Blank', noteQuality.blank],
                    ] as const
                  ).map(([key, label, n]) => (
                    <div key={key} className="tw-quality-cell">
                      <strong>{n}</strong>
                      <span>{label}</span>
                    </div>
                  ))}
                </div>
                <p className="muted-line">
                  {noteQuality.withRevisionDue} due for revision
                  {noteQuality.pyqLinked
                    ? ` · ${noteQuality.pyqLinked} mention PYQ`
                    : ''}
                </p>
              </div>
            )}
            <ul className="tw-subtopics">
              {topic.subtopics.map((sub, i) => (
                <li key={sub}>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={isSubDone(topic.id, i)}
                      onChange={() =>
                        toggleSubtopic(topic.id, i, topic.subtopics.length)
                      }
                    />
                    <span>{sub}</span>
                  </label>
                </li>
              ))}
            </ul>
            {!notesReady ? (
              <p className="muted-line">Loading notes…</p>
            ) : topicNotes.length === 0 ? (
              <p className="muted-line">
                No notes tagged with this topic yet. Open Notes home and create
                a template, or attach this topic from a video pad.
              </p>
            ) : (
              <ul className="tw-list">
                {topicNotes.slice(0, 12).map((n) => (
                  <li key={n.id}>
                    <Link to={openNoteHref(n)}>
                      <strong>{noteTitle(n)}</strong>
                      <span>{notePreview(n)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {panel === 'videos' && (
          <div className="tw-panel-body">
            <header className="tw-panel-head">
              <h3>Videos</h3>
              <Link to="/youtube" className="ghost">
                Library
              </Link>
            </header>
            {topicVideos.length === 0 ? (
              <p className="muted-line">
                No lectures linked yet. On YouTube → edit a video → add this
                syllabus topic.
              </p>
            ) : (
              <ul className="tw-list">
                {topicVideos.map((v) => (
                  <li key={v.id}>
                    {v.videoId ? (
                      <a
                        href={youtubeWatchUrl(v.videoId, {
                          startSec: v.watchedSec,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <strong>{v.title}</strong>
                        <span>
                          {v.section}
                          {` · ${v.pct}%`}
                          {v.completedAt ? ' · Done' : ''}
                        </span>
                      </a>
                    ) : (
                      <div>
                        <strong>{v.title}</strong>
                        <span>
                          {v.section} · {v.pct}%
                        </span>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {panel === 'pdfs' && (
          <div className="tw-panel-body">
            <header className="tw-panel-head">
              <h3>PDFs</h3>
              <Link to="/pdf" className="ghost">
                PDF desk
              </Link>
            </header>
            {!pdfReady ? (
              <p className="muted-line">Loading PDFs…</p>
            ) : topicPdfs.length === 0 ? (
              <p className="muted-line">
                No matching PDFs. Tag a file with this topic id (
                <code>{topic.id}</code>) or include the topic name in the title.
              </p>
            ) : (
              <ul className="tw-list">
                {topicPdfs.map((d) => (
                  <li key={d.id}>
                    <Link to={`/pdf/${d.id}`}>
                      <strong>{d.name}</strong>
                      <span>
                        {d.folder || 'Unfiled'} · {progressPct(d)}% read
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {panel === 'revision' && (
          <div className="tw-panel-body">
            <header className="tw-panel-head">
              <h3>Revision</h3>
              <Link to="/prep" className="ghost">
                Prep lab
              </Link>
            </header>
            {card ? (
              <div className={`tw-rev-card${cardDue ? ' due' : ''}`}>
                <div>
                  <strong>
                    {cardDue ? 'Due today' : `Next review ${card.due}`}
                  </strong>
                  <p>
                    Interval {card.interval}d · ease {card.ease.toFixed(2)} ·{' '}
                    {card.reps} reps
                  </p>
                </div>
                <div className="tw-rev-actions">
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => reviewRevision(topic.id, 1)}
                  >
                    Remembered
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => reviewRevision(topic.id, 0)}
                  >
                    Forgot
                  </button>
                </div>
              </div>
            ) : (
              <p className="muted-line">
                No spaced card yet — mark the topic done or log an error in Prep
                lab to create one.
              </p>
            )}
            {topicErrors.length > 0 && (
              <>
                <h4 className="tw-subhead">Error notebook</h4>
                <ul className="tw-list">
                  {topicErrors.slice(0, 8).map((e) => (
                    <li key={e.id}>
                      <div className="tw-error-row">
                        <strong>{e.mistakeType}</strong>
                        <span>{e.date.slice(0, 10)}</span>
                      </div>
                      <p>{e.note || e.topicLabel}</p>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        {panel === 'practice' && (
          <div className="tw-panel-body">
            <header className="tw-panel-head">
              <h3>Practice</h3>
              <Link
                to={`/practice?topic=${encodeURIComponent(topic.id)}`}
                className="btn primary"
              >
                Open drill
              </Link>
            </header>
            {!bankReady ? (
              <p className="muted-line">Loading question bank…</p>
            ) : (
              <div className="tw-practice-stats">
                <div>
                  <strong>{bankCount}</strong>
                  <span>In bank</span>
                </div>
                <div>
                  <strong>{practiceStats.submitted}</strong>
                  <span>Attempts</span>
                </div>
                <div>
                  <strong>{practiceStats.solved}</strong>
                  <span>Correct</span>
                </div>
                <div>
                  <strong>
                    {practiceStats.accuracy != null
                      ? `${practiceStats.accuracy}%`
                      : '—'}
                  </strong>
                  <span>Accuracy</span>
                </div>
              </div>
            )}
            {pyqs.length > 0 && (
              <div className="tw-pyq-row">
                {pyqs.map((link) => (
                  <a
                    key={link.url}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ghost"
                  >
                    PYQ · {link.label}
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        {panel === 'analytics' && (
          <div className="tw-panel-body">
            <header className="tw-panel-head">
              <h3>Analytics</h3>
            </header>
            <div className="tw-practice-stats">
              <div>
                <strong>{prog.pct}%</strong>
                <span>Syllabus</span>
              </div>
              <div>
                <strong>
                  {prog.doneSubs}/{prog.totalSubs}
                </strong>
                <span>Subtopics</span>
              </div>
              <div>
                <strong>
                  {practiceStats.accuracy != null
                    ? `${practiceStats.accuracy}%`
                    : '—'}
                </strong>
                <span>Drill accuracy</span>
              </div>
              <div>
                <strong>{topicErrors.length}</strong>
                <span>Logged mistakes</span>
              </div>
            </div>
            <h4 className="tw-subhead">Linked exams</h4>
            <div className="shared-exams tw-exams">
              {shared.map((e) => (
                <Link key={e.id} to={`/exam/${e.id}`}>
                  {e.shortName}
                </Link>
              ))}
            </div>
            {topicErrors.length === 0 && practiceStats.submitted === 0 && (
              <p className="muted-line">
                Run a topic drill or log mock mistakes to fill this panel.
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
