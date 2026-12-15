import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ExternalProgressLog } from '../components/ExternalProgressLog'
import { PaneResizeHandle } from '../components/PaneResizeHandle'
import { TopicPicker } from '../components/TopicPicker'
import { VideoNotebook } from '../components/VideoNotebook'
import { VideoNotes } from '../components/VideoNotes'
import { VideoNotesPad } from '../components/VideoNotesPad'
import { YouTubeProgressPlayer } from '../components/YouTubeProgressPlayer'
import { useResizableColumns } from '../hooks/useResizableColumns'
import { TOPICS } from '../data/topics'
import { useProgress } from '../hooks/useProgress'
import { useVideoNotes } from '../hooks/useVideoNotes'
import {
  PLAYBACK_RATES,
  VIDEO_SECTION_SUGGESTIONS,
  canonicalizeVideoSection,
  fetchYoutubeDetails,
  fetchYoutubePlaylist,
  formatDuration,
  normalizePlaybackRate,
  parseYouTubeId,
  parseYouTubePlaylistId,
  youtubeThumbnailUrl,
  youtubeWatchUrl,
  type VideoEntry,
  type YoutubePlaylist,
} from '../utils/videoLibrary'
import {
  loadNotesContinue,
  loadSplitPadBarCollapsed,
  persistYtActiveId,
  readYtWatchFromLocationSearch,
  saveSplitPadBarCollapsed,
} from '../utils/notePadUi'
import { openNotesPadWindow, videoCaptureHref } from '../utils/videoNotes'
import {
  buildDailyMix,
  dueRewatches,
  rankUpNext,
  type RecReason,
  type UpNextMode,
} from '../utils/videoRecommend'

type StatusFilter = 'All' | 'In progress' | 'Done' | 'Not started'
type ComposerMode = 'video' | 'playlist'

export function VideosPage() {
  const {
    videoLibrary,
    videoQueues,
    addVideo,
    addVideos,
    updateVideo,
    removeVideo,
    remapVideoSections,
    reassignVideosSection,
    scheduleRewatch,
    addVideoQueue,
    updateVideoQueue,
    removeVideoQueue,
    reorderVideoQueue,
  } = useProgress()
  const {
    ready: notesReady,
    notesForVideo,
    notesForSection,
    addNote,
    updateNote,
    removeNote,
  } = useVideoNotes()
  const [searchParams, setSearchParams] = useSearchParams()
  const watchFromUrl = readYtWatchFromLocationSearch(searchParams.toString())

  const [title, setTitle] = useState('')
  const [section, setSection] = useState<string>('GK Static')
  const [customSection, setCustomSection] = useState('')
  const [url, setUrl] = useState('')
  const [channel, setChannel] = useState('')
  const [notesDraft, setNotesDraft] = useState('')
  const [topicIds, setTopicIds] = useState<string[]>([])
  const [filter, setFilter] = useState('All')
  const [status, setStatus] = useState<StatusFilter>('All')
  const [query, setQuery] = useState('')
  // URL ?watch= is source of truth (refresh keeps video; bare /youtube = library)
  const [activeId, setActiveIdState] = useState<string | null>(() => watchFromUrl)

  const setActiveId = useCallback(
    (id: string | null) => {
      setActiveIdState(id)
      setSearchParams(
        (prev) => {
          const cur = prev.get('watch')
          if (id ? cur === id : !cur) return prev
          const next = new URLSearchParams(prev)
          if (id) next.set('watch', id)
          else next.delete('watch')
          return next
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )
  const [splitPadBarCollapsed, setSplitPadBarCollapsed] = useState(() =>
    loadSplitPadBarCollapsed(),
  )
  const [menuId, setMenuId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [composerOpen, setComposerOpen] = useState(false)
  const [composerMode, setComposerMode] = useState<ComposerMode>('video')
  const [playlistUrl, setPlaylistUrl] = useState('')
  const [playlistPreview, setPlaylistPreview] = useState<YoutubePlaylist | null>(
    null,
  )
  const [playlistState, setPlaylistState] = useState<
    'idle' | 'loading' | 'ok' | 'fail'
  >('idle')
  const [playlistMsg, setPlaylistMsg] = useState('')
  const [usePlaylistTitle, setUsePlaylistTitle] = useState(true)
  const [lookupState, setLookupState] = useState<
    'idle' | 'loading' | 'ok' | 'fail'
  >('idle')
  const [livePct, setLivePct] = useState<number | null>(null)
  const [liveWatchedSec, setLiveWatchedSec] = useState<number | null>(null)
  const [liveDurationSec, setLiveDurationSec] = useState<number | null>(null)
  const [upNextMode, setUpNextMode] = useState<UpNextMode>('section')
  const [autoplay, setAutoplay] = useState(true)
  const [seekRequest, setSeekRequest] = useState<{
    seconds: number
    nonce: number
  } | null>(null)
  const [queueName, setQueueName] = useState('')
  const [activeQueueId, setActiveQueueId] = useState<string | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [preferExternal, setPreferExternal] = useState(() => {
    try {
      return localStorage.getItem('exampulse-yt-external') === '1'
    } catch {
      return false
    }
  })
  /** When watching on youtube.com, also open ExamPulse Capture in a new tab. */
  const [openNotesTab, setOpenNotesTab] = useState(() => {
    try {
      const raw = localStorage.getItem('exampulse-yt-notes-tab')
      return raw !== '0'
    } catch {
      return true
    }
  })
  /** One-shot: play this id in the embed even if preferExternal is on */
  const [forceEmbedId, setForceEmbedId] = useState<string | null>(null)
  const [logNudge, setLogNudge] = useState(false)
  const [notesTabBlocked, setNotesTabBlocked] = useState<string | null>(null)
  /** In-page player | live note pad (ExamPulse mock). Default on. */
  const [splitNotes, setSplitNotes] = useState(() => {
    try {
      return localStorage.getItem('exampulse-yt-split-notes') !== '0'
    } catch {
      return true
    }
  })
  /** Side-by-side columns vs video-above-notes stack */
  const [splitLayout, setSplitLayout] = useState<'side' | 'stack'>(() => {
    try {
      return localStorage.getItem('exampulse-yt-split-layout') === 'stack'
        ? 'stack'
        : 'side'
    } catch {
      return 'side'
    }
  })
  const [autoPause, setAutoPause] = useState(() => {
    try {
      return localStorage.getItem('exampulse-yt-auto-pause') !== '0'
    } catch {
      return true
    }
  })
  const [pauseRequest, setPauseRequest] = useState<{ nonce: number } | null>(
    null,
  )
  const pauseNonce = useRef(0)
  const splitCols = useResizableColumns({
    storageKey: 'exampulse-yt-split-cols-v1',
    defaults: [58.333],
    mins: [38, 26],
    maxs: [74],
    axis: 'x',
  })
  const splitRows = useResizableColumns({
    storageKey: 'exampulse-yt-split-rows-v1',
    defaults: [48],
    mins: [28, 32],
    maxs: [68],
    axis: 'y',
  })
  const splitResize = splitLayout === 'stack' ? splitRows : splitCols
  const titleTouched = useRef(false)
  const activeRef = useRef<VideoEntry | null>(null)
  const watchRef = useRef<HTMLElement | null>(null)
  const seekNonce = useRef(0)
  const externalOpenedAt = useRef<number | null>(null)

  useEffect(() => {
    remapVideoSections()
  }, [remapVideoSections])

  const resumeStartSec = (entry: VideoEntry) => {
    if (entry.pct >= 90) return 0
    const sec = Math.floor(entry.watchedSec)
    return sec > 5 ? sec : 0
  }

  const englishVocabCount = useMemo(
    () =>
      videoLibrary.filter(
        (v) => canonicalizeVideoSection(v.section) === 'English · Vocab',
      ).length,
    [videoLibrary],
  )

  const toggleOpenNotesTab = (on: boolean) => {
    setOpenNotesTab(on)
    try {
      localStorage.setItem('exampulse-yt-notes-tab', on ? '1' : '0')
    } catch {
      /* ignore */
    }
  }

  const toggleSplitNotes = (on: boolean) => {
    setSplitNotes(on)
    try {
      localStorage.setItem('exampulse-yt-split-notes', on ? '1' : '0')
    } catch {
      /* ignore */
    }
    if (on && activeId) {
      setForceEmbedId(activeId)
    }
  }

  const setSplitLayoutMode = (mode: 'side' | 'stack') => {
    setSplitLayout(mode)
    try {
      localStorage.setItem('exampulse-yt-split-layout', mode)
    } catch {
      /* ignore */
    }
    if (!splitNotes) toggleSplitNotes(true)
  }

  const toggleAutoPause = (on: boolean) => {
    setAutoPause(on)
    try {
      localStorage.setItem('exampulse-yt-auto-pause', on ? '1' : '0')
    } catch {
      /* ignore */
    }
  }

  const requestPause = () => {
    if (!autoPause) return
    pauseNonce.current += 1
    setPauseRequest({ nonce: pauseNonce.current })
  }

  /** Open floating Notes pad already linked to this YouTube id. */
  const openLinkedNotesTab = (entry: VideoEntry, startSec?: number) => {
    if (!entry.videoId) return null
    const href = videoCaptureHref({
      videoId: entry.videoId,
      timestampSec: startSec && startSec > 5 ? startSec : undefined,
      section: canonicalizeVideoSection(entry.section),
      pad: true,
    })
    return openNotesPadWindow(href, entry.videoId)
  }

  const openWatch = (
    id: string,
    opts?: { forceEmbed?: boolean; withNotesTab?: boolean },
  ) => {
    setMenuId(null)
    setSeekRequest(null)
    setLogNudge(false)
    setNotesTabBlocked(null)
    setLivePct(null)
    setLiveWatchedSec(null)
    setLiveDurationSec(null)
    const entry = videoLibrary.find((v) => v.id === id)
    // Split Notes needs the in-app player beside the pad
    if (opts?.forceEmbed || splitNotes) {
      setForceEmbedId(id)
      setActiveId(id)
      externalOpenedAt.current = null
      return
    }
    setForceEmbedId(null)
    if (preferExternal && entry?.videoId) {
      const start = resumeStartSec(entry)
      // Same user-gesture: open YouTube + linked notes Capture tab
      window.open(
        youtubeWatchUrl(entry.videoId, { startSec: start }),
        '_blank',
        'noopener,noreferrer',
      )
      const wantNotes = opts?.withNotesTab ?? openNotesTab
      if (wantNotes) {
        const notesWin = openLinkedNotesTab(entry, start)
        if (!notesWin) {
          setNotesTabBlocked(
            videoCaptureHref({
              videoId: entry.videoId,
              timestampSec: start > 5 ? start : undefined,
              section: canonicalizeVideoSection(entry.section),
            }),
          )
        }
      }
      externalOpenedAt.current = Date.now()
      setActiveId(id) // keep panel open so user can log % when they return
      return
    }
    externalOpenedAt.current = null
    setActiveId(id)
  }

  const togglePreferExternal = (on: boolean) => {
    setPreferExternal(on)
    try {
      localStorage.setItem('exampulse-yt-external', on ? '1' : '0')
    } catch {
      /* ignore */
    }
  }

  const jumpTo = (seconds: number) => {
    seekNonce.current += 1
    setSeekRequest({ seconds, nonce: seekNonce.current })
  }

  const sections = useMemo(() => {
    const set = new Set<string>()
    for (const v of videoLibrary) set.add(canonicalizeVideoSection(v.section))
    return ['All', ...[...set].sort((a, b) => a.localeCompare(b))]
  }, [videoLibrary])

  /** Dropdown options = built-ins + any sections already in the library. */
  const sectionOptions = useMemo(() => {
    const set = new Set<string>(VIDEO_SECTION_SUGGESTIONS)
    for (const v of videoLibrary) set.add(canonicalizeVideoSection(v.section))
    if (section) set.add(canonicalizeVideoSection(section))
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [videoLibrary, section])

  const continueWatching = useMemo(() => {
    return videoLibrary
      .filter((v) => v.pct > 0 && v.pct < 90 && v.id !== activeId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 8)
  }, [videoLibrary, activeId])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filterCanon =
      filter === 'All' ? null : canonicalizeVideoSection(filter)
    return videoLibrary.filter((v) => {
      const sec = canonicalizeVideoSection(v.section)
      if (filterCanon && sec !== filterCanon) return false
      if (status === 'Done' && v.pct < 90) return false
      if (status === 'In progress' && !(v.pct > 0 && v.pct < 90)) return false
      if (status === 'Not started' && v.pct > 0) return false
      if (!q) return true
      const topicText = (v.topicIds ?? [])
        .map((id) => TOPICS.find((t) => t.id === id)?.title ?? id)
        .join(' ')
      return `${v.title} ${sec} ${v.channel ?? ''} ${v.notes ?? ''} ${topicText}`
        .toLowerCase()
        .includes(q)
    })
  }, [videoLibrary, filter, status, query])

  const grouped = useMemo(() => {
    const map = new Map<string, VideoEntry[]>()
    for (const v of filtered) {
      const sec = canonicalizeVideoSection(v.section)
      const list = map.get(sec) ?? []
      list.push(v)
      map.set(sec, list)
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [filtered])

  const active = videoLibrary.find((v) => v.id === activeId) ?? null

  useEffect(() => {
    const on = Boolean(active && splitNotes)
    document.documentElement.classList.toggle('yt-split-watching', on)
    return () => {
      document.documentElement.classList.remove('yt-split-watching')
    }
  }, [active, splitNotes])
  activeRef.current = active
  const showEmbed =
    !!active?.videoId && (!preferExternal || forceEmbedId === active.id)

  useEffect(() => {
    if (showEmbed || !activeId) {
      setLogNudge(false)
      return
    }
    const maybeNudge = () => {
      if (document.visibilityState !== 'visible') return
      const opened = externalOpenedAt.current
      if (!opened) return
      if (Date.now() - opened < 15_000) return
      setLogNudge(true)
    }
    document.addEventListener('visibilitychange', maybeNudge)
    window.addEventListener('focus', maybeNudge)
    return () => {
      document.removeEventListener('visibilitychange', maybeNudge)
      window.removeEventListener('focus', maybeNudge)
    }
  }, [activeId, showEmbed])

  const upNext = useMemo(() => {
    if (!active) return []
    return rankUpNext(videoLibrary, active, upNextMode).slice(0, 12)
  }, [videoLibrary, active, upNextMode])

  const dailyMix = useMemo(() => buildDailyMix(videoLibrary, 6), [videoLibrary])
  const rewatch = useMemo(() => dueRewatches(videoLibrary), [videoLibrary])

  const totals = useMemo(() => {
    const n = videoLibrary.length
    if (!n) return { n: 0, avg: 0, done: 0, leftSec: 0, inProgress: 0 }
    const avg = Math.round(videoLibrary.reduce((s, v) => s + v.pct, 0) / n)
    const done = videoLibrary.filter((v) => v.pct >= 90).length
    const inProgress = videoLibrary.filter((v) => v.pct > 0 && v.pct < 90).length
    const leftSec = videoLibrary.reduce((s, v) => {
      if (!v.durationSec || v.pct >= 90) return s
      return s + Math.max(0, v.durationSec - v.watchedSec)
    }, 0)
    return { n, avg, done, leftSec, inProgress }
  }, [videoLibrary])

  const statusCounts = useMemo(() => {
    let inProgress = 0
    let done = 0
    let notStarted = 0
    for (const v of videoLibrary) {
      if (v.pct >= 90) done += 1
      else if (v.pct > 0) inProgress += 1
      else notStarted += 1
    }
    return {
      All: videoLibrary.length,
      'In progress': inProgress,
      Done: done,
      'Not started': notStarted,
    } as Record<StatusFilter, number>
  }, [videoLibrary])

  const sectionCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const v of videoLibrary) {
      const sec = canonicalizeVideoSection(v.section)
      map.set(sec, (map.get(sec) ?? 0) + 1)
    }
    return map
  }, [videoLibrary])

  const filtersActive =
    status !== 'All' || filter !== 'All' || query.trim().length > 0

  const clearFilters = () => {
    setStatus('All')
    setFilter('All')
    setQuery('')
  }

  const activeQueue =
    videoQueues.find((q) => q.id === activeQueueId) ?? videoQueues[0] ?? null

  useEffect(() => {
    if (!activeQueueId && videoQueues[0]) setActiveQueueId(videoQueues[0].id)
  }, [videoQueues, activeQueueId])

  useEffect(() => {
    const id = parseYouTubeId(url)
    if (!id) {
      setLookupState('idle')
      return
    }
    let cancelled = false
    setLookupState('loading')
    const t = window.setTimeout(() => {
      void fetchYoutubeDetails(url).then((meta) => {
        if (cancelled) return
        if (!meta) {
          setLookupState('fail')
          return
        }
        setLookupState('ok')
        if (!titleTouched.current) setTitle(meta.title)
        if (meta.channel) setChannel(meta.channel)
      })
    }, 350)
    return () => {
      cancelled = true
      window.clearTimeout(t)
    }
  }, [url])

  useEffect(() => {
    setLivePct(null)
  }, [activeId])

  // Navbar → /youtube (no ?watch) closes the player; refresh with ?watch keeps it
  useEffect(() => {
    setActiveIdState(watchFromUrl)
  }, [watchFromUrl])

  // Optional last-watched hint for continue UI (does not auto-open)
  useEffect(() => {
    persistYtActiveId(activeId)
  }, [activeId])

  useEffect(() => {
    if (!activeId) return
    if (!videoLibrary.length) return
    if (!videoLibrary.some((v) => v.id === activeId)) setActiveId(null)
  }, [videoLibrary, activeId])

  useEffect(() => {
    if (activeId && splitNotes) setForceEmbedId(activeId)
  }, [activeId, splitNotes])

  useEffect(() => {
    if (!activeId) return
    const node = watchRef.current
    if (!node) return
    const id = window.requestAnimationFrame(() => {
      node.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
    return () => window.cancelAnimationFrame(id)
  }, [activeId])

  useEffect(() => {
    if (composerMode !== 'playlist') return
    const id = parseYouTubePlaylistId(playlistUrl)
    if (!id) {
      setPlaylistState('idle')
      setPlaylistPreview(null)
      return
    }
    let cancelled = false
    setPlaylistState('loading')
    setPlaylistPreview(null)
    const t = window.setTimeout(() => {
      void fetchYoutubePlaylist(playlistUrl).then((pl) => {
        if (cancelled) return
        if (!pl) {
          setPlaylistState('fail')
          return
        }
        setPlaylistPreview(pl)
        setPlaylistState('ok')
      })
    }, 400)
    return () => {
      cancelled = true
      window.clearTimeout(t)
    }
  }, [playlistUrl, composerMode])

  const onAdd = () => {
    setError('')
    const sec = canonicalizeVideoSection(customSection.trim() || section)
    if (!title.trim() || !url.trim() || !sec) {
      setError('Add a topic title, section, and YouTube link.')
      return
    }
    if (!parseYouTubeId(url)) {
      setError('Paste a valid YouTube link (youtube.com or youtu.be).')
      return
    }
    const created = addVideo({
      title: title.trim(),
      section: sec,
      url: url.trim(),
      notes: notesDraft.trim() || undefined,
      channel: channel.trim() || undefined,
      topicIds: topicIds.length ? topicIds : undefined,
    })
    if (!created) {
      setError('Could not save that video.')
      return
    }
    // Keep section sticky for batch adds; only clear the video fields.
    setSection(sec)
    setCustomSection('')
    setTitle('')
    setUrl('')
    setChannel('')
    setNotesDraft('')
    setTopicIds([])
    titleTouched.current = false
    setLookupState('idle')
    setFilter(sec)
    setComposerOpen(true)
  }

  const onImportPlaylist = () => {
    setError('')
    setPlaylistMsg('')
    if (!playlistPreview?.items.length) {
      setError('Paste a playlist link and wait for the preview.')
      return
    }
    const sec = canonicalizeVideoSection(
      (
        usePlaylistTitle && playlistPreview.title
          ? playlistPreview.title
          : customSection.trim() || section
      ).slice(0, 64),
    )
    if (!sec) {
      setError('Pick a section for the imported videos.')
      return
    }
    const result = addVideos(
      playlistPreview.items.map((item) => ({
        title: item.title,
        section: sec,
        url: item.url,
        channel: item.channel || playlistPreview.channel,
        notes: `Playlist: ${playlistPreview.title}`,
        topicIds: topicIds.length ? topicIds : undefined,
      })),
    )
    setPlaylistMsg(
      `Imported ${result.added} video${result.added === 1 ? '' : 's'}${
        result.skipped ? ` · skipped ${result.skipped} already saved` : ''
      }${playlistPreview.truncated ? ' · recent items only (public feed limit)' : ''} · section “${sec}”.`,
    )
    if (result.added > 0) {
      setSection(sec)
      setCustomSection('')
      setFilter(sec)
      setPlaylistUrl('')
      setPlaylistPreview(null)
      setPlaylistState('idle')
      setComposerOpen(false)
      if (result.created[0]) openWatch(result.created[0].id)
    }
  }

  const markDone = (v: VideoEntry, done: boolean) => {
    updateVideo(v.id, {
      pct: done ? 100 : 0,
      watchedSec: done ? (v.durationSec ?? v.watchedSec) : 0,
      lastPlayedAt: new Date().toISOString(),
    })
    setLivePct(done ? 100 : 0)
    setLiveWatchedSec(done ? (v.durationSec ?? v.watchedSec) : 0)
    setLogNudge(false)
  }

  const applyManualProgress = (
    id: string,
    patch: { pct: number; watchedSec: number; durationSec?: number | null },
  ) => {
    const watchedSec = Math.floor(patch.watchedSec)
    updateVideo(id, {
      pct: patch.pct,
      watchedSec,
      lastPlayedAt: new Date().toISOString(),
      ...(patch.durationSec != null
        ? { durationSec: Math.round(patch.durationSec) }
        : {}),
    })
    setLivePct(patch.pct)
    setLiveWatchedSec(watchedSec)
    if (patch.durationSec != null) setLiveDurationSec(Math.round(patch.durationSec))
    setLogNudge(false)
  }

  const setVideoSpeed = (id: string, rate: number) => {
    updateVideo(id, { playbackRate: normalizePlaybackRate(rate) })
  }

  const resumeLabel = (v: VideoEntry, watchedOverride?: number | null) => {
    const sec = Math.floor(watchedOverride ?? v.watchedSec)
    if (v.pct >= 90) return 'Finished'
    if (sec <= 0) return 'Not started'
    return `Resume ${formatDuration(sec)}`
  }

  const onPlayerEnded = () => {
    if (!autoplay || !active) return
    const next = upNext[0]?.video
    if (next) openWatch(next.id)
  }

  const reasonClass = (reason: RecReason) =>
    reason.toLowerCase().replace(/\s+/g, '-')

  const renderUpNextRow = (
    video: VideoEntry,
    reason: RecReason,
    index: number,
  ) => {
    const thumb = video.videoId ? youtubeThumbnailUrl(video.videoId, 'mq') : null
    return (
      <button
        key={video.id}
        type="button"
        className="yt-upnext-row"
        onClick={() => openWatch(video.id)}
      >
        <span className="yt-upnext-index" aria-hidden>
          {index + 1}
        </span>
        <span className="yt-upnext-thumb">
          {thumb ? <img src={thumb} alt="" loading="lazy" /> : null}
          {video.pct > 0 && (
            <i className="yt-upnext-bar" style={{ width: `${video.pct}%` }} />
          )}
        </span>
        <span className="yt-upnext-copy">
          <strong>{video.title}</strong>
          <em>
            {video.section}
            {video.channel ? ` · ${video.channel}` : ''}
          </em>
          <span className={`yt-why ${reasonClass(reason)}`}>{reason}</span>
        </span>
      </button>
    )
  }

  const renderThumbCard = (v: VideoEntry, compact = false) => {
    const thumb = v.videoId ? youtubeThumbnailUrl(v.videoId) : null
    const done = v.pct >= 90
    const left =
      v.durationSec && v.pct < 90
        ? Math.max(0, v.durationSec - v.watchedSec)
        : null
    const menuOpen = menuId === v.id
    const topicLabels = (v.topicIds ?? [])
      .map((id) => TOPICS.find((t) => t.id === id)?.title)
      .filter(Boolean)
    return (
      <article
        key={v.id}
        className={`yt-card${compact ? ' compact' : ''}${done ? ' done' : ''}${
          activeId === v.id ? ' playing' : ''
        }`}
      >
        <button
          type="button"
          className="yt-thumb"
          disabled={!v.videoId}
          onClick={() => v.videoId && openWatch(v.id)}
          aria-label={`Watch ${v.title}`}
        >
          {thumb ? (
            <img src={thumb} alt="" loading="lazy" />
          ) : (
            <span className="yt-thumb-fallback">No preview</span>
          )}
          <span className="yt-thumb-play" aria-hidden>
            ▶
          </span>
          {v.pct > 0 && (
            <span className="yt-thumb-progress" aria-hidden>
              <i style={{ width: `${v.pct}%` }} />
            </span>
          )}
          {done && <span className="yt-badge done">Done</span>}
          {!done && v.pct > 0 && (
            <span className="yt-badge prog">{v.pct}%</span>
          )}
          {left != null && left > 0 && !done && (
            <span className="yt-badge left">{formatDuration(left)} left</span>
          )}
          {activeId === v.id && <span className="yt-badge now">Now</span>}
        </button>

        <div className="yt-card-body">
          <p className="yt-card-section">{v.section}</p>
          <h3 className="yt-card-title">
            <button type="button" onClick={() => v.videoId && openWatch(v.id)}>
              {v.title}
            </button>
          </h3>
          {v.channel && <p className="yt-card-channel">{v.channel}</p>}
          {topicLabels.length > 0 && (
            <p className="yt-card-topics">{topicLabels.join(' · ')}</p>
          )}
          <p className="yt-card-meta">
            {resumeLabel(v)}
            {v.durationSec
              ? ` · ${formatDuration(v.watchedSec)} / ${formatDuration(v.durationSec)}`
              : v.watchedSec > 0
                ? ` · ${formatDuration(v.watchedSec)}`
                : ''}
            {` · ${v.pct}%`}
            {v.playbackRate && v.playbackRate !== 1
              ? ` · ${v.playbackRate}×`
              : ''}
            {v.rewatchDue ? ` · rewatch ${v.rewatchDue}` : ''}
          </p>

          <div className="yt-card-actions">
            {v.videoId && (
              <button
                type="button"
                className="btn primary"
                onClick={() => openWatch(v.id, { withNotesTab: true })}
                title="Opens YouTube + a notes tab linked to this video"
              >
                {v.pct > 0 && v.pct < 90 ? 'Resume + notes' : 'Watch + notes'}
              </button>
            )}
            <button
              type="button"
              className="ghost"
              onClick={() => markDone(v, !done)}
            >
              {done ? 'Reset' : 'Done'}
            </button>
            {done && v.rewatchDue && (
              <button
                type="button"
                className="ghost"
                onClick={() => scheduleRewatch(v.id)}
              >
                Snooze rewatch
              </button>
            )}
            <button
              type="button"
              className={`ghost${menuOpen ? ' active' : ''}`}
              aria-expanded={menuOpen}
              onClick={() => setMenuId(menuOpen ? null : v.id)}
            >
              More
            </button>
          </div>

          {menuOpen && (
            <div className="yt-card-menu">
              <a
                href={
                  v.videoId
                    ? youtubeWatchUrl(v.videoId, {
                        startSec: resumeStartSec(v),
                      })
                    : v.url
                }
                target="_blank"
                rel="noopener noreferrer"
              >
                Open on YouTube ↗
              </a>
              {activeQueue && (
                <button
                  type="button"
                  onClick={() => {
                    if (activeQueue.videoIds.includes(v.id)) return
                    updateVideoQueue(activeQueue.id, {
                      videoIds: [...activeQueue.videoIds, v.id],
                    })
                    setMenuId(null)
                  }}
                >
                  Add to “{activeQueue.name}”
                </button>
              )}
              <TopicPicker
                value={v.topicIds ?? []}
                onChange={(ids) => updateVideo(v.id, { topicIds: ids })}
              />
              <VideoNotes
                notes={v.notes}
                onSave={(n) => updateVideo(v.id, { notes: n })}
                onJump={(sec) => {
                  openWatch(v.id)
                  window.setTimeout(() => jumpTo(sec), 400)
                }}
              />
              {v.videoId && (
                <button
                  type="button"
                  className="yt-action"
                  onClick={() => {
                    setMenuId(null)
                    const win = openLinkedNotesTab(v)
                    if (!win) {
                      window.location.assign(
                        videoCaptureHref({
                          videoId: v.videoId!,
                          section: canonicalizeVideoSection(v.section),
                          pad: true,
                        }),
                      )
                    }
                  }}
                >
                  Notes pad
                </button>
              )}
              <label className="yt-menu-section">
                <span>Move to section</span>
                <select
                  value={canonicalizeVideoSection(v.section)}
                  onChange={(e) => {
                    updateVideo(v.id, {
                      section: canonicalizeVideoSection(e.target.value),
                    })
                    setMenuId(null)
                  }}
                >
                  {sectionOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label className="yt-menu-slider">
                <span>Adjust % (watched elsewhere)</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={v.pct}
                  onChange={(e) =>
                    updateVideo(v.id, {
                      pct: Number(e.target.value),
                      watchedSec:
                        v.durationSec != null
                          ? (Number(e.target.value) / 100) * v.durationSec
                          : v.watchedSec,
                    })
                  }
                />
              </label>
              <button
                type="button"
                className="danger-text"
                onClick={() => {
                  if (confirm(`Remove “${v.title}”?`)) removeVideo(v.id)
                  if (activeId === v.id) setActiveId(null)
                  setMenuId(null)
                }}
              >
                Delete
              </button>
            </div>
          )}
        </div>
      </article>
    )
  }

  const displayPct = livePct ?? active?.pct ?? 0
  const displayWatchedSec = Math.floor(
    liveWatchedSec ?? active?.watchedSec ?? 0,
  )
  const displayDurationSec =
    liveDurationSec ?? active?.durationSec ?? null
  const watchedLabel =
    displayDurationSec != null
      ? `${formatDuration(displayWatchedSec)} / ${formatDuration(displayDurationSec)}`
      : displayWatchedSec > 0
        ? formatDuration(displayWatchedSec)
        : null
  const activeRate = normalizePlaybackRate(active?.playbackRate)

  const activeNotebookNotes = active?.videoId
    ? notesForVideo(active.videoId)
    : []
  const activeSectionNotes = active
    ? notesForSection(canonicalizeVideoSection(active.section))
    : []

  return (
    <div
      className={`videos-page yt-library yt-studio${active ? ' is-watching' : ''}${
        active && splitNotes ? ' yt-split-on' : ''
      }${
        active && splitNotes
          ? splitLayout === 'stack'
            ? ' yt-split-stack'
            : ' yt-split-side'
          : ''
      }`}
    >
      <header className="section-head yt-page-head">
        <div className="yt-page-head-main">
          <h1>YouTube library</h1>
          {totals.n > 0 && (
            <div className="yt-stat-chips" aria-label="Library summary">
              <span>
                <strong>{totals.n}</strong> videos
              </span>
              <span>
                <strong>{totals.avg}%</strong> avg
              </span>
              {totals.inProgress > 0 && (
                <span>
                  <strong>{totals.inProgress}</strong> in progress
                </span>
              )}
              {totals.done > 0 && (
                <span>
                  <strong>{totals.done}</strong> done
                </span>
              )}
              {rewatch.length > 0 && (
                <span>
                  <strong>{rewatch.length}</strong> rewatch due
                </span>
              )}
            </div>
          )}
        </div>
        <div className="yt-header-actions">
          <button
            type="button"
            className={`yt-split-toggle${splitNotes ? ' on' : ''}`}
            aria-pressed={splitNotes}
            onClick={() => toggleSplitNotes(!splitNotes)}
            title="Watch with live note pad beside or under the player"
          >
            <span className="material-symbols-outlined" aria-hidden>
              vertical_split
            </span>
            Split Notes
          </button>
          {splitNotes && (
            <div
              className="yt-layout-toggle"
              role="group"
              aria-label="Video and notes layout"
            >
              <button
                type="button"
                className={splitLayout === 'side' ? 'on' : ''}
                aria-pressed={splitLayout === 'side'}
                title="Side by side"
                onClick={() => setSplitLayoutMode('side')}
              >
                <span className="material-symbols-outlined" aria-hidden>
                  view_column
                </span>
                Side
              </button>
              <button
                type="button"
                className={splitLayout === 'stack' ? 'on' : ''}
                aria-pressed={splitLayout === 'stack'}
                title="Video above notes"
                onClick={() => setSplitLayoutMode('stack')}
              >
                <span className="material-symbols-outlined" aria-hidden>
                  view_agenda
                </span>
                Stack
              </button>
            </div>
          )}
          <Link
            className="yt-ghost-btn"
            to={`/youtube/notes?section=${encodeURIComponent(
              filter !== 'All' ? filter : 'GK Static',
            )}`}
          >
            Section notes
          </Link>
          <button
            type="button"
            className="btn primary yt-add-btn"
            onClick={() => setComposerOpen((o) => !o)}
          >
            {composerOpen ? 'Close' : 'Add'}
          </button>
        </div>
      </header>

      {!active && notesTabBlocked && (
        <div className="yt-section-fix cardish" role="status">
          <p>Notes tab was blocked by the browser. Open it here:</p>
          <a
            className="btn primary"
            href={notesTabBlocked}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setNotesTabBlocked(null)}
          >
            Open linked notes tab
          </a>
        </div>
      )}

      {!active && englishVocabCount > 0 && (
        <div className="yt-section-fix cardish" role="status">
          <p>
            <strong>{englishVocabCount}</strong> video
            {englishVocabCount === 1 ? '' : 's'} are under{' '}
            <strong>English · Vocab</strong>. If those are your GK / Polity
            links (section was meant to be “gk static”), move them in one click:
          </p>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              const n = reassignVideosSection('English · Vocab', 'GK Static')
              setFilter('GK Static')
              setSection('GK Static')
              setError(
                n
                  ? `Moved ${n} video${n === 1 ? '' : 's'} to GK Static.`
                  : 'Nothing to move.',
              )
            }}
          >
            Move English · Vocab → GK Static
          </button>
        </div>
      )}

      {composerOpen && (
        <section className="video-composer" aria-label="Add to YouTube library">
          <div className="yt-composer-top">
            <h2>{composerMode === 'playlist' ? 'Import playlist' : 'Add video'}</h2>
            <div className="yt-mode-toggle" role="tablist" aria-label="Add mode">
              <button
                type="button"
                role="tab"
                aria-selected={composerMode === 'video'}
                className={composerMode === 'video' ? 'active' : ''}
                onClick={() => {
                  setComposerMode('video')
                  setError('')
                }}
              >
                Single video
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={composerMode === 'playlist'}
                className={composerMode === 'playlist' ? 'active' : ''}
                onClick={() => {
                  setComposerMode('playlist')
                  setError('')
                }}
              >
                Playlist
              </button>
            </div>
          </div>

          {composerMode === 'video' ? (
            <>
              <div className="video-composer-grid">
                <label className="video-url-field">
                  <span>YouTube link</span>
                  <input
                    type="url"
                    value={url}
                    onChange={(e) => {
                      setUrl(e.target.value)
                      titleTouched.current = false
                    }}
                    placeholder="https://youtu.be/… or youtube.com/watch?v=…"
                    autoFocus
                  />
                  {lookupState === 'loading' && (
                    <em className="yt-lookup">Fetching title from YouTube…</em>
                  )}
                  {lookupState === 'ok' && (
                    <em className="yt-lookup ok">Details loaded from YouTube</em>
                  )}
                  {lookupState === 'fail' && (
                    <em className="yt-lookup fail">
                      Couldn’t fetch details — type a title manually.
                    </em>
                  )}
                </label>
                <label>
                  <span>Topic / title</span>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => {
                      titleTouched.current = true
                      setTitle(e.target.value)
                    }}
                    placeholder="Auto-fills from the link"
                    maxLength={120}
                  />
                </label>
                <label>
                  <span>Channel</span>
                  <input
                    type="text"
                    value={channel}
                    onChange={(e) => setChannel(e.target.value)}
                    placeholder="Auto-fills from YouTube"
                    maxLength={80}
                  />
                </label>
                <label>
                  <span>Section</span>
                  <select
                    value={section}
                    onChange={(e) => {
                      setSection(e.target.value)
                      setCustomSection('')
                    }}
                  >
                    {sectionOptions.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Or custom section</span>
                  <input
                    type="text"
                    value={customSection}
                    onChange={(e) => setCustomSection(e.target.value)}
                    placeholder="e.g. Polity — overrides dropdown"
                    maxLength={64}
                  />
                </label>
                <label className="video-url-field">
                  <span>Notes (optional)</span>
                  <input
                    type="text"
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="e.g. revise synonyms at 12:40"
                    maxLength={400}
                  />
                </label>
              </div>
              <TopicPicker value={topicIds} onChange={setTopicIds} />
              {error && <p className="video-error">{error}</p>}
              <button type="button" className="btn primary" onClick={onAdd}>
                Save to library
              </button>
            </>
          ) : (
            <>
              <div className="video-composer-grid">
                <label className="video-url-field">
                  <span>Playlist link</span>
                  <input
                    type="url"
                    value={playlistUrl}
                    onChange={(e) => {
                      setPlaylistUrl(e.target.value)
                      setPlaylistMsg('')
                    }}
                    placeholder="youtube.com/playlist?list=PL… or watch?v=…&list=PL…"
                    autoFocus
                  />
                  {playlistState === 'loading' && (
                    <em className="yt-lookup">Loading playlist…</em>
                  )}
                  {playlistState === 'ok' && playlistPreview && (
                    <em className="yt-lookup ok">
                      Found “{playlistPreview.title}” · {playlistPreview.items.length}{' '}
                      video{playlistPreview.items.length === 1 ? '' : 's'}
                      {playlistPreview.truncated ? ' (recent items)' : ''}
                    </em>
                  )}
                  {playlistState === 'fail' && (
                    <em className="yt-lookup fail">
                      Couldn’t load that playlist — check the link is public.
                    </em>
                  )}
                </label>
                <label className="yt-check-label">
                  <input
                    type="checkbox"
                    checked={usePlaylistTitle}
                    onChange={(e) => setUsePlaylistTitle(e.target.checked)}
                  />
                  <span>Use playlist name as section</span>
                </label>
                {!usePlaylistTitle && (
                  <>
                    <label>
                      <span>Section</span>
                      <select
                        value={section}
                        onChange={(e) => {
                          setSection(e.target.value)
                          setCustomSection('')
                        }}
                      >
                        {sectionOptions.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>Or custom section</span>
                      <input
                        type="text"
                        value={customSection}
                        onChange={(e) => setCustomSection(e.target.value)}
                        placeholder="e.g. Polity — overrides dropdown"
                        maxLength={64}
                      />
                    </label>
                  </>
                )}
              </div>
              <TopicPicker value={topicIds} onChange={setTopicIds} />
              {playlistPreview && playlistPreview.items.length > 0 && (
                <div className="yt-playlist-preview" aria-label="Playlist preview">
                  <p className="yt-playlist-preview-head">
                    Preview
                    {playlistPreview.channel
                      ? ` · ${playlistPreview.channel}`
                      : ''}
                  </p>
                  <ul>
                    {playlistPreview.items.slice(0, 8).map((item) => (
                      <li key={item.videoId}>
                        <img
                          src={youtubeThumbnailUrl(item.videoId, 'mq')}
                          alt=""
                          loading="lazy"
                        />
                        <span>{item.title}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {error && <p className="video-error">{error}</p>}
              {playlistMsg && <p className="yt-lookup ok">{playlistMsg}</p>}
              <button
                type="button"
                className="btn primary"
                disabled={
                  !playlistPreview?.items.length || playlistState === 'loading'
                }
                onClick={onImportPlaylist}
              >
                Import {playlistPreview?.items.length ?? 0} to library
              </button>
            </>
          )}
        </section>
      )}

      {!active && videoLibrary.length > 0 && (
        <section className="yt-study-strips" aria-label="Study strips">
          {dailyMix.length > 0 && (
            <div className="yt-strip">
              <div className="yt-section-head">
                <h2 className="roadmap-section-title">Daily Mix</h2>
                <span className="muted-line">Unfinished + due rewatches</span>
              </div>
              <div className="yt-rail">
                {dailyMix.map((r) => renderThumbCard(r.video, true))}
              </div>
            </div>
          )}
          {rewatch.length > 0 && (
            <div className="yt-strip">
              <div className="yt-section-head">
                <h2 className="roadmap-section-title">Rewatch due</h2>
                <span className="muted-line">Spaced 3 / 7 / 21 days</span>
              </div>
              <div className="yt-rail">
                {rewatch.slice(0, 8).map((v) => renderThumbCard(v, true))}
              </div>
            </div>
          )}
        </section>
      )}

      {!active && (
        <section className="yt-queues" aria-label="Study queues">
          <div className="yt-section-head">
            <h2 className="roadmap-section-title">Study queues</h2>
          </div>
          <div className="yt-queue-create">
            <input
              type="text"
              value={queueName}
              onChange={(e) => setQueueName(e.target.value)}
              placeholder="e.g. Week 12 English"
              maxLength={80}
            />
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                const q = addVideoQueue(queueName)
                if (q) {
                  setQueueName('')
                  setActiveQueueId(q.id)
                }
              }}
            >
              New queue
            </button>
          </div>
          {videoQueues.length > 0 && (
            <div className="yt-queue-tabs">
              {videoQueues.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  className={activeQueue?.id === q.id ? 'active' : ''}
                  onClick={() => setActiveQueueId(q.id)}
                >
                  {q.name}
                  <em>{q.videoIds.length}</em>
                </button>
              ))}
            </div>
          )}
          {activeQueue && (
            <div className="yt-queue-panel">
              <div className="yt-queue-panel-head">
                <strong>{activeQueue.name}</strong>
                <div className="yt-watch-actions">
                  {activeQueue.videoIds[0] && (
                    <button
                      type="button"
                      className="yt-action solid"
                      onClick={() => openWatch(activeQueue.videoIds[0])}
                    >
                      Play queue
                    </button>
                  )}
                  <button
                    type="button"
                    className="yt-action"
                    onClick={() => {
                      if (confirm(`Delete queue “${activeQueue.name}”?`)) {
                        removeVideoQueue(activeQueue.id)
                        setActiveQueueId(null)
                      }
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
              {activeQueue.videoIds.length === 0 ? (
                <p className="muted-line">
                  Empty — use More → Add to queue on any video.
                </p>
              ) : (
                <ul className="yt-queue-list">
                  {activeQueue.videoIds.map((id, index) => {
                    const v = videoLibrary.find((x) => x.id === id)
                    if (!v) return null
                    return (
                      <li
                        key={id}
                        draggable
                        onDragStart={() => setDragId(id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (!dragId || dragId === id) return
                          const ids = [...activeQueue.videoIds]
                          const from = ids.indexOf(dragId)
                          const to = ids.indexOf(id)
                          if (from < 0 || to < 0) return
                          ids.splice(from, 1)
                          ids.splice(to, 0, dragId)
                          reorderVideoQueue(activeQueue.id, ids)
                          setDragId(null)
                        }}
                      >
                        <span className="yt-queue-handle" aria-hidden>
                          ⋮⋮
                        </span>
                        <span className="yt-upnext-index">{index + 1}</span>
                        <button
                          type="button"
                          className="yt-queue-title"
                          onClick={() => openWatch(id)}
                        >
                          {v.title}
                        </button>
                        <button
                          type="button"
                          className="ghost"
                          onClick={() =>
                            updateVideoQueue(activeQueue.id, {
                              videoIds: activeQueue.videoIds.filter(
                                (x) => x !== id,
                              ),
                            })
                          }
                        >
                          Remove
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      {active && active.videoId && (
        <section
          ref={(node) => {
            watchRef.current = node
            if (splitNotes) {
              splitResize.containerRef.current = node
            }
          }}
          className={`yt-theater${
            splitNotes
              ? ` yt-theater--split yt-theater--resizable yt-theater--${splitLayout}`
              : ''
          }${splitNotes && splitResize.isResizing ? ' is-resizing' : ''}`}
          style={splitNotes ? splitResize.style : undefined}
          aria-label="Now watching"
          tabIndex={-1}
        >
          <div className={splitNotes ? 'yt-split-watch' : 'yt-theater-stack'}>
          <div className="yt-theater-main">
            <div className="yt-stage">
              {showEmbed ? (
                <YouTubeProgressPlayer
                  videoId={active.videoId}
                  startSeconds={
                    active.pct >= 90
                      ? 0
                      : Math.max(0, Math.floor(active.watchedSec))
                  }
                  initialPeakSec={active.watchedSec}
                  knownDurationSec={active.durationSec}
                  playbackRate={activeRate}
                  seekRequest={seekRequest}
                  pauseRequest={pauseRequest}
                  onEnded={onPlayerEnded}
                  onPlaybackRateChange={(rate) =>
                    setVideoSpeed(active.id, rate)
                  }
                  onProgress={({ watchedSec, durationSec, pct }) => {
                    setLivePct(pct)
                    setLiveWatchedSec(watchedSec)
                    setLiveDurationSec(durationSec)
                    const cur = activeRef.current
                    if (!cur || cur.id !== active.id) return

                    // Reject ad-length spikes that would wipe resume
                    const known = cur.durationSec
                    if (
                      known &&
                      known > 90 &&
                      durationSec > 0 &&
                      durationSec < known * 0.5
                    ) {
                      return
                    }
                    if (watchedSec + 15 < cur.watchedSec && pct < cur.pct) {
                      return
                    }

                    const nextDuration =
                      !known || durationSec >= known * 0.9
                        ? durationSec
                        : known
                    const nextWatched = Math.max(cur.watchedSec, watchedSec)
                    const nextPct = Math.max(cur.pct, pct)

                    if (
                      nextPct > cur.pct ||
                      nextWatched > cur.watchedSec + 1 ||
                      (nextDuration && nextDuration !== cur.durationSec)
                    ) {
                      updateVideo(cur.id, {
                        watchedSec: nextWatched,
                        durationSec: nextDuration,
                        pct: nextPct,
                        lastPlayedAt: new Date().toISOString(),
                      })
                    }
                  }}
                />
              ) : (
                <div className="yt-external-panel">
                  <p>
                    Playing on YouTube (Premium can remove ads there). Progress
                    won’t auto-update — log it below when you’re back.
                  </p>
                  <div className="yt-watch-actions">
                    <a
                      className="yt-action solid"
                      href={youtubeWatchUrl(active.videoId, {
                        startSec: resumeStartSec(active),
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        externalOpenedAt.current = Date.now()
                        setLogNudge(false)
                      }}
                    >
                      Open again ↗
                    </a>
                    <a
                      className="yt-action"
                      href="https://www.youtube.com/premium"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      YouTube Premium
                    </a>
                    <button
                      type="button"
                      className="yt-action"
                      onClick={() => openWatch(active.id, { forceEmbed: true })}
                    >
                      Play in ExamPulse (auto %)
                    </button>
                  </div>
                </div>
              )}
              <div className="yt-stage-progress" aria-hidden>
                <span style={{ width: `${displayPct}%` }} />
              </div>
            </div>

            <div className="yt-now-meta">
              <div className="yt-now-tags">
                <span className="yt-tag">{active.section}</span>
                {active.channel && (
                  <span className="yt-tag soft">{active.channel}</span>
                )}
                {(active.topicIds ?? []).slice(0, 3).map((id) => {
                  const t = TOPICS.find((x) => x.id === id)
                  return t ? (
                    <span key={id} className="yt-tag soft">
                      {t.title}
                    </span>
                  ) : null
                })}
                {showEmbed && (
                  <span className="yt-auto-pill">Auto tracking</span>
                )}
              </div>
              <div className="yt-now-title-row">
                <h2>{active.title}</h2>
                <div className="yt-watch-actions">
                  <button
                    type="button"
                    className={`yt-action${splitNotes ? ' solid' : ''}`}
                    aria-pressed={splitNotes}
                    onClick={() => toggleSplitNotes(!splitNotes)}
                    title="Watch with live note pad beside the player"
                  >
                    {splitNotes ? 'Exit split' : 'Split notes'}
                  </button>
                  <a
                    className="yt-action"
                    href={youtubeWatchUrl(active.videoId, {
                      startSec: resumeStartSec(active),
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      if (!showEmbed) {
                        externalOpenedAt.current = Date.now()
                        setLogNudge(false)
                      }
                    }}
                  >
                    YouTube ↗
                  </a>
                  <button
                    type="button"
                    className="yt-action"
                    onClick={() => markDone(active, active.pct < 90)}
                  >
                    {active.pct >= 90 ? 'Reset' : 'Mark done'}
                  </button>
                  <button
                    type="button"
                    className="yt-action solid"
                    onClick={() => setActiveId(null)}
                  >
                    Close
                  </button>
                </div>
              </div>
              <label className="yt-external-toggle">
                <input
                  type="checkbox"
                  checked={preferExternal}
                  onChange={(e) => togglePreferExternal(e.target.checked)}
                />
                <span>
                  Open on YouTube instead of in-app player — Premium can kill
                  ads there, but you’ll log % manually (auto-track needs the
                  in-app player)
                </span>
              </label>
              <label className="yt-external-toggle">
                <input
                  type="checkbox"
                  checked={openNotesTab}
                  onChange={(e) => toggleOpenNotesTab(e.target.checked)}
                />
                <span>
                  Also open a floating Notes pad (Apple Notes–style window on
                  the right, linked to this video — write / paste screenshots)
                </span>
              </label>
              {notesTabBlocked && (
                <div className="yt-section-fix cardish" role="status">
                  <p>
                    Browser blocked the notes tab. Open it once manually:
                  </p>
                  <a
                    className="btn primary"
                    href={notesTabBlocked}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setNotesTabBlocked(null)}
                  >
                    Open notes for this video
                  </a>
                </div>
              )}

              <div className="yt-meta-facts" aria-label="Video metadata">
                <span>
                  <em>Resume</em>
                  {resumeLabel(active, displayWatchedSec)}
                </span>
                <span>
                  <em>Position</em>
                  {watchedLabel ?? '—'}
                </span>
                <span>
                  <em>Progress</em>
                  {displayPct}%
                </span>
                <span>
                  <em>Speed</em>
                  {activeRate}×
                </span>
                {active.channel && (
                  <span>
                    <em>Channel</em>
                    {active.channel}
                  </span>
                )}
                {active.lastPlayedAt && (
                  <span>
                    <em>Last played</em>
                    {new Date(active.lastPlayedAt).toLocaleString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
              </div>

              <div
                className="yt-speed-control"
                role="group"
                aria-label="Playback speed"
              >
                <span className="yt-speed-label">Speed</span>
                {PLAYBACK_RATES.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    className={activeRate === rate ? 'active' : ''}
                    onClick={() => setVideoSpeed(active.id, rate)}
                  >
                    {rate}×
                  </button>
                ))}
              </div>

              {!showEmbed ? (
                <ExternalProgressLog
                  video={active}
                  nudge={logNudge}
                  onApply={(patch) => applyManualProgress(active.id, patch)}
                  onClearNudge={() => setLogNudge(false)}
                />
              ) : (
                <div className="yt-progress-panel">
                  <div className="yt-progress-meta">
                    <strong>{displayPct}%</strong>
                    {watchedLabel && <span>{watchedLabel}</span>}
                    {displayDurationSec != null && displayPct < 100 && (
                      <span className="yt-left">
                        {formatDuration(
                          Math.max(0, displayDurationSec - displayWatchedSec),
                        )}{' '}
                        left
                      </span>
                    )}
                  </div>
                  <div className="video-progress-track" aria-hidden>
                    <span style={{ width: `${displayPct}%` }} />
                  </div>
                </div>
              )}

              {!splitNotes && (
                <>
                  <VideoNotes
                    notes={active.notes}
                    onSave={(n) => updateVideo(active.id, { notes: n })}
                    onJump={jumpTo}
                  />

                  {active.videoId && (
                    <VideoNotebook
                      videoId={active.videoId}
                      section={canonicalizeVideoSection(active.section)}
                      libraryVideoId={active.id}
                      title={active.title}
                      notes={activeNotebookNotes}
                      preferExternal={preferExternal}
                      onAdd={addNote}
                      onRemove={removeNote}
                    />
                  )}

                  <div
                    className="yt-watch-actions"
                    style={{ marginTop: '0.75rem' }}
                  >
                    <button
                      type="button"
                      className="yt-action"
                      onClick={() => {
                        if (!active.videoId) return
                        const win = openLinkedNotesTab(active)
                        if (!win) {
                          window.location.assign(
                            videoCaptureHref({
                              videoId: active.videoId,
                              section: canonicalizeVideoSection(active.section),
                              pad: true,
                            }),
                          )
                        }
                      }}
                    >
                      Open notes pad
                    </button>
                    <Link
                      className="yt-action"
                      to={`/youtube/notes?section=${encodeURIComponent(
                        canonicalizeVideoSection(active.section),
                      )}`}
                    >
                      Section notes (
                      {
                        notesForSection(
                          canonicalizeVideoSection(active.section),
                        ).length
                      }
                      )
                    </Link>
                  </div>
                </>
              )}
            </div>
          </div>

          <aside className="yt-upnext" aria-label="Up next">
            <div className="yt-upnext-head">
              <h3>Up next</h3>
              <label className="yt-autoplay">
                <input
                  type="checkbox"
                  checked={autoplay}
                  onChange={(e) => setAutoplay(e.target.checked)}
                />
                Autoplay
              </label>
            </div>
            <div className="yt-mode-toggle yt-upnext-modes" role="tablist">
              {(
                [
                  ['section', 'This section'],
                  ['related', 'Related'],
                  ['all', 'All library'],
                ] as Array<[UpNextMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  role="tab"
                  aria-selected={upNextMode === mode}
                  className={upNextMode === mode ? 'active' : ''}
                  onClick={() => setUpNextMode(mode)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="yt-upnext-list">
              {upNext.length === 0 ? (
                <p className="yt-upnext-empty">
                  Nothing queued in this view — try Related or All library.
                </p>
              ) : (
                upNext.map((r, i) => renderUpNextRow(r.video, r.reason, i))
              )}
            </div>
          </aside>
          </div>

          {splitNotes ? (
            <PaneResizeHandle
              index={0}
              active={splitResize.activeHandle === 0}
              orientation={splitLayout === 'stack' ? 'row' : 'column'}
              label={
                splitLayout === 'stack'
                  ? 'Resize video and notes height'
                  : 'Resize player and notes'
              }
              onResizeStart={splitResize.startResize}
              onReset={splitResize.reset}
            />
          ) : null}

          {splitNotes && active.videoId ? (
            <aside
              className="yt-split-pad"
              aria-label="Live note pad"
              onFocusCapture={requestPause}
            >
              <div
                className={`yt-split-pad-bar${
                  splitPadBarCollapsed ? ' is-collapsed' : ''
                }`}
              >
                {splitPadBarCollapsed ? (
                  <>
                    <button
                      type="button"
                      className="yt-split-pad-peek"
                      title="Show layout controls"
                      onClick={() => {
                        setSplitPadBarCollapsed(false)
                        saveSplitPadBarCollapsed(false)
                      }}
                    >
                      <span className="material-symbols-outlined" aria-hidden>
                        edit_note
                      </span>
                      Notes chrome
                      <span aria-hidden>▾</span>
                    </button>
                    <button
                      type="button"
                      className="yt-ghost-btn"
                      onClick={() => setActiveId(null)}
                    >
                      Close
                    </button>
                  </>
                ) : (
                  <>
                    <div className="yt-split-pad-title">
                      <span className="material-symbols-outlined" aria-hidden>
                        edit_note
                      </span>
                      <strong>
                        {active.title.length > 42
                          ? `${active.title.slice(0, 40)}…`
                          : active.title}
                      </strong>
                    </div>
                    <div className="yt-split-pad-actions">
                      <div
                        className="yt-layout-toggle"
                        role="group"
                        aria-label="Video and notes layout"
                      >
                        <button
                          type="button"
                          className={splitLayout === 'side' ? 'on' : ''}
                          aria-pressed={splitLayout === 'side'}
                          title="Side by side"
                          onClick={() => setSplitLayoutMode('side')}
                        >
                          <span
                            className="material-symbols-outlined"
                            aria-hidden
                          >
                            view_column
                          </span>
                          Side
                        </button>
                        <button
                          type="button"
                          className={splitLayout === 'stack' ? 'on' : ''}
                          aria-pressed={splitLayout === 'stack'}
                          title="Video above notes"
                          onClick={() => setSplitLayoutMode('stack')}
                        >
                          <span
                            className="material-symbols-outlined"
                            aria-hidden
                          >
                            view_agenda
                          </span>
                          Stack
                        </button>
                      </div>
                      <label className="yt-auto-pause">
                        <input
                          type="checkbox"
                          checked={autoPause}
                          onChange={(e) => toggleAutoPause(e.target.checked)}
                        />
                        <span>Auto-pause</span>
                      </label>
                      <button
                        type="button"
                        className="yt-ghost-btn"
                        onClick={() => {
                          const win = openLinkedNotesTab(active)
                          if (!win && active.videoId) {
                            window.location.assign(
                              videoCaptureHref({
                                videoId: active.videoId,
                                section: canonicalizeVideoSection(
                                  active.section,
                                ),
                                pad: true,
                              }),
                            )
                          }
                        }}
                      >
                        Pop out
                      </button>
                      <button
                        type="button"
                        className="yt-ghost-btn"
                        onClick={() => toggleSplitNotes(false)}
                      >
                        Exit split
                      </button>
                      <button
                        type="button"
                        className="yt-ghost-btn"
                        title="Collapse this bar"
                        onClick={() => {
                          setSplitPadBarCollapsed(true)
                          saveSplitPadBarCollapsed(true)
                        }}
                      >
                        ▴
                      </button>
                      <button
                        type="button"
                        className="yt-ghost-btn"
                        onClick={() => setActiveId(null)}
                      >
                        Close
                      </button>
                    </div>
                  </>
                )}
              </div>
              <div className="yt-split-pad-body">
                <VideoNotesPad
                  videoId={active.videoId}
                  section={canonicalizeVideoSection(active.section)}
                  folderTitle={active.title}
                  notes={activeNotebookNotes}
                  continueNotes={activeSectionNotes}
                  ready={notesReady}
                  libraryVideoId={active.id}
                  defaultTopicIds={active.topicIds}
                  embedded
                  onEnsureLibrary={async () => ({ id: active.id })}
                  onAdd={(input) =>
                    addNote({
                      ...input,
                      videoId: active.videoId!,
                      libraryVideoId: active.id,
                      section:
                        input.section ||
                        canonicalizeVideoSection(active.section),
                    })
                  }
                  onUpdate={updateNote}
                  onRemove={removeNote}
                />
              </div>
            </aside>
          ) : null}
        </section>
      )}

      {videoLibrary.length > 0 && !active && (
        <div className="yt-filters">
          <div className="yt-filters-top">
            <label className="yt-search">
              <span className="search-icon" aria-hidden>
                ⌕
              </span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, channel, section, notes…"
              />
              {query && (
                <button
                  type="button"
                  className="yt-search-clear"
                  aria-label="Clear search"
                  onClick={() => setQuery('')}
                >
                  ×
                </button>
              )}
            </label>
            {filtersActive && (
              <button
                type="button"
                className="yt-clear-filters"
                onClick={clearFilters}
              >
                Clear filters
              </button>
            )}
          </div>

          <div className="yt-filter-group">
            <p className="yt-filter-label">Status</p>
            <div className="yt-seg" role="tablist" aria-label="Status">
              {(
                ['All', 'In progress', 'Done', 'Not started'] as StatusFilter[]
              ).map((s) => (
                <button
                  key={s}
                  type="button"
                  role="tab"
                  aria-selected={status === s}
                  className={status === s ? 'active' : ''}
                  onClick={() => setStatus(s)}
                >
                  {s}
                  <em>{statusCounts[s]}</em>
                </button>
              ))}
            </div>
          </div>

          {sections.length > 1 && (
            <div className="yt-filter-group">
              <p className="yt-filter-label">Section</p>
              <div className="yt-chips" role="tablist" aria-label="Section">
                {sections.map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="tab"
                    aria-selected={filter === s}
                    className={filter === s ? 'active' : ''}
                    onClick={() => setFilter(s)}
                  >
                    {s}
                    <em>
                      {s === 'All'
                        ? videoLibrary.length
                        : (sectionCounts.get(s) ?? 0)}
                    </em>
                  </button>
                ))}
              </div>
            </div>
          )}

          {filtersActive && (
            <p className="yt-filter-result">
              Showing {filtered.length} of {videoLibrary.length}
            </p>
          )}
        </div>
      )}

      {!active &&
        filter === 'All' &&
        !query &&
        status === 'All' &&
        (() => {
          const cont = loadNotesContinue()
          if (!cont?.videoId) return null
          const match = videoLibrary.find((v) => v.videoId === cont.videoId)
          return (
            <section
              className="yt-continue-notes"
              aria-label="Continue notes"
            >
              <button
                type="button"
                className="yt-continue-notes-card"
                onClick={() => {
                  const href = videoCaptureHref({
                    videoId: cont.videoId,
                    section: cont.section,
                    pad: true,
                  })
                  openNotesPadWindow(href, cont.videoId)
                }}
              >
                <div>
                  <em className="yt-continue-notes-kicker">Continue notes</em>
                  <strong>
                    {match?.title || cont.folderTitle || cont.videoId}
                  </strong>
                  <span>
                    {cont.noteTitle
                      ? cont.noteTitle
                      : cont.section
                        ? cont.section
                        : 'Open pad'}
                    {' · '}
                    {new Date(cont.updatedAt).toLocaleString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <span className="yt-continue-notes-go">Open pad →</span>
              </button>
            </section>
          )
        })()}

      {!active &&
        continueWatching.length > 0 &&
        filter === 'All' &&
        !query &&
        status === 'All' && (
          <section className="yt-continue" aria-label="Continue watching">
            <h2 className="roadmap-section-title">Continue watching</h2>
            <div className="yt-rail">
              {continueWatching.map((v) => renderThumbCard(v, true))}
            </div>
          </section>
        )}

      {grouped.length === 0 ? (
        <p className="group-empty">
          {videoLibrary.length === 0
            ? 'No videos yet — tap Add and paste a YouTube link or playlist.'
            : 'No videos match this filter.'}
        </p>
      ) : (
        !active &&
        grouped.map(([sec, items]) => (
          <section key={sec} className="video-section-block">
            <div className="yt-section-head">
              <h2 className="roadmap-section-title">{sec}</h2>
              <span className="muted-line">
                {items.filter((v) => v.pct >= 90).length}/{items.length} done
                {' · '}
                <Link
                  to={`/youtube/notes?section=${encodeURIComponent(sec)}`}
                >
                  Notes ({notesForSection(sec).length})
                </Link>
              </span>
            </div>
            <div className="yt-grid">{items.map((v) => renderThumbCard(v))}</div>
          </section>
        ))
      )}

      {active && !splitNotes && (
        <section className="yt-library-rest" aria-label="Library">
          <div className="yt-section-head">
            <h2 className="roadmap-section-title">Library</h2>
            <button
              type="button"
              className="ghost"
              onClick={() => setActiveId(null)}
            >
              Browse all
            </button>
          </div>
          <div className="yt-rail">
            {videoLibrary.slice(0, 12).map((v) => renderThumbCard(v, true))}
          </div>
        </section>
      )}
    </div>
  )
}
