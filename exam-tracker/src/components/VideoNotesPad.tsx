import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'

/** Drag MIME for screenshots and Q&A cards (reorder in the note). */
const NOTE_BLOCK_DRAG_MIME = 'application/x-exampulse-note-block'
/** @deprecated alias — older image-only drags */
const NOTE_IMAGE_DRAG_MIME = NOTE_BLOCK_DRAG_MIME
import { TOPICS } from '../data/topics'
import {
  NOTE_FONT_PRESETS,
  autoFormatMarkdown,
  type NoteFontPreset,
} from '../utils/autoFormat'
import {
  clipboardHasImages,
  normalizeClipboard,
} from '../utils/clipboardNormalize'
import {
  EMPTY_COACH_TIPS,
  detectSlashQuery,
  extractNoteOutline,
  CALLOUT_SLASH_IDS,
  calloutMarkdown,
  filterSlashCommands,
  loadFocusMode,
  loadPadTopCollapsed,
  loadPadToolsCollapsed,
  savePadTopCollapsed,
  savePadToolsCollapsed,
  NOTE_PAPER_THEMES,
  loadPaperTheme,
  loadReaderMode,
  loadTypeScale,
  saveFocusMode,
  saveNotesContinue,
  savePaperTheme,
  saveReaderMode,
  saveTypeScale,
  savedAgoLabel,
  type NotePaperTheme,
  type SlashCommand,
} from '../utils/notePadUi'
import {
  extractKeyTermsFromNotes,
  extractNoteStamps,
} from '../utils/noteStudyExtras'
import { buildRevisionSheet } from '../utils/notePipeline'
import {
  blocksHaveContent,
  clearPadDraft,
  cloneNoteBlocks,
  compactNoteBlocks,
  noteFormatScore,
  compressNoteImageFile,
  emptyDraftBlocks,
  emptyTextBlock,
  formatNoteClock,
  insertImageAfterText,
  insertQaAfterText,
  isBlankTextBlock,
  loadPadDraft,
  moveMediaBlockToIndex,
  newNoteId,
  noteBlocks,
  notePreview,
  noteThumb,
  noteTitle,
  parseNoteTime,
  savePadDraft,
  type NoteQaPayload,
  type VideoNoteBlock,
  type VideoNoteEntry,
  type VideoNoteImage,
} from '../utils/videoNotes'
import {
  bareUrlToMarkdownLink,
  clearFindHighlights,
  editablePlainCaret,
  focusFindHit,
  highlightFindMatches,
  placeCaretEnd,
  selectPlainRange,
  selectedPlainIn,
  selectionInTableCell,
  splitMarkdownAtPlainCaret,
  tabTableCell,
} from '../utils/noteEditorHtml'
import { youtubeWatchUrl } from '../utils/videoLibrary'
import {
  downloadNoteMarkdown,
  noteWordStats,
  printNotePdf,
} from '../utils/noteExtras'
import {
  listNoteVersions,
  pushNoteVersion,
  type NoteVersion,
} from '../utils/noteVersionsDb'
import { NoteBlocksRead } from './NoteRichText'
import {
  NoteRichEditor,
  type NoteRichEditorHandle,
} from './NoteRichEditor'
import { NotePadCoverMode } from './NotePadCoverMode'
import { NoteHandCanvas } from './NoteHandCanvas'
import { NoteShotInk } from './NoteShotInk'
import { NoteContinueMenu } from './NoteContinueMenu'
import { NoteTopicPills } from './NoteTopicPills'
import { VideoFrameSnip } from './VideoFrameSnip'
import { TidyShorthandBox } from './TidyShorthandBox'
import {
  NoteMarginColumn,
  emptyMarginData,
  type NoteMarginData,
} from './NoteMarginColumn'
import { NoteQaCard, NoteQaInsertForm } from './NoteQaCard'
import { ensureNoteImagesReady } from '../utils/notesCloudSync'
import { defaultTopicIdForSection } from '../utils/noteStudy'
import {
  captureFrameForSnip,
  captureYouTubePlayerFrame,
  findCaptureVideo,
  freezeVideoElement,
  getTabCaptureStream,
  hasLiveTabCapture,
  type CaptureFrame,
} from '../utils/videoFrameCapture'
import { getYouTubePlayerBridge } from '../utils/youtubePlayerBridge'

type SelBubble = {
  top: number
  left: number
  blockId: string
}

type SlashMenu = {
  top: number
  left: number
  blockId: string
  from: number
  to: number
  query: string
  items: SlashCommand[]
  active: number
}

type Props = {
  videoId: string
  section: string
  folderTitle: string
  timestampSec?: number
  notes: VideoNoteEntry[]
  ready: boolean
  libraryVideoId?: string
  /**
   * Section / marathon notes for Continue dropdown (Part 1 → Part 2).
   * Defaults to `notes` when omitted.
   */
  continueNotes?: VideoNoteEntry[]
  /** Default syllabus links from the library video */
  defaultTopicIds?: string[]
  /** Open this note id on hydrate (dashboard deep link). */
  initialNoteId?: string | null
  /** Hide YouTube-specific chrome when editing standalone notes. */
  standalone?: boolean
  /** Nest inside Notes Studio / YouTube split (inherit pane height). */
  embedded?: boolean
  /** Studio Edit/Read/Revise — forces reader chrome when 'read'. */
  studioMode?: 'edit' | 'read' | 'revise'
  /** Recall Studio grades → spaced revision on the open note. */
  onRecallGrade?: (
    result: 'remembered' | 'partial' | 'forgot',
  ) => void
  onEnsureLibrary: () => Promise<{ id: string }>
  onAdd: (input: {
    videoId: string
    section: string
    libraryVideoId?: string
    timestampSec?: number
    blocks: VideoNoteBlock[]
    topicIds?: string[]
    fontPreset?: NoteFontPreset
    marginNotes?: VideoNoteEntry['marginNotes']
    kind?: VideoNoteEntry['kind']
  }) => Promise<VideoNoteEntry>
  onUpdate: (
    id: string,
    patch: {
      blocks?: VideoNoteBlock[]
      timestampSec?: number
      section?: string
      topicIds?: string[]
      fontPreset?: NoteFontPreset
      sourceRefs?: VideoNoteEntry['sourceRefs']
      linkedNoteIds?: string[]
      marginNotes?: VideoNoteEntry['marginNotes']
    },
  ) => Promise<VideoNoteEntry>
  onRemove: (id: string) => Promise<void>
}

type SheetTab = 'list' | 'study'

/**
 * Apple Notes–style document pad with Excalidraw floating toolbar.
 * One continuous white paper: title → notes → screenshot → notes under it…
 */
export function VideoNotesPad({
  videoId,
  section,
  folderTitle,
  timestampSec,
  notes,
  ready,
  libraryVideoId,
  continueNotes,
  defaultTopicIds,
  initialNoteId = null,
  standalone = false,
  embedded = false,
  studioMode,
  onRecallGrade,
  onEnsureLibrary,
  onAdd,
  onUpdate,
  onRemove,
}: Props) {
  const [blocks, setBlocks] = useState<VideoNoteBlock[]>(() => emptyDraftBlocks())
  const [editingId, setEditingId] = useState<string | null>(null)
  const editingIdRef = useRef<string | null>(null)
  editingIdRef.current = editingId
  const [timeDraft, setTimeDraft] = useState('')
  const seedTopicIds = (): string[] => {
    if (defaultTopicIds?.length) return [...defaultTopicIds]
    if (standalone) return []
    const inferred = defaultTopicIdForSection(section)
    return inferred ? [inferred] : []
  }
  const [topicIds, setTopicIds] = useState<string[]>(() => seedTopicIds())
  const [fontPreset, setFontPreset] = useState<NoteFontPreset>(() => {
    try {
      const saved = localStorage.getItem('exampulse-note-font') as NoteFontPreset | null
      if (saved && NOTE_FONT_PRESETS.some((p) => p.id === saved)) return saved
    } catch {
      /* ignore */
    }
    return 'clean'
  })
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [savedAtMs, setSavedAtMs] = useState<number | null>(null)
  const [activeTextId, setActiveTextId] = useState<string | null>(null)
  const [focusTextId, setFocusTextId] = useState<string | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [sheetTab, setSheetTab] = useState<SheetTab>('list')
  const [tapeOn, setTapeOn] = useState(true)
  const [hydrated, setHydrated] = useState(false)
  const [focusMode, setFocusMode] = useState(() => loadFocusMode())
  const [topCollapsed, setTopCollapsed] = useState(() => loadPadTopCollapsed())
  const [toolsCollapsed, setToolsCollapsed] = useState(() =>
    loadPadToolsCollapsed(),
  )
  const [readerMode, setReaderMode] = useState(() => loadReaderMode())
  // Studio Read mode wins over the local reader toggle
  const effectiveReader = studioMode === 'read' || readerMode

  useEffect(() => {
    if (studioMode === 'read') setReaderMode(true)
    else if (studioMode === 'edit') setReaderMode(false)
  }, [studioMode])
  const [paperTheme, setPaperTheme] = useState<NotePaperTheme>(() =>
    loadPaperTheme(),
  )
  const [typeScale, setTypeScale] = useState(() => loadTypeScale())
  const [slashMenu, setSlashMenu] = useState<SlashMenu | null>(null)
  const [selBubble, setSelBubble] = useState<SelBubble | null>(null)
  const [coverOpen, setCoverOpen] = useState(false)
  const [coverMode, setCoverMode] = useState<
    | 'tape'
    | 'type'
    | 'match'
    | 'blurt'
    | 'quick'
    | 'formula'
    | 'explain'
    | 'progressive'
  >('tape')
  const [handOpen, setHandOpen] = useState(false)
  const [versionsOpen, setVersionsOpen] = useState(false)
  const [versions, setVersions] = useState<NoteVersion[]>([])
  const [restoreCaret, setRestoreCaret] = useState<{
    blockId: string
    offset: number
  } | null>(null)
  const caretRef = useRef<{ blockId: string | null; offset: number | null }>({
    blockId: null,
    offset: null,
  })
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findCount, setFindCount] = useState(0)
  const [findIndex, setFindIndex] = useState(0)
  const findInputRef = useRef<HTMLInputElement>(null)
  const plainPasteRef = useRef(false)
  const [dismissCoach, setDismissCoach] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [outlineOpen, setOutlineOpen] = useState(false)
  const [styleOpen, setStyleOpen] = useState(false)
  const [dropActive, setDropActive] = useState(false)
  /** Block id being dragged (image or Q&A) for reorder */
  const [dragBlockId, setDragBlockId] = useState<string | null>(null)
  /** Insert index while dragging (0 = before first block) */
  const [dropIndex, setDropIndex] = useState<number | null>(null)
  /** Sync mirrors — dragover runs before React re-renders state from dragstart */
  const dragBlockIdRef = useRef<string | null>(null)
  const dropIndexRef = useRef<number | null>(null)
  const blocksRef = useRef(blocks)
  blocksRef.current = blocks
  const [snipOpen, setSnipOpen] = useState(false)
  const [snipFrame, setSnipFrame] = useState<CaptureFrame | null>(null)
  const [snipStarting, setSnipStarting] = useState(false)
  const [shorthandOpen, setShorthandOpen] = useState(false)
  const [marginOpen, setMarginOpen] = useState(false)
  const [marginData, setMarginData] = useState<NoteMarginData>(() =>
    emptyMarginData(),
  )
  const [qaFormOpen, setQaFormOpen] = useState(false)
  const [readProgress, setReadProgress] = useState(0)
  /** YouTube split textbook chrome (cover / margin layout). */
  const ytTextbook = embedded && !studioMode
  /** User chose Fresh note — don't auto-open the newest existing sheet. */
  const preferFreshRef = useRef(false)
  /** Prevent re-hydrate when `notes` updates from cloud sync mid-edit. */
  const hydrateKeyRef = useRef<string | null>(null)
  const flushEditorBlocksRef = useRef<() => VideoNoteBlock[]>(() => [])
  const dragDepth = useRef(0)
  const fileRef = useRef<HTMLInputElement>(null)
  const editorRefs = useRef<Map<string, NoteRichEditorHandle>>(new Map())
  const paperRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const blurTimerRef = useRef<number | null>(null)

  const videoNotes = useMemo(
    () => [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [notes],
  )

  const switcherNotes = useMemo(() => {
    const pool = continueNotes?.length ? continueNotes : notes
    const byId = new Map<string, VideoNoteEntry>()
    for (const n of pool) byId.set(n.id, n)
    for (const n of notes) byId.set(n.id, n)
    return [...byId.values()].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    )
  }, [continueNotes, notes])

  const openNoteLabel = useMemo(() => {
    if (!editingId) return 'Fresh note'
    const hit =
      switcherNotes.find((n) => n.id === editingId) ||
      notes.find((n) => n.id === editingId)
    return hit ? noteTitle(hit) : 'Fresh note'
  }, [editingId, notes, switcherNotes])

  const openNote = useMemo(
    () =>
      editingId
        ? notes.find((n) => n.id === editingId) ||
          switcherNotes.find((n) => n.id === editingId) ||
          null
        : null,
    [editingId, notes, switcherNotes],
  )

  const noteMastered = Boolean(
    openNote?.revision &&
      (openNote.revision.reps >= 3 || openNote.revision.interval >= 21),
  )

  const topicLabels = useMemo(() => {
    return topicIds
      .map((id) => TOPICS.find((t) => t.id === id)?.title)
      .filter(Boolean) as string[]
  }, [topicIds])

  useEffect(() => {
    if (!ytTextbook) {
      setReadProgress(0)
      return
    }
    const root = canvasRef.current
    const scroller =
      (root?.querySelector('.an-pad-canvas') as HTMLElement | null) || root
    if (!scroller) return
    const onScroll = () => {
      const max = scroller.scrollHeight - scroller.clientHeight
      const pct =
        max <= 0 ? 100 : Math.min(100, Math.round((scroller.scrollTop / max) * 100))
      setReadProgress(pct)
    }
    onScroll()
    scroller.addEventListener('scroll', onScroll, { passive: true })
    return () => scroller.removeEventListener('scroll', onScroll)
  }, [ytTextbook, editingId, blocks.length])

  useEffect(() => {
    if (!ytTextbook) return
    if (paperTheme === 'day') {
      setPaperTheme('lined')
      savePaperTheme('lined')
    }
  }, [ytTextbook, paperTheme])

  const firstTextId = blocks.find((b) => b.type === 'text')?.id
  const hasContent = blocksHaveContent(blocks)
  const contentSig = useMemo(
    () =>
      JSON.stringify({
        blocks,
        topicIds,
        fontPreset,
        timeDraft,
        marginNotes: marginData,
      }),
    [blocks, topicIds, fontPreset, timeDraft, marginData],
  )
  const [lastSavedSig, setLastSavedSig] = useState('')
  /** True after any editor edit — even when markdown normalizes equal (spaces). */
  const [padDirty, setPadDirty] = useState(false)
  const unsaved = padDirty || (hasContent && contentSig !== lastSavedSig)
  const busyRef = useRef(false)
  /** If a save is in flight, queue another after it finishes (Docs-style). */
  const pendingSaveRef = useRef(false)
  const saveGenRef = useRef(0)
  const unsavedRef = useRef(unsaved)
  unsavedRef.current = unsaved
  const [tickMs, setTickMs] = useState(() => Date.now())
  const saveStatus = busy
    ? 'Saving…'
    : unsaved
      ? savedAgoLabel(savedAtMs, true, false)
      : savedAtMs != null || editingId
        ? savedAgoLabel(savedAtMs, false, false)
        : 'New note'
  // Refresh "Saved · Ns ago" while idle
  useEffect(() => {
    if (unsaved || busy || savedAtMs == null) return
    const id = window.setInterval(() => setTickMs(Date.now()), 15000)
    return () => window.clearInterval(id)
  }, [unsaved, busy, savedAtMs, tickMs])

  const flash = useCallback((msg: string, ms = 1600) => {
    setStatus(msg)
    window.setTimeout(() => setStatus(''), ms)
  }, [])

  const rememberContinue = useCallback(
    (note?: VideoNoteEntry | null) => {
      saveNotesContinue({
        videoId,
        section,
        folderTitle,
        noteId: note?.id ?? editingId ?? undefined,
        noteTitle: note ? noteTitle(note) : undefined,
        updatedAt: new Date().toISOString(),
      })
    },
    [videoId, section, folderTitle, editingId],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // ⌘. is global Quick Scratchpad — Focus uses ⌘⇧F
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setFocusMode((v) => {
          const next = !v
          saveFocusMode(next)
          return next
        })
      }
      // Ctrl/⌘S anywhere on the pad → save (also handled in editor keydown)
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void saveRef.current()
        return
      }
      if (e.key === 'Escape') {
        setSlashMenu(null)
        setSelBubble(null)
        setStyleOpen(false)
        if (!toolsCollapsed) {
          setToolsCollapsed(true)
          savePadToolsCollapsed(true)
        }
        setFindOpen((open) => {
          if (open) {
            setFindQuery('')
            setFindCount(0)
            setFindIndex(0)
            for (const handle of editorRefs.current.values()) {
              const el = handle.el()
              if (el) clearFindHighlights(el)
            }
          }
          return false
        })
        if (coverOpen) setCoverOpen(false)
        if (effectiveReader) {
          setReaderMode(false)
          saveReaderMode(false)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [coverOpen, effectiveReader])

  const resetDraft = useCallback(
    (opts?: { focus?: boolean }) => {
      const fresh = emptyDraftBlocks()
      const time =
        timestampSec != null ? formatNoteClock(timestampSec) : ''
      const topics = defaultTopicIds?.length
        ? [...defaultTopicIds]
        : standalone
          ? []
          : [defaultTopicIdForSection(section)].filter(Boolean)
      const margin = emptyMarginData()
      setBlocks(fresh)
      setEditingId(null)
      setTopicIds(topics)
      setMarginData(margin)
      setActiveTextId(fresh[0]?.id ?? null)
      if (opts?.focus !== false) setFocusTextId(fresh[0]?.id ?? null)
      setTimeDraft(time)
      setLastSavedSig(
        JSON.stringify({
          blocks: fresh,
          topicIds: topics,
          fontPreset,
          timeDraft: time,
          marginNotes: margin,
        }),
      )
      setPadDirty(false)
      clearPadDraft(videoId)
    },
    [timestampSec, videoId, defaultTopicIds, fontPreset, section, standalone],
  )

  const loadNote = useCallback(
    (note: VideoNoteEntry, opts?: { silent?: boolean }) => {
      const copy = cloneNoteBlocks(note)
      const topics = note.topicIds?.length
        ? [...note.topicIds]
        : defaultTopicIds?.length
          ? [...defaultTopicIds]
          : []
      const preset = note.fontPreset ?? fontPreset
      const time =
        note.timestampSec != null ? formatNoteClock(note.timestampSec) : ''
      const margin: NoteMarginData = {
        mnemonic: note.marginNotes?.mnemonic ?? '',
        meaning: note.marginNotes?.meaning ?? '',
        meaningLabel: note.marginNotes?.meaningLabel || 'Hindi Meaning',
      }
      setBlocks(copy)
      setEditingId(note.id)
      setTopicIds(topics)
      setMarginData(margin)
      if (note.fontPreset) setFontPreset(note.fontPreset)
      setTimeDraft(time)
      setLastSavedSig(
        JSON.stringify({
          blocks: copy,
          topicIds: topics,
          fontPreset: preset,
          timeDraft: time,
          marginNotes: margin,
        }),
      )
      setPadDirty(false)
      const first = copy.find((b) => b.type === 'text')
      setActiveTextId(first?.id ?? null)
      setFocusTextId(first?.id ?? null)
      setSavedAtMs(Date.now())
      rememberContinue(note)
      if (!opts?.silent) flash('Opened')

      // Screenshots stay lazy on Sync — hydrate only for the open note
      const needsHydrate =
        (note.images ?? []).some(
          (img) =>
            !img.dataUrl?.startsWith('data:') && Boolean(img.storagePath),
        ) ||
        noteBlocks(note).some(
          (b) =>
            (b.type === 'image' &&
              !b.image.dataUrl?.startsWith('data:') &&
              Boolean(b.image.storagePath)) ||
            (b.type === 'qa' &&
              ((b.qa.questionImage &&
                !b.qa.questionImage.dataUrl?.startsWith('data:') &&
                Boolean(b.qa.questionImage.storagePath)) ||
                (b.qa.answerImage &&
                  !b.qa.answerImage.dataUrl?.startsWith('data:') &&
                  Boolean(b.qa.answerImage.storagePath)))),
        )
      if (needsHydrate) {
        const openedId = note.id
        void (async () => {
          try {
            const readyNote = await ensureNoteImagesReady(note)
            if (editingIdRef.current !== openedId) return
            const nextBlocks = cloneNoteBlocks(readyNote)
            setBlocks(nextBlocks)
            setLastSavedSig(
              JSON.stringify({
                blocks: nextBlocks,
                topicIds: topics,
                fontPreset: preset,
                timeDraft: time,
                marginNotes: margin,
              }),
            )
          } catch (e) {
            console.warn('Note image hydrate failed', e)
          }
        })()
      }
    },
    [flash, defaultTopicIds, fontPreset, rememberContinue],
  )

  // Hydrate draft / continue last note once per video (wait for IDB so we
  // never let a stale session draft shadow the richer saved note).
  useEffect(() => {
    const key = `${videoId}::${initialNoteId ?? ''}`
    if (hydrateKeyRef.current !== key) {
      hydrateKeyRef.current = null
      setHydrated(false)
      setSheetOpen(false)
    }
    // Deep link from Notes dashboard — skip stale draft for that note
    if (initialNoteId) {
      hydrateKeyRef.current = key
      setHydrated(true)
      return
    }
    if (!ready) return
    if (hydrateKeyRef.current === key) return
    hydrateKeyRef.current = key

    const draft = loadPadDraft(videoId)
    const savedForDraft =
      draft?.editingId != null
        ? notes.find((n) => n.id === draft.editingId)
        : undefined

    if (draft && (blocksHaveContent(draft.blocks) || draft.editingId)) {
      const draftBlocks = draft.blocks?.length
        ? compactNoteBlocks(draft.blocks)
        : emptyDraftBlocks()

      // Prefer IDB only when draft was already aligned to that save.
      // Never let an older "richer" IDB wipe a newer draft with line breaks.
      if (savedForDraft) {
        const draftLooksSaved =
          draft.alignedSavedSig != null &&
          draft.alignedSavedSig ===
            JSON.stringify({
              blocks: draftBlocks,
              topicIds: savedForDraft.topicIds ?? [],
              fontPreset: savedForDraft.fontPreset ?? fontPreset,
              timeDraft:
                draft.timeDraft ||
                (savedForDraft.timestampSec != null
                  ? formatNoteClock(savedForDraft.timestampSec)
                  : ''),
            })
        const savedBlocks = cloneNoteBlocks(savedForDraft)
        const idbAhead =
          noteFormatScore(savedBlocks) > noteFormatScore(draftBlocks) + 2 &&
          (savedForDraft.updatedAt || '') >= (draft.updatedAt || '')
        if (draftLooksSaved || idbAhead) {
          loadNote(savedForDraft, { silent: true })
          clearPadDraft(videoId)
          setHydrated(true)
          return
        }
      }

      setBlocks(draftBlocks)
      setEditingId(draft.editingId)
      setTimeDraft(
        draft.timeDraft ||
          (timestampSec != null ? formatNoteClock(timestampSec) : ''),
      )
      if (savedForDraft?.topicIds?.length) {
        setTopicIds([...savedForDraft.topicIds])
      }
      if (savedForDraft?.fontPreset) setFontPreset(savedForDraft.fontPreset)
      const first = draftBlocks.find((b) => b.type === 'text')
      const caretBlock =
        draft.caretBlockId &&
        draftBlocks.some(
          (b) => b.id === draft.caretBlockId && b.type === 'text',
        )
          ? draft.caretBlockId
          : (first?.id ?? null)
      setActiveTextId(caretBlock)
      if (
        caretBlock &&
        typeof draft.caretOffset === 'number' &&
        draft.caretOffset >= 0
      ) {
        setRestoreCaret({ blockId: caretBlock, offset: draft.caretOffset })
        setFocusTextId(null)
      } else {
        setFocusTextId(caretBlock)
      }
      setHydrated(true)
      return
    }
    const fresh = emptyDraftBlocks()
    const topics = defaultTopicIds?.length
      ? [...defaultTopicIds]
      : standalone
        ? []
        : [defaultTopicIdForSection(section)].filter(Boolean)
    setBlocks(fresh)
    setEditingId(null)
    setTopicIds(topics)
    setActiveTextId(fresh[0]?.id ?? null)
    setFocusTextId(fresh[0]?.id ?? null)
    setTimeDraft(
      timestampSec != null ? formatNoteClock(timestampSec) : '',
    )
    setHydrated(true)
  }, [
    videoId,
    timestampSec,
    defaultTopicIds,
    initialNoteId,
    section,
    standalone,
    ready,
    notes,
    fontPreset,
    loadNote,
  ])

  // Deep-link: open the requested note once (do not re-load on every blocks change)
  useEffect(() => {
    if (!hydrated || !ready || !initialNoteId) return
    const hit = notes.find((n) => n.id === initialNoteId)
    if (!hit) return
    if (editingId === hit.id) return
    loadNote(hit, { silent: true })
  }, [hydrated, ready, initialNoteId, notes, editingId, loadNote])

  // No deep-link: open newest note when the pad is still empty
  useEffect(() => {
    if (!hydrated || !ready || initialNoteId) return
    if (preferFreshRef.current) return
    if (editingId || blocksHaveContent(blocks)) return
    if (videoNotes[0]) loadNote(videoNotes[0], { silent: true })
  }, [
    hydrated,
    ready,
    initialNoteId,
    videoNotes,
    editingId,
    blocks,
    loadNote,
  ])

  // Persist working draft from live DOM (not stale React markdown).
  useEffect(() => {
    if (!hydrated) return
    const t = window.setTimeout(() => {
      if (!unsaved && editingId) {
        clearPadDraft(videoId)
        return
      }
      const flushed = flushEditorBlocksRef.current()
      savePadDraft(videoId, {
        editingId,
        blocks: flushed,
        timeDraft,
        caretBlockId: caretRef.current.blockId,
        caretOffset: caretRef.current.offset,
        alignedSavedSig: unsaved ? null : lastSavedSig,
      })
    }, 280)
    return () => window.clearTimeout(t)
  }, [
    videoId,
    editingId,
    blocks,
    timeDraft,
    hydrated,
    unsaved,
    lastSavedSig,
  ])

  useEffect(() => {
    if (!focusTextId) return
    const id = focusTextId
    const t = window.requestAnimationFrame(() => {
      const handle = editorRefs.current.get(id)
      const el = handle?.el()
      if (el) placeCaretEnd(el)
    })
    setFocusTextId(null)
    return () => window.cancelAnimationFrame(t)
  }, [focusTextId, blocks])

  useEffect(() => {
    if (!restoreCaret || !hydrated) return
    const { blockId, offset } = restoreCaret
    const t = window.requestAnimationFrame(() => {
      const el = editorRefs.current.get(blockId)?.el()
      if (el) {
        el.focus()
        selectPlainRange(el, offset, offset)
      }
      setRestoreCaret(null)
    })
    return () => window.cancelAnimationFrame(t)
  }, [restoreCaret, hydrated, blocks])

  useEffect(() => {
    if (!sheetOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSheetOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sheetOpen])

  const setText = (id: string, text: string, html?: string) => {
    setPadDirty(true)
    setBlocks((prev) =>
      prev.map((b) =>
        b.id === id && b.type === 'text'
          ? {
              ...b,
              text,
              html: html !== undefined ? html : b.html,
            }
          : b,
      ),
    )
  }

  const removeBlock = (id: string) => {
    setBlocks((prev) => compactNoteBlocks(prev.filter((b) => b.id !== id)))
  }

  const setQa = (blockId: string, qa: NoteQaPayload) => {
    setBlocks((prev) =>
      prev.map((b) => (b.id === blockId && b.type === 'qa' ? { ...b, qa } : b)),
    )
    setPadDirty(true)
  }

  const insertQaCard = (qa: NoteQaPayload) => {
    const where = resolvePasteTarget()
    const split = where.split
      ? {
          before: where.split.before.replace(/\s+$/, ''),
          after: where.split.after.replace(/^\s+/, ''),
        }
      : null
    if (split && where.textBlockId && split.before.trim()) {
      editorRefs.current.get(where.textBlockId)?.setMarkdown(split.before)
    }
    let scrollId: string | null = null
    setBlocks((prev) => {
      const result = insertQaAfterText(
        prev,
        where.textBlockId,
        qa,
        where.caret,
        split,
      )
      scrollId = result.qaBlockId
      setFocusTextId(result.focusTextId)
      setActiveTextId(result.focusTextId)
      return result.blocks
    })
    setPadDirty(true)
    setDismissCoach(true)
    flash('Q&A card added')
    window.setTimeout(() => {
      if (!scrollId || !paperRef.current) return
      paperRef.current
        .querySelector(`[data-block-id="${scrollId}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 80)
  }

  /** Pause the player and open the Q&A form (no chrome over the still). */
  const openQaForm = () => {
    try {
      getYouTubePlayerBridge()?.pause()
    } catch {
      /* ignore */
    }
    const video = findCaptureVideo()
    if (video && !video.paused) {
      try {
        video.pause()
      } catch {
        /* ignore */
      }
    }
    setQaFormOpen(true)
  }

  useEffect(() => {
    const on = qaFormOpen && !effectiveReader
    document.documentElement.classList.toggle('yt-qa-open', on)
    return () => document.documentElement.classList.remove('yt-qa-open')
  }, [qaFormOpen, effectiveReader])

  /** Header pills — persist immediately when the note already exists. */
  const handleTopicChange = useCallback(
    (ids: string[]) => {
      const next = ids.slice(0, 4)
      setTopicIds(next)
      if (!editingId) return
      void onUpdate(editingId, { topicIds: next.length ? next : [] })
        .then((saved) => {
          const savedTopics = saved.topicIds ?? next
          setTopicIds(savedTopics)
          setLastSavedSig((prev) => {
            try {
              const parsed = JSON.parse(prev) as {
                blocks: VideoNoteBlock[]
                topicIds: string[]
                fontPreset: string
                timeDraft: string
              }
              return JSON.stringify({ ...parsed, topicIds: savedTopics })
            } catch {
              return prev
            }
          })
          flash('Topics linked')
        })
        .catch(() => flash('Could not link topics', 2000))
    },
    [editingId, flash, onUpdate],
  )

  const resolvePasteTarget = (): {
    textBlockId: string | null
    caret: number | null
    /** Live DOM markdown split at caret — preferred over plain caret index. */
    split: { before: string; after: string } | null
  } => {
    const active = document.activeElement
    if (active instanceof HTMLElement && active.isContentEditable) {
      for (const [id, handle] of editorRefs.current) {
        if (handle.el() === active) {
          const info = editablePlainCaret(active)
          return {
            textBlockId: id,
            caret: info?.caret ?? null,
            split: splitMarkdownAtPlainCaret(active),
          }
        }
      }
    }
    if (activeTextId) {
      const handle = editorRefs.current.get(activeTextId)
      const el = handle?.el()
      const info = el ? editablePlainCaret(el) : null
      return {
        textBlockId: activeTextId,
        caret: info?.caret ?? null,
        split: el ? splitMarkdownAtPlainCaret(el) : null,
      }
    }
    return {
      textBlockId: firstTextId ?? null,
      caret: null,
      split: null,
    }
  }

  const addFiles = async (
    files: FileList | File[] | null,
    target?: {
      textBlockId: string | null
      caret: number | null
      split: { before: string; after: string } | null
    },
  ) => {
    if (!files) return
    // Capture caret split BEFORE await — selection dies during compress.
    const where = target ?? resolvePasteTarget()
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
      const split = where.split
        ? {
            before: where.split.before.replace(/\s+$/, ''),
            after: where.split.after.replace(/^\s+/, ''),
          }
        : null
      // Truncate the live editor to `before` first. Otherwise focus moving to
      // the new "under" block blurs the head editor and onBlur re-emits the
      // full pre-split markdown, pushing the image below all the text.
      // Skip when before is blank — that editor is removed (no empty gap above).
      if (split && where.textBlockId && split.before.trim()) {
        editorRefs.current.get(where.textBlockId)?.setMarkdown(split.before)
      }
      let scrollImageId: string | null = null
      setBlocks((prev) => {
        const result = insertImageAfterText(
          prev,
          where.textBlockId,
          next,
          where.caret,
          split,
        )
        scrollImageId = result.imageBlockId
        setFocusTextId(result.focusTextId)
        setActiveTextId(result.focusTextId)
        return result.blocks
      })
      window.setTimeout(() => {
        if (!scrollImageId || !paperRef.current) return
        const shots = paperRef.current.querySelectorAll('.an-pad-shot')
        // Match by data-block-id
        const el = paperRef.current.querySelector(
          `[data-block-id="${scrollImageId}"]`,
        )
        ;(el || shots[shots.length - 1])?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        })
      }, 80)
    } catch {
      flash('Could not read that image')
    }
  }

  const insertMarkdownAtCaret = (markdown: string) => {
    const where = resolvePasteTarget()
    const id =
      where.textBlockId ||
      firstTextId ||
      blocks.find((b) => b.type === 'text')?.id
    if (!id) {
      setBlocks([emptyTextBlock(markdown)])
      return
    }
    const handle = editorRefs.current.get(id)
    if (handle) {
      // Insert at the live caret — not appended to the end of the note
      handle.insertMarkdownAtCaret(markdown)
      setActiveTextId(id)
      flash('Formatted paste')
      return
    }
    // Editor not mounted yet — fall back to markdown string splice
    const textBlock = blocks.find((b) => b.id === id && b.type === 'text')
    const value = textBlock?.type === 'text' ? textBlock.text : ''
    const caret =
      where.caret != null ? where.caret : value.length
    const before = value.slice(0, caret).replace(/\s+$/, '')
    const after = value.slice(caret).replace(/^\s+/, '')
    const joined = [before, markdown, after].filter(Boolean).join('\n\n')
    setText(id, joined)
    setActiveTextId(id)
    setFocusTextId(id)
    flash('Formatted paste')
  }

  const runAutoFormat = () => {
    const id =
      activeTextId ||
      firstTextId ||
      blocks.find((b) => b.type === 'text')?.id
    if (!id) return
    const handle = editorRefs.current.get(id)
    const block = blocks.find((b) => b.id === id && b.type === 'text')
    const current =
      handle?.getMarkdown() ??
      (block?.type === 'text' ? block.text : '')
    if (!current) return
    const next = autoFormatMarkdown(current)
    if (next === current) {
      flash('Nothing to format')
      return
    }
    if (handle) handle.setMarkdown(next, { caretEnd: true })
    else setText(id, next)
    flash('Auto-formatted')
  }

  /** Put the caret under the pointer so drop/paste lands at the pointed cursor. */
  const placeCaretAtPoint = (clientX: number, clientY: number) => {
    const doc = document as Document & {
      caretRangeFromPoint?: (x: number, y: number) => Range | null
      caretPositionFromPoint?: (
        x: number,
        y: number,
      ) => { offsetNode: Node; offset: number } | null
    }
    let range: Range | null = null
    if (typeof doc.caretRangeFromPoint === 'function') {
      range = doc.caretRangeFromPoint(clientX, clientY)
    } else if (typeof doc.caretPositionFromPoint === 'function') {
      const pos = doc.caretPositionFromPoint(clientX, clientY)
      if (pos) {
        range = document.createRange()
        try {
          range.setStart(pos.offsetNode, pos.offset)
          range.collapse(true)
        } catch {
          range = null
        }
      }
    }
    if (!range) return
    const node = range.startContainer
    const el = (
      node.nodeType === Node.ELEMENT_NODE
        ? (node as Element)
        : node.parentElement
    ) as HTMLElement | null
    const editable = el?.closest(
      '[contenteditable="true"]',
    ) as HTMLElement | null
    if (!editable) return
    for (const [id, handle] of editorRefs.current) {
      if (handle.el() !== editable) continue
      editable.focus()
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
      setActiveTextId(id)
      return
    }
  }

  const clearBlockDrag = () => {
    dragDepth.current = 0
    dragBlockIdRef.current = null
    dropIndexRef.current = null
    setDropActive(false)
    setDragBlockId(null)
    setDropIndex(null)
  }

  /** Move image / Q&A to a slot index; order persists with the note. */
  const relocateMediaBlock = (blockId: string, insertIndex: number) => {
    setBlocks((prev) => {
      const next = moveMediaBlockToIndex(prev, blockId, insertIndex)
      if (next === prev) return prev
      return next
    })
    setPadDirty(true)
    flash('Moved')
  }

  const getPadScroller = () =>
    (canvasRef.current?.querySelector('.an-pad-canvas') as HTMLElement | null) ||
    null

  /** Keep long notes reachable while dragging a card/shot. */
  const autoScrollPadWhileDragging = (clientY: number) => {
    const scroller = getPadScroller()
    if (!scroller) return
    const r = scroller.getBoundingClientRect()
    const edge = 56
    const step = 28
    if (clientY < r.top + edge) scroller.scrollTop -= step
    else if (clientY > r.bottom - edge) scroller.scrollTop += step
  }

  const setDropIndexBoth = (idx: number | null) => {
    dropIndexRef.current = idx
    setDropIndex(idx)
  }

  const updateDropIndexFromPoint = (clientY: number) => {
    const paper = paperRef.current
    if (!paper) return
    // Prefer visible slots (skip collapsed gapless placeholders)
    const slots = Array.from(
      paper.querySelectorAll<HTMLElement>('.an-pad-block-slot'),
    )
    const list = blocksRef.current
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i]!
      const r = slot.getBoundingClientRect()
      if (r.height < 2) continue
      if (clientY < r.top + r.height / 2) {
        setDropIndexBoth(i)
        return
      }
    }
    // Fallback: visible data-block nodes (text / media)
    const nodes = Array.from(
      paper.querySelectorAll<HTMLElement>('[data-block-id]:not([hidden])'),
    )
    for (let i = 0; i < nodes.length; i++) {
      const id = nodes[i]!.getAttribute('data-block-id')
      const r = nodes[i]!.getBoundingClientRect()
      if (r.height < 2) continue
      if (clientY < r.top + r.height / 2) {
        const bi = list.findIndex((b) => b.id === id)
        setDropIndexBoth(bi >= 0 ? bi : i)
        return
      }
    }
    setDropIndexBoth(list.length)
  }

  const beginBlockDrag = (
    e: ReactDragEvent,
    blockId: string,
    opts?: { skipClosest?: string; force?: boolean },
  ) => {
    if (effectiveReader) {
      e.preventDefault()
      return
    }
    const t = e.target as HTMLElement
    const fromHandle = Boolean(t.closest('.an-pad-drag-handle'))
    if (
      !opts?.force &&
      !fromHandle &&
      t.closest(
        opts?.skipClosest ||
          '.an-shot-ink-tools, .an-pad-shot-x, .an-pad-shot-collapse, .an-qa-tools, .an-qa-reveal, .an-qa-img-btn, .an-qa-save, .an-qa-cancel, button, a, textarea, input, [contenteditable="true"]',
      )
    ) {
      e.preventDefault()
      return
    }
    // text/plain first — Safari/WebKit often ignore custom MIME-only drags
    try {
      e.dataTransfer.setData('text/plain', `exampulse-block:${blockId}`)
    } catch {
      /* ignore */
    }
    try {
      e.dataTransfer.setData(NOTE_BLOCK_DRAG_MIME, blockId)
    } catch {
      /* ignore */
    }
    e.dataTransfer.effectAllowed = 'move'
    dragBlockIdRef.current = blockId
    dropIndexRef.current = null
    setDragBlockId(blockId)
    setDropActive(true)
  }

  const isBlockReorderDrag = (dt: DataTransfer | null) => {
    // Prefer the sync ref — custom MIME is often missing from dragover.types
    // on WebKit until drop, and React state lags the first dragover frames.
    if (dragBlockIdRef.current) return true
    if (!dt) return false
    const types = Array.from(dt.types || [])
    return (
      types.includes(NOTE_BLOCK_DRAG_MIME) ||
      types.includes(NOTE_IMAGE_DRAG_MIME)
    )
  }

  const dragHasImages = (dt: DataTransfer | null) => {
    if (!dt) return false
    if (isBlockReorderDrag(dt)) return true
    const types = Array.from(dt.types || [])
    if (types.includes('Files')) {
      // During dragover, files list may be empty — still allow
      return true
    }
    return false
  }

  const onDragEnter = (e: ReactDragEvent) => {
    if (effectiveReader) return
    if (!dragHasImages(e.dataTransfer)) return
    e.preventDefault()
    const related = e.relatedTarget as Node | null
    // Only bump depth when entering the pad from outside (ignore child↔child)
    if (!related || !(e.currentTarget as Node).contains(related)) {
      dragDepth.current += 1
    }
    setDropActive(true)
  }

  const onDragOver = (e: ReactDragEvent) => {
    if (effectiveReader) return
    if (!dragHasImages(e.dataTransfer)) return
    // Required for drop to fire — must run even before React state catches up
    e.preventDefault()
    e.stopPropagation()
    const moving = isBlockReorderDrag(e.dataTransfer)
    e.dataTransfer.dropEffect = moving ? 'move' : 'copy'
    if (moving) {
      autoScrollPadWhileDragging(e.clientY)
      updateDropIndexFromPoint(e.clientY)
    }
  }

  const onDragLeave = (e: ReactDragEvent) => {
    if (effectiveReader) return
    // Ignore leave events that stay inside the pad (child ↔ child)
    const related = e.relatedTarget as Node | null
    if (related && (e.currentTarget as Node).contains(related)) return
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) {
      setDropActive(false)
      if (!dragBlockIdRef.current) setDropIndexBoth(null)
    }
  }

  const onDrop = (e: ReactDragEvent) => {
    if (effectiveReader) return
    const rawPlain = e.dataTransfer.getData('text/plain') || ''
    const fromPlain = rawPlain.startsWith('exampulse-block:')
      ? rawPlain.slice('exampulse-block:'.length)
      : ''
    const moveId =
      e.dataTransfer.getData(NOTE_BLOCK_DRAG_MIME) ||
      e.dataTransfer.getData(NOTE_IMAGE_DRAG_MIME) ||
      fromPlain ||
      dragBlockIdRef.current ||
      ''
    const knownBlock =
      Boolean(moveId) &&
      blocksRef.current.some((b) => b.id === moveId && b.type !== 'text')
    if (!knownBlock && !dragHasImages(e.dataTransfer)) return
    e.preventDefault()
    e.stopPropagation()
    const insertAt = dropIndexRef.current ?? dropIndex
    clearBlockDrag()
    if (knownBlock) {
      if (insertAt == null) return
      relocateMediaBlock(moveId, insertAt)
      return
    }
    placeCaretAtPoint(e.clientX, e.clientY)
    const where = resolvePasteTarget()
    const files = e.dataTransfer.files
    if (files?.length) {
      void addFiles(files, where)
    }
  }

  const onPaste = (e: ClipboardEvent) => {
    const data = e.clipboardData
    if (!data) return

    // Ctrl+Shift+V — paste as plain text at caret (flag set in keydown)
    if (plainPasteRef.current) {
      plainPasteRef.current = false
      const plain = data.getData('text/plain') ?? ''
      if (!plain) return
      e.preventDefault()
      withActiveEditor((h) => h.insertPlainTextAtCaret(plain))
      return
    }

    // Screenshots still go to image blocks
    if (clipboardHasImages(data)) {
      const files: File[] = []
      for (const item of Array.from(data.items || [])) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile()
          if (f) files.push(f)
        }
      }
      if (files.length) {
        e.preventDefault()
        void addFiles(files, resolvePasteTarget())
      }
      return
    }

    const plain = data.getData('text/plain') ?? ''
    // Bare URL → clickable markdown link at caret
    const asLink = bareUrlToMarkdownLink(plain)
    if (asLink && !data.getData('text/html')) {
      e.preventDefault()
      insertMarkdownAtCaret(asLink)
      return
    }

    const { markdown, source } = normalizeClipboard(data)
    if (!markdown) return

    if (source === 'html' || source === 'rtf') {
      e.preventDefault()
      insertMarkdownAtCaret(markdown)
      return
    }

    // Plain: only intercept when structure was detected/improved
    if (source === 'plain') {
      const trimmed = plain.replace(/\r\n/g, '\n').trim()
      if (markdown !== trimmed) {
        e.preventDefault()
        insertMarkdownAtCaret(markdown)
      }
    }
  }

  const runFind = (q: string) => {
    setFindQuery(q)
    const id = activeTextId || firstTextId
    if (!id) {
      setFindCount(0)
      return
    }
    const el = editorRefs.current.get(id)?.el()
    if (!el) {
      setFindCount(0)
      return
    }
    const n = highlightFindMatches(el, q)
    setFindCount(n)
    const idx = n ? focusFindHit(el, 0) : 0
    setFindIndex(idx)
  }

  const closeFind = () => {
    setFindOpen(false)
    setFindQuery('')
    setFindCount(0)
    setFindIndex(0)
    for (const handle of editorRefs.current.values()) {
      const el = handle.el()
      if (el) clearFindHighlights(el)
    }
  }

  const splitBlockAtCaret = () => {
    const id = activeTextId || firstTextId
    if (!id) return
    const handle = editorRefs.current.get(id)
    const el = handle?.el()
    if (!handle || !el) return
    const split = splitMarkdownAtPlainCaret(el)
    if (!split) return
    const newId = newNoteId('blk')
    setBlocks((prev) => {
      const i = prev.findIndex((b) => b.id === id)
      if (i < 0) return prev
      const next = [...prev]
      next[i] = { id, type: 'text', text: split.before }
      next.splice(i + 1, 0, { id: newId, type: 'text', text: split.after })
      return next
    })
    setActiveTextId(newId)
    setFocusTextId(newId)
    flash('Split block')
  }

  const duplicateActiveBlock = () => {
    const id = activeTextId || firstTextId
    if (!id) return
    const handle = editorRefs.current.get(id)
    const text =
      handle?.getMarkdown() ??
      (blocks.find((b) => b.id === id && b.type === 'text') as
        | { text: string }
        | undefined)?.text
    if (text == null) return
    const newId = newNoteId('blk')
    setBlocks((prev) => {
      const i = prev.findIndex((b) => b.id === id)
      if (i < 0) return prev
      const next = [...prev]
      next.splice(i + 1, 0, { id: newId, type: 'text', text })
      return next
    })
    setActiveTextId(newId)
    setFocusTextId(newId)
    flash('Duplicated')
  }

  const withActiveEditor = (
    run: (handle: NoteRichEditorHandle) => void,
  ) => {
    const id =
      activeTextId ||
      firstTextId ||
      blocks.find((b) => b.type === 'text')?.id
    if (!id) return
    const handle = editorRefs.current.get(id)
    if (!handle) {
      setActiveTextId(id)
      setFocusTextId(id)
      return
    }
    setActiveTextId(id)
    run(handle)
  }

  const setImage = (blockId: string, image: VideoNoteImage) => {
    setBlocks((prev) =>
      prev.map((b) =>
        b.id === blockId && b.type === 'image' ? { ...b, image } : b,
      ),
    )
  }

  const setImageCollapsed = (blockId: string, collapsed: boolean) => {
    setBlocks((prev) =>
      prev.map((b) =>
        b.id === blockId && b.type === 'image' ? { ...b, collapsed } : b,
      ),
    )
  }

  const outline = useMemo(() => extractNoteOutline(blocks), [blocks])

  const searchLower = searchQuery.trim().toLowerCase()
  const noteMatchesSearch = useCallback(
    (n: VideoNoteEntry) => {
      if (!searchLower) return true
      const title = noteTitle(n).toLowerCase()
      if (title.includes(searchLower)) return true
      return noteBlocks(n).some((b) => {
        if (b.type === 'text') return b.text.toLowerCase().includes(searchLower)
        if (b.type === 'qa') {
          const hay = `${b.qa.question} ${b.qa.answer} ${b.qa.description ?? ''}`
          return hay.toLowerCase().includes(searchLower)
        }
        return false
      })
    },
    [searchLower],
  )

  const jumpToOutline = (blockId: string, _offset: number) => {
    setReaderMode(false)
    saveReaderMode(false)
    setActiveTextId(blockId)
    setFocusTextId(blockId)
    requestAnimationFrame(() => {
      const el = editorRefs.current.get(blockId)?.el()
      if (!el) return
      placeCaretEnd(el)
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }

  const studyTerms = useMemo(
    () => extractKeyTermsFromNotes(videoNotes).slice(0, 24),
    [videoNotes],
  )

  const studyStamps = useMemo(
    () => extractNoteStamps(videoNotes, noteTitle).slice(0, 16),
    [videoNotes],
  )

  const openStudy = (
    mode:
      | 'tape'
      | 'type'
      | 'match'
      | 'blurt'
      | 'quick'
      | 'formula'
      | 'explain'
      | 'progressive',
  ) => {
    setCoverMode(mode)
    setSheetOpen(false)
    setCoverOpen(true)
  }

  /** Pull latest WYSIWYG DOM → markdown + HTML so Done never saves a stale copy. */
  const flushEditorBlocks = useCallback((): VideoNoteBlock[] => {
    const flushed = blocks.map((b) => {
      if (b.type !== 'text') return b
      const handle = editorRefs.current.get(b.id)
      if (!handle) return b
      const text = handle.getMarkdown()
      const html = handle.getHtml()
      if (text === b.text && html === (b.html || '')) return b
      return { ...b, text, html }
    })
    // Strip blank editors that piled up above screenshots after paste/save
    return compactNoteBlocks(flushed)
  }, [blocks])
  flushEditorBlocksRef.current = flushEditorBlocks

  const save = useCallback(
    async (opts?: { silent?: boolean }) => {
      const flushed = flushEditorBlocks()
      if (!blocksHaveContent(flushed)) return
      if (busyRef.current) {
        // Don't drop keystrokes that arrive mid-save — queue a follow-up.
        pendingSaveRef.current = true
        return
      }
      const gen = ++saveGenRef.current
      const snapTopics = topicIds
      const snapFont = fontPreset
      const snapTime = timeDraft
      const snapMargin = marginData
      const snapSig = JSON.stringify({
        blocks: flushed,
        topicIds: snapTopics,
        fontPreset: snapFont,
        timeDraft: snapTime,
        marginNotes: snapMargin,
      })
      busyRef.current = true
      // Silent/close saves must not flip the UI into busy "…" mode
      if (!opts?.silent) setBusy(true)
      try {
        const row = libraryVideoId
          ? { id: libraryVideoId }
          : await onEnsureLibrary()
        const ts = parseNoteTime(snapTime) ?? timestampSec
        const tags = snapTopics.length ? snapTopics : undefined
        const marginPayload = {
          mnemonic: snapMargin.mnemonic.trim() || undefined,
          meaning: snapMargin.meaning.trim() || undefined,
          meaningLabel:
            snapMargin.meaning.trim() || snapMargin.mnemonic.trim()
              ? snapMargin.meaningLabel || 'Hindi Meaning'
              : undefined,
        }
        const hasMargin = Boolean(
          marginPayload.mnemonic || marginPayload.meaning,
        )
        let saved: VideoNoteEntry
        if (editingId) {
          saved = await onUpdate(editingId, {
            blocks: flushed,
            timestampSec: ts,
            section,
            topicIds: tags,
            fontPreset: snapFont,
            marginNotes: hasMargin ? marginPayload : undefined,
          })
        } else {
          saved = await onAdd({
            videoId,
            section,
            libraryVideoId: row.id,
            timestampSec: ts,
            blocks: flushed,
            topicIds: tags,
            fontPreset: snapFont,
            marginNotes: hasMargin ? marginPayload : undefined,
          })
        }
        // A newer save started — leave UI to that generation
        if (gen !== saveGenRef.current) return

        setEditingId(saved.id)
        // Mark the snapshot we wrote as saved; if DOM moved on, stay dirty.
        setLastSavedSig(snapSig)
        const latest = flushEditorBlocksRef.current()
        const latestSame =
          JSON.stringify(latest) === JSON.stringify(flushed)
        if (latestSame) {
          setPadDirty(false)
          clearPadDraft(videoId)
          if (!opts?.silent) {
            const nextTopics = saved.topicIds ?? snapTopics
            const nextFont = saved.fontPreset ?? snapFont
            const nextTime =
              saved.timestampSec != null
                ? formatNoteClock(saved.timestampSec)
                : snapTime
            setBlocks(flushed)
            setTopicIds(nextTopics)
            if (saved.fontPreset) setFontPreset(saved.fontPreset)
            setLastSavedSig(
              JSON.stringify({
                blocks: flushed,
                topicIds: nextTopics,
                fontPreset: nextFont,
                timeDraft: nextTime,
                marginNotes: snapMargin,
              }),
            )
          }
        } else {
          setPadDirty(true)
          pendingSaveRef.current = true
        }
        setSavedAtMs(Date.now())
        rememberContinue(saved)
        // Version on explicit Done only — avoid bloating IDB every keystroke pause
        if (!opts?.silent) {
          void pushNoteVersion({
            noteId: saved.id,
            body: saved.body,
            blocks: flushed,
            label: 'save',
          }).catch(() => {
            /* versions are best-effort */
          })
          flash('Saved')
        }
      } catch (e) {
        if (!opts?.silent) {
          flash(e instanceof Error ? e.message : 'Save failed', 2400)
        }
      } finally {
        if (gen === saveGenRef.current) {
          busyRef.current = false
          if (!opts?.silent) setBusy(false)
        }
        if (pendingSaveRef.current) {
          pendingSaveRef.current = false
          window.setTimeout(() => {
            void saveRef.current({ silent: true })
          }, 0)
        }
      }
    },
    [
      flushEditorBlocks,
      editingId,
      fontPreset,
      libraryVideoId,
      marginData,
      onAdd,
      onEnsureLibrary,
      onUpdate,
      section,
      timeDraft,
      timestampSec,
      topicIds,
      videoId,
      flash,
      rememberContinue,
    ],
  )

  const saveRef = useRef(save)
  saveRef.current = save

  // Sync draft from live DOM; always queue IDB save (even if one is in flight)
  useEffect(() => {
    if (!hydrated) return
    const persist = () => {
      try {
        const flushed = flushEditorBlocksRef.current()
        if (blocksHaveContent(flushed) || editingId) {
          savePadDraft(videoId, {
            editingId,
            blocks: flushed,
            timeDraft,
            caretBlockId: caretRef.current.blockId,
            caretOffset: caretRef.current.offset,
            alignedSavedSig: unsavedRef.current ? null : lastSavedSig,
          })
        } else {
          clearPadDraft(videoId)
        }
      } catch {
        /* ignore */
      }
      if (!unsavedRef.current) return
      void saveRef.current({ silent: true })
    }
    const onVis = () => {
      if (document.visibilityState === 'hidden') persist()
    }
    window.addEventListener('pagehide', persist)
    window.addEventListener('beforeunload', persist)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener('pagehide', persist)
      window.removeEventListener('beforeunload', persist)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [hydrated, videoId, editingId, timeDraft, lastSavedSig])

  // Docs-style: debounce IDB save ~1.2s after edits pause
  useEffect(() => {
    if (!hydrated || !unsaved) return
    const id = window.setTimeout(() => {
      void saveRef.current({ silent: true })
    }, 1200)
    return () => window.clearTimeout(id)
  }, [hydrated, unsaved, contentSig])

  // Backstop autosave if the tab stays open mid-edit
  useEffect(() => {
    if (!hydrated) return
    const id = window.setInterval(() => {
      if (!unsavedRef.current) return
      void saveRef.current({ silent: true })
    }, 20000)
    return () => window.clearInterval(id)
  }, [hydrated])

  const bumpType = (delta: number) => {
    setTypeScale((s) => {
      const next = Math.min(
        1.6,
        Math.max(0.8, Math.round((s + delta) * 20) / 20),
      )
      saveTypeScale(next)
      return next
    })
  }

  const toggleFocus = () => {
    setFocusMode((v) => {
      const next = !v
      saveFocusMode(next)
      return next
    })
  }

  const menuAnchor = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect()
    const canvas = canvasRef.current?.getBoundingClientRect()
    const topBase = canvas ? rect.top - canvas.top : rect.top
    const leftBase = canvas ? rect.left - canvas.left : rect.left
    return {
      top: Math.max(8, topBase + 28),
      left: Math.max(8, leftBase + 12),
    }
  }

  const refreshSlash = (blockId: string, el: HTMLElement) => {
    const info = editablePlainCaret(el)
    if (!info) {
      setSlashMenu(null)
      return
    }
    const hit = detectSlashQuery(info.text, info.caret)
    if (!hit) {
      setSlashMenu(null)
      return
    }
    const items = filterSlashCommands(hit.query)
    if (!items.length) {
      setSlashMenu(null)
      return
    }
    const pos = menuAnchor(el)
    setSlashMenu({
      top: pos.top,
      left: pos.left,
      blockId,
      from: hit.from,
      to: hit.to,
      query: hit.query,
      items,
      active: 0,
    })
  }

  const rememberCaret = (blockId: string, el: HTMLElement) => {
    const info = editablePlainCaret(el)
    caretRef.current = {
      blockId,
      offset: info?.caret ?? null,
    }
  }

  const refreshSelBubble = (blockId: string, el: HTMLElement) => {
    rememberCaret(blockId, el)
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || !selectedPlainIn(el)) {
      setSelBubble(null)
      return
    }
    const range = sel.getRangeAt(0)
    const rect = range.getBoundingClientRect()
    const canvas = canvasRef.current?.getBoundingClientRect()
    const top = (canvas ? rect.top - canvas.top : rect.top) - 36
    const left =
      (canvas ? rect.left - canvas.left : rect.left) +
      Math.min(rect.width * 0.2, 80)
    setSelBubble({
      top: Math.max(4, top),
      left: Math.max(8, left),
      blockId,
    })
    setSlashMenu(null)
  }

  const applySlash = (cmd: SlashCommand) => {
    if (!slashMenu) return
    const menu = slashMenu
    const handle = editorRefs.current.get(menu.blockId)
    const el = handle?.el()
    if (!handle || !el) return
    setSlashMenu(null)
    setActiveTextId(menu.blockId)

    // Remove `/query` then apply visual format
    if (selectPlainRange(el, menu.from, menu.to)) {
      document.execCommand('delete')
    }

    if (cmd.id === 'h') {
      handle.apply('heading')
      return
    }
    if (cmd.id === 'b') {
      handle.apply('bullet')
      return
    }
    if (cmd.id === 'bold') {
      handle.apply('bold')
      return
    }
    if (cmd.id === 'c') {
      handle.apply('cloze')
      return
    }
    if (cmd.id === 't') {
      const table = '\n| Term | Meaning |\n| --- | --- |\n|  |  |\n'
      document.execCommand('insertText', false, table)
      // Re-render as HTML table via markdown round-trip
      handle.setMarkdown(handle.getMarkdown(), { caretEnd: true })
      return
    }
    if (cmd.id === 'time') {
      const stamp = formatNoteClock(
        parseNoteTime(timeDraft) ?? timestampSec ?? 0,
      )
      handle.apply('timestamp', stamp)
      setTimeDraft(stamp)
      return
    }
    if (cmd.id === 'comparison') {
      const table =
        '\n| Point | A | B |\n| --- | --- | --- |\n|  |  |  |\n'
      document.execCommand('insertText', false, table)
      handle.setMarkdown(handle.getMarkdown(), { caretEnd: true })
      return
    }
    if (cmd.id === 'image') {
      fileRef.current?.click()
      return
    }
    if (cmd.id === 'code') {
      handle.insertMarkdownAtCaret('\n```\n\n```\n')
      return
    }
    if (cmd.id === 'math') {
      document.execCommand('insertText', false, '$formula$')
      handle.syncFromDom()
      return
    }
    if (cmd.id === 'shorthand') {
      setShorthandOpen(true)
      return
    }
    if (cmd.id === 'margin') {
      setMarginOpen(true)
      return
    }
    if (cmd.id === 'qa') {
      openQaForm()
      return
    }
    if (CALLOUT_SLASH_IDS.has(cmd.id)) {
      const md = calloutMarkdown(cmd.id, '')
      handle.insertMarkdownAtCaret(md)
    }
  }

  const applyTidyShorthand = (
    markdown: string,
    meta: { primaryTerm?: string; mnemonicHint?: string },
  ) => {
    const targetId =
      activeTextId ||
      focusTextId ||
      blocks.find((b) => b.type === 'text')?.id ||
      null
    if (!targetId) return
    const handle = editorRefs.current.get(targetId)
    const chunk = markdown.trim()
    if (handle) {
      const existing = handle.getMarkdown().trim()
      handle.insertMarkdownAtCaret((existing ? '\n\n' : '') + chunk + '\n')
      setActiveTextId(targetId)
    } else {
      const block = blocks.find((b) => b.id === targetId)
      const existing =
        block && block.type === 'text' ? block.text.trim() : ''
      setText(targetId, existing ? `${existing}\n\n${chunk}\n` : `${chunk}\n`)
    }
    if (meta.mnemonicHint) {
      setMarginData((m) => ({
        ...m,
        mnemonic: m.mnemonic.trim() ? m.mnemonic : meta.mnemonicHint!,
      }))
      setMarginOpen(true)
    }
    setPadDirty(true)
    setDismissCoach(true)
    flash('Shorthand tidied')
  }

  const sendToPracticeDrill = async () => {
    const excerpt =
      openNoteLabel !== 'Fresh note'
        ? openNoteLabel
        : blocks
            .filter((b) => b.type === 'text')
            .map((b) => (b.type === 'text' ? b.text : ''))
            .join('\n')
            .trim()
            .slice(0, 180) || 'Vocab drill'
    try {
      const n = await onAdd({
        videoId,
        section: section || 'Notes',
        libraryVideoId,
        blocks: [emptyTextBlock(buildRevisionSheet(excerpt))],
        topicIds: topicIds.length ? topicIds : undefined,
        kind: 'revision',
      })
      preferFreshRef.current = false
      loadNote(n)
      flash('Sent to Practice Drill')
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not create drill')
    }
  }

  const insertTimestampAtSelection = () => {
    const stamp = formatNoteClock(
      parseNoteTime(timeDraft) ?? timestampSec ?? 0,
    )
    withActiveEditor((handle) => {
      handle.apply('timestamp', stamp)
      setTimeDraft(stamp)
    })
    setSelBubble(null)
  }

  const onEditorKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const meta = e.metaKey || e.ctrlKey
    if (slashMenu) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSlashMenu((m) =>
          m
            ? { ...m, active: (m.active + 1) % m.items.length }
            : m,
        )
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSlashMenu((m) =>
          m
            ? {
                ...m,
                active: (m.active - 1 + m.items.length) % m.items.length,
              }
            : m,
        )
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        const cmd = slashMenu.items[slashMenu.active]
        if (cmd) applySlash(cmd)
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setSlashMenu(null)
        return
      }
    }
    if (meta && e.key.toLowerCase() === 'b') {
      e.preventDefault()
      withActiveEditor((h) => h.apply('bold'))
      return
    }
    if (meta && e.key.toLowerCase() === 'i') {
      e.preventDefault()
      withActiveEditor((h) => h.apply('italic'))
      return
    }
    if (meta && e.key.toLowerCase() === 'u') {
      e.preventDefault()
      withActiveEditor((h) => h.apply('underline'))
      return
    }
    if (meta && e.key.toLowerCase() === 'h') {
      e.preventDefault()
      withActiveEditor((h) => h.apply('cloze'))
      return
    }
    if (meta && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      withActiveEditor((h) => h.apply('link'))
      return
    }
    if (meta && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      setFindOpen(true)
      requestAnimationFrame(() => findInputRef.current?.focus())
      return
    }
    if (meta && e.shiftKey && e.key.toLowerCase() === 'v') {
      // Flag next paste event as plain-text paste
      plainPasteRef.current = true
      return
    }
    if (meta && e.shiftKey && e.key.toLowerCase() === 'd') {
      e.preventDefault()
      duplicateActiveBlock()
      return
    }
    if (meta && e.shiftKey && e.key === 'Enter') {
      e.preventDefault()
      splitBlockAtCaret()
      return
    }
    // Undo / redo — contentEditable history (also after formatted paste)
    if (meta && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      if (e.shiftKey) withActiveEditor((h) => h.redo())
      else withActiveEditor((h) => h.undo())
      return
    }
    if (meta && e.key.toLowerCase() === 'y') {
      e.preventDefault()
      withActiveEditor((h) => h.redo())
      return
    }
    // Tab: table cells, else indent/outdent lists
    if (e.key === 'Tab' && !meta) {
      const id = activeTextId || firstTextId
      const el = id ? editorRefs.current.get(id)?.el() : null
      if (el) {
        if (tabTableCell(el, e.shiftKey)) {
          e.preventDefault()
          return
        }
        if (selectionInTableCell(el)) {
          // stay in table — don't indent out
          e.preventDefault()
          return
        }
      }
      e.preventDefault()
      withActiveEditor((h) => h.apply(e.shiftKey ? 'outdent' : 'indent'))
      return
    }
    // Alt+↑/↓ move block or list item
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      withActiveEditor((h) =>
        h.apply(e.key === 'ArrowUp' ? 'moveUp' : 'moveDown'),
      )
      return
    }
    // Ctrl/⌘S is handled on window (works even outside the editor)
    if (meta && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void save()
    }
  }

  const changeFont = (id: NoteFontPreset) => {
    setFontPreset(id)
    try {
      localStorage.setItem('exampulse-note-font', id)
    } catch {
      /* ignore */
    }
  }

  const showCoach = !dismissCoach && !hasContent && !editingId

  const draftStats = useMemo(() => {
    const fake = {
      id: editingId || 'draft',
      videoId,
      section,
      body: '',
      images: [],
      blocks,
      createdAt: '',
      updatedAt: '',
    } as VideoNoteEntry
    return noteWordStats(fake)
  }, [blocks, editingId, videoId, section])

  const openVersions = async () => {
    if (!editingId) {
      flash('Save the note first', 1600)
      return
    }
    try {
      const rows = await listNoteVersions(editingId)
      setVersions(rows)
      setVersionsOpen(true)
    } catch {
      flash('Could not load versions', 1800)
    }
  }

  const restoreVersion = (v: NoteVersion) => {
    setBlocks(
      compactNoteBlocks(
        v.blocks.map((b) => {
          if (b.type === 'text') return { ...b }
          if (b.type === 'qa') return { ...b, qa: { ...b.qa } }
          return {
            ...b,
            image: {
              ...b.image,
              ink: b.image.ink?.map((s) => ({ ...s })),
            },
          }
        }),
      ),
    )
    setVersionsOpen(false)
    flash('Version restored — save to keep')
  }

  const exportCurrentMarkdown = () => {
    const note =
      (editingId && notes.find((n) => n.id === editingId)) ||
      ({
        id: editingId || 'draft',
        videoId,
        section,
        body: '',
        images: [],
        blocks: flushEditorBlocks(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as VideoNoteEntry)
    downloadNoteMarkdown({ ...note, blocks: flushEditorBlocks() })
  }

  const exportCurrentPdf = () => {
    const note =
      (editingId && notes.find((n) => n.id === editingId)) ||
      ({
        id: editingId || 'draft',
        videoId,
        section,
        body: '',
        images: [],
        blocks: flushEditorBlocks(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as VideoNoteEntry)
    printNotePdf({ ...note, blocks: flushEditorBlocks() })
  }

  const pinSourceAtCaret = async () => {
    const ts = parseNoteTime(timeDraft) ?? timestampSec
    const stamp = formatNoteClock(ts ?? 0)
    withActiveEditor((handle) => {
      const link = standalone
        ? `\n> Source · ${stamp}\n`
        : `\n> Source · [YouTube ${stamp}](${youtubeWatchUrl(videoId, {
            startSec: ts,
          })})\n`
      handle.insertMarkdownAtCaret(link)
    })
    if (editingId && !standalone) {
      const existing = notes.find((n) => n.id === editingId)
      const refs = [
        ...(existing?.sourceRefs ?? []),
        {
          type: 'youtube' as const,
          videoId,
          timestampSec: ts,
          title: folderTitle,
        },
      ].slice(-20)
      try {
        await onUpdate(editingId, { sourceRefs: refs })
      } catch {
        /* meta best-effort */
      }
    }
    flash('Source pinned')
  }

  const insertHandImage = (dataUrl: string) => {
    const img: VideoNoteImage = {
      id: newNoteId('img'),
      dataUrl,
      createdAt: new Date().toISOString(),
      caption: 'Handwriting',
    }
    const where = resolvePasteTarget()
    setBlocks((prev) => {
      const result = insertImageAfterText(
        prev,
        where.textBlockId,
        [img],
        where.caret,
        where.split,
      )
      setFocusTextId(result.focusTextId)
      setActiveTextId(result.focusTextId)
      return result.blocks
    })
    setHandOpen(false)
    flash('Handwriting inserted')
  }

  const insertSnipImage = (dataUrl: string) => {
    const stamp = formatNoteClock(
      Math.floor(
        (document.querySelector('video') as HTMLVideoElement | null)
          ?.currentTime ||
          timestampSec ||
          0,
      ),
    )
    const img: VideoNoteImage = {
      id: newNoteId('img'),
      dataUrl,
      createdAt: new Date().toISOString(),
      caption: `Snip ${stamp}`,
    }
    const where = resolvePasteTarget()
    if (where.split && where.textBlockId && where.split.before.trim()) {
      editorRefs.current
        .get(where.textBlockId)
        ?.setMarkdown(where.split.before)
    }
    setBlocks((prev) => {
      const result = insertImageAfterText(
        prev,
        where.textBlockId,
        [img],
        where.caret,
        where.split,
      )
      setFocusTextId(result.focusTextId)
      setActiveTextId(result.focusTextId)
      return result.blocks
    })
    setSnipOpen(false)
    setSnipFrame(null)
    flash('Whiteboard snip pinned')
  }

  /** Capture on the click gesture, then open straight on the crop window. */
  const openWhiteboardSnip = () => {
    if (snipStarting) return
    setSnipStarting(true)
    flash(
      hasLiveTabCapture()
        ? 'Freezing frame…'
        : 'Allow “This tab” once — later snips reuse it…',
      2800,
    )
    // Start Allow / reuse stream on the click gesture
    void getTabCaptureStream().catch(() => null)
    void (async () => {
      try {
        const frame = await captureFrameForSnip({ keepPaused: true })
        setSnipFrame(frame)
        setSnipOpen(true)
      } catch (e) {
        const name =
          e instanceof DOMException || e instanceof Error ? e.name : ''
        const msg = e instanceof Error ? e.message : ''
        const canceled = /NotAllowed|Abort|Permission|denied|cancel/i.test(
          `${name} ${msg}`,
        )
        setSnipFrame(null)
        setSnipOpen(true)
        flash(
          canceled
            ? 'Capture canceled — paste a screenshot to crop'
            : e instanceof Error
              ? `${e.message} — paste a screenshot to crop`
              : 'Paste a screenshot to crop',
          2800,
        )
      } finally {
        setSnipStarting(false)
        try {
          getYouTubePlayerBridge()?.pause()
        } catch {
          /* ignore */
        }
      }
    })()
  }

  /** Capture video frame at caret. YouTube → tab share (once) while staying paused. */
  const captureVideoFrame = () => {
    const video = findCaptureVideo()
    const direct = video ? freezeVideoElement(video) : null

    void (async () => {
      try {
        let dataUrl: string
        let width: number
        let height: number
        let timeSec = timestampSec || 0

        if (direct && video) {
          dataUrl = direct.dataUrl
          width = direct.width
          height = direct.height
          timeSec = Math.floor(video.currentTime || timeSec || 0)
        } else {
          // YouTube iframe: Allow this tab once, then reused for later snips
          flash('Allow “This tab” once — later snips reuse it…', 3200)
          const frame = await captureYouTubePlayerFrame({ keepPaused: true })
          dataUrl = frame.dataUrl
          width = frame.width
          height = frame.height
          timeSec = Math.floor(frame.timeSec || timeSec || 0)
        }

        const stamp = formatNoteClock(timeSec)
        const img: VideoNoteImage = {
          id: newNoteId('img'),
          dataUrl,
          createdAt: new Date().toISOString(),
          caption: `Frame ${stamp}`,
        }
        const where = resolvePasteTarget()
        if (where.split && where.textBlockId && where.split.before.trim()) {
          editorRefs.current
            .get(where.textBlockId)
            ?.setMarkdown(where.split.before)
        }
        setBlocks((prev) => {
          const result = insertImageAfterText(
            prev,
            where.textBlockId,
            [img],
            where.caret,
            where.split,
          )
          setFocusTextId(result.focusTextId)
          setActiveTextId(result.focusTextId)
          return result.blocks
        })
        flash('Frame captured · OCR…')
        try {
          const { ocrCanvasToText } = await import('../utils/pdfPageOcr')
          const c = document.createElement('canvas')
          c.width = width
          c.height = height
          const ctx = c.getContext('2d')
          if (ctx) {
            const bitmap = await createImageBitmap(
              await (await fetch(dataUrl)).blob(),
            )
            ctx.drawImage(bitmap, 0, 0)
            bitmap.close()
          }
          const text = (await ocrCanvasToText(c)).trim()
          if (text) {
            withActiveEditor((handle) => {
              handle.insertMarkdownAtCaret(`\n${text}\n`)
            })
            flash('Frame + OCR inserted')
          } else {
            flash('Frame captured (no OCR text)')
          }
        } catch {
          flash('Frame captured (OCR unavailable)')
        }
      } catch (e) {
        const name = e instanceof DOMException || e instanceof Error ? e.name : ''
        const msg = e instanceof Error ? e.message : ''
        const canceled = /NotAllowed|Abort|Permission|denied|cancel/i.test(
          `${name} ${msg}`,
        )
        if (canceled) {
          flash('Capture canceled', 1800)
          return
        }
        // Last resort: snip / paste UI
        setSnipFrame(null)
        setSnipOpen(true)
        flash(
          e instanceof Error
            ? `${e.message} — paste a screenshot or crop instead`
            : 'Could not capture — paste a screenshot instead',
          2800,
        )
      }
    })()
  }

  const filteredVideoNotes = useMemo(
    () => videoNotes.filter(noteMatchesSearch),
    [videoNotes, noteMatchesSearch],
  )

  return (
    <div
      className={`an-pad an-font-${fontPreset} an-paper-${paperTheme}${
        focusMode ? ' an-pad-focus' : ''
      }${effectiveReader ? ' an-pad-reader' : ''}${
        embedded ? ' an-pad-embedded' : ''
      }${ytTextbook ? ' an-pad-yt-textbook' : ''}${
        dropActive ? ' is-drop-target' : ''
      }`}
      style={{
        ['--an-type-scale' as string]: String(
          effectiveReader ? Math.max(typeScale, 1.15) : typeScale,
        ),
      }}
      onPaste={effectiveReader ? undefined : onPaste}
      onDragEnter={effectiveReader ? undefined : onDragEnter}
      onDragOver={effectiveReader ? undefined : onDragOver}
      onDragLeave={effectiveReader ? undefined : onDragLeave}
      onDrop={effectiveReader ? undefined : onDrop}
    >
      {topCollapsed ? (
        <div className="an-pad-chrome-peek" role="banner">
          <button
            type="button"
            className="an-pad-chrome-peek-btn"
            title="Show note header"
            onClick={() => {
              setTopCollapsed(false)
              savePadTopCollapsed(false)
            }}
          >
            <span className="an-pad-chrome-peek-label">
              {openNoteLabel || 'Note'}
            </span>
            <span aria-hidden>▾</span>
          </button>
          <button
            type="button"
            className="an-pad-done"
            disabled={busy || !unsaved}
            onClick={() => void save()}
          >
            {busy ? '…' : unsaved ? 'Done' : 'Saved'}
          </button>
        </div>
      ) : (
        <>
          <header className={`an-pad-top${ytTextbook ? ' an-pad-top--yt' : ''}`}>
            {!ytTextbook ? (
              <button
                type="button"
                className="an-pad-back"
                title={`${folderTitle} · ${section}`}
                onClick={() => {
                  setStyleOpen(false)
                  setSheetTab('list')
                  setSheetOpen(true)
                }}
              >
                ‹ Notes
                {videoNotes.length > 0 ? (
                  <span className="an-pad-count">{videoNotes.length}</span>
                ) : null}
              </button>
            ) : null}
            <NoteContinueMenu
              currentId={editingId}
              currentLabel={openNoteLabel}
              videoId={videoId}
              notes={switcherNotes}
              showActionPills={ytTextbook}
              onContinue={(n) => {
                preferFreshRef.current = false
                loadNote(n)
                flash('Continuing note')
              }}
              onFresh={() => {
                preferFreshRef.current = true
                resetDraft()
                flash('Fresh note')
              }}
            />
            {!ytTextbook ? (
              <p
                className="an-pad-status-chip"
                title={`${folderTitle} · ${draftStats.words} words · ~${draftStats.readingMinutes} min`}
              >
                {status || saveStatus}
                {hasContent ? (
                  <span className="an-pad-word-stats">
                    {' '}
                    · {draftStats.words}w · {draftStats.readingMinutes}m
                  </span>
                ) : null}
              </p>
            ) : null}
            <div className="an-pad-top-actions">
              <button
                type="button"
                className={`an-pad-icon-btn an-pad-hide-reader${styleOpen ? ' on' : ''}`}
                title="Font, paper, size"
                aria-expanded={styleOpen}
                onClick={() => setStyleOpen((v) => !v)}
              >
                Aa
              </button>
              <button
                type="button"
                className={`an-pad-icon-btn${effectiveReader ? ' on' : ''}`}
                title="Reader mode"
                onClick={() => {
                  setStyleOpen(false)
                  setReaderMode((v) => {
                    const next = !v
                    saveReaderMode(next)
                    if (next) {
                      setFocusMode(false)
                      saveFocusMode(false)
                    }
                    return next
                  })
                }}
              >
                ⌂
              </button>
              <button
                type="button"
                className={`an-pad-icon-btn an-pad-hide-reader${findOpen ? ' on' : ''}`}
                title="Find in note (⌘F)"
                onClick={() => {
                  setFindOpen(true)
                  requestAnimationFrame(() => findInputRef.current?.focus())
                }}
              >
                ⌕
              </button>
              <button
                type="button"
                className="an-pad-icon-btn an-pad-hide-reader"
                title="Collapse header"
                onClick={() => {
                  setStyleOpen(false)
                  setTopCollapsed(true)
                  savePadTopCollapsed(true)
                }}
              >
                ▴
              </button>
              <button
                type="button"
                className="an-pad-done"
                disabled={busy || !unsaved}
                onClick={() => void save()}
              >
                {busy ? '…' : unsaved ? 'Done' : 'Saved'}
              </button>
            </div>
          </header>

          {!effectiveReader && (
            <div className="an-pad-topic-bar an-pad-hide-reader">
              <NoteTopicPills
                value={topicIds}
                onChange={handleTopicChange}
                max={4}
                suggestedIds={defaultTopicIds ?? []}
              />
            </div>
          )}
        </>
      )}

      {findOpen && !effectiveReader && (
        <div className="an-pad-find-bar" role="search">
          <input
            ref={findInputRef}
            type="search"
            className="an-pad-find-input"
            placeholder="Find in note…"
            value={findQuery}
            onChange={(e) => runFind(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                const id = activeTextId || firstTextId
                const el = id ? editorRefs.current.get(id)?.el() : null
                if (!el || !findCount) return
                const next = focusFindHit(
                  el,
                  findIndex + (e.shiftKey ? -1 : 1),
                )
                setFindIndex(next)
              }
              if (e.key === 'Escape') {
                e.preventDefault()
                closeFind()
              }
            }}
            aria-label="Find in note"
          />
          <span className="an-pad-find-count">
            {findQuery.trim()
              ? findCount
                ? `${findIndex + 1}/${findCount}`
                : '0'
              : ''}
          </span>
          <button
            type="button"
            className="an-pad-icon-btn"
            title="Previous"
            disabled={!findCount}
            onClick={() => {
              const id = activeTextId || firstTextId
              const el = id ? editorRefs.current.get(id)?.el() : null
              if (!el) return
              setFindIndex(focusFindHit(el, findIndex - 1))
            }}
          >
            ↑
          </button>
          <button
            type="button"
            className="an-pad-icon-btn"
            title="Next"
            disabled={!findCount}
            onClick={() => {
              const id = activeTextId || firstTextId
              const el = id ? editorRefs.current.get(id)?.el() : null
              if (!el) return
              setFindIndex(focusFindHit(el, findIndex + 1))
            }}
          >
            ↓
          </button>
          <button
            type="button"
            className="an-pad-icon-btn"
            title="Close find"
            onClick={() => closeFind()}
          >
            ×
          </button>
        </div>
      )}

      {styleOpen && !effectiveReader && (
        <div className="an-pad-style-panel an-pad-hide-focus" role="region" aria-label="Style">
          <div className="an-pad-style-row">
            <button
              type="button"
              className="an-pad-icon-btn"
              title="Smaller selected text"
              onMouseDown={(e) => {
                e.preventDefault()
                withActiveEditor((h) => h.apply('fontSmaller'))
              }}
            >
              A−
            </button>
            <button
              type="button"
              className="an-pad-icon-btn"
              title="Larger selected text"
              onMouseDown={(e) => {
                e.preventDefault()
                withActiveEditor((h) => h.apply('fontLarger'))
              }}
            >
              A+
            </button>
            <span className="an-pad-type-sep" aria-hidden>
              |
            </span>
            <button
              type="button"
              className="an-pad-icon-btn"
              title="Zoom paper out"
              onClick={() => bumpType(-0.1)}
            >
              −
            </button>
            <span className="an-pad-type-pct" aria-live="polite">
              {Math.round(typeScale * 100)}%
            </span>
            <button
              type="button"
              className="an-pad-icon-btn"
              title="Zoom paper in"
              onClick={() => bumpType(0.1)}
            >
              +
            </button>
            <button
              type="button"
              className={`an-pad-icon-btn${focusMode ? ' on' : ''}`}
              title="Focus mode (⌘⇧F)"
              onClick={() => toggleFocus()}
            >
              Focus
            </button>
            <button
              type="button"
              className="an-pad-icon-btn"
              title="Auto-format"
              onClick={() => runAutoFormat()}
            >
              ¶
            </button>
            <button
              type="button"
              className={`an-pad-icon-btn${shorthandOpen ? ' on' : ''}`}
              title="Quick shorthand (tidy lecture notes)"
              onClick={() => setShorthandOpen((v) => !v)}
            >
              ⚡
            </button>
            <button
              type="button"
              className={`an-pad-icon-btn${marginOpen ? ' on' : ''}`}
              title="Margin notes (mnemonic & meaning)"
              onClick={() => setMarginOpen((v) => !v)}
            >
              ║
            </button>
            <button
              type="button"
              className="an-pad-icon-btn"
              title="New note"
              onClick={() => {
                resetDraft()
                setStyleOpen(false)
              }}
            >
              New
            </button>
          </div>
          <div className="an-pad-style-group" role="group" aria-label="Font">
            <span className="an-pad-font-label">Font</span>
            {NOTE_FONT_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`an-pad-font-opt an-pad-font-opt--${p.id}${
                  fontPreset === p.id ? ' on' : ''
                }`}
                title={p.hint}
                onClick={() => changeFont(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="an-pad-style-group" role="group" aria-label="Paper">
            <span className="an-pad-font-label">Paper</span>
            {NOTE_PAPER_THEMES.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`an-pad-paper-opt an-pad-paper-opt--${p.id}${
                  paperTheme === p.id ? ' on' : ''
                }`}
                title={p.hint}
                onClick={() => {
                  setPaperTheme(p.id)
                  savePaperTheme(p.id)
                }}
              >
                <i aria-hidden />
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="an-pad-canvas-wrap" ref={canvasRef}>
        {outline.length > 0 && !effectiveReader && (
          <aside
            className={`an-pad-outline${outlineOpen ? '' : ' collapsed'}`}
            aria-label="Outline"
          >
            <button
              type="button"
              className="an-pad-outline-toggle"
              onClick={() => setOutlineOpen((v) => !v)}
            >
              {outlineOpen ? 'Outline' : '☰'}
            </button>
            {outlineOpen &&
              outline.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`an-pad-outline-item lvl-${item.level}`}
                  onClick={() => jumpToOutline(item.blockId, item.offset)}
                >
                  {item.text}
                </button>
              ))}
          </aside>
        )}
        <div className="an-pad-canvas" aria-label="Note">
          <div
            className={`an-pad-paper-row${marginOpen ? ' has-margin' : ''}`}
          >
          <div className={`an-pad-paper an-font-${fontPreset}`} ref={paperRef}>
            {ytTextbook ? (
              <div className="an-yt-cover" aria-label="Note cover">
                <div
                  className="an-yt-progress"
                  role="progressbar"
                  aria-valuenow={readProgress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Reading progress"
                >
                  <i style={{ width: `${readProgress}%` }} />
                </div>
                <div className="an-yt-cover-row">
                  <span className="an-yt-cover-chip">
                    <span className="material-symbols-outlined" aria-hidden>
                      menu_book
                    </span>
                    {section?.trim() || 'Vocab'} Cover
                  </span>
                  {noteMastered ? (
                    <span className="an-yt-mastered">
                      <span className="material-symbols-outlined" aria-hidden>
                        task_alt
                      </span>
                      SM-2 Mastered
                    </span>
                  ) : openNote?.revision ? (
                    <span className="an-yt-sm2">SM-2 Active</span>
                  ) : null}
                  <span className="an-yt-read-pct">{readProgress}% read</span>
                </div>
                <div className="an-yt-meta-row">
                  <div className="an-yt-tags">
                    {(openNote?.tags ?? []).slice(0, 3).map((t) => (
                      <span key={t} className="an-yt-tag">
                        #{t.replace(/^#/, '')}
                      </span>
                    ))}
                    {topicLabels.slice(0, 2).map((t) => (
                      <span key={t} className="an-yt-tag soft">
                        {t}
                      </span>
                    ))}
                    {!openNote?.tags?.length && !topicLabels.length ? (
                      <span className="an-yt-tag soft">{section || 'Notes'}</span>
                    ) : null}
                  </div>
                  <span className="an-yt-saved">
                    {status || saveStatus}
                    {hasContent ? ` · ${draftStats.words}w` : ''}
                  </span>
                </div>
              </div>
            ) : null}
            {showCoach && !effectiveReader && (
              <div className="an-pad-coach">
                {EMPTY_COACH_TIPS.map((tip) => (
                  <p key={tip}>{tip}</p>
                ))}
                <button
                  type="button"
                  className="an-pad-coach-dismiss"
                  onClick={() => setDismissCoach(true)}
                >
                  Got it
                </button>
              </div>
            )}
            {!effectiveReader && (
              <TidyShorthandBox
                open={shorthandOpen}
                onClose={() => setShorthandOpen(false)}
                onApply={applyTidyShorthand}
              />
            )}
            {effectiveReader ? (
              <NoteBlocksRead
                blocks={blocks}
                className="an-blocks-read an-pad-reader-body"
              />
            ) : (
              blocks.map((b, bi) => {
                const dropLine =
                  dragBlockId && dropIndex === bi ? (
                    <div
                      key={`drop-${bi}`}
                      className="an-pad-drop-line"
                      aria-hidden
                    />
                  ) : null

                if (b.type === 'text') {
                  const next = blocks[bi + 1]
                  const isTitle = b.id === firstTextId
                  const gapBeforeMedia =
                    !isTitle &&
                    isBlankTextBlock(b) &&
                    next &&
                    (next.type === 'image' || next.type === 'qa')
                  // Collapse blank editors that only create white space above shots/cards
                  // (never collapse the leading title shell)
                  if (gapBeforeMedia) {
                    return (
                      <div
                        key={b.id}
                        className="an-pad-block-slot an-pad-block-slot--gapless"
                      >
                        {dropLine}
                        <div data-block-id={b.id} hidden aria-hidden />
                      </div>
                    )
                  }
                  const blankUnderMedia = isBlankTextBlock(b) && !isTitle
                  return (
                    <div
                      key={b.id}
                      className={`an-pad-block-slot${
                        blankUnderMedia ? ' an-pad-block-slot--slim' : ''
                      }`}
                    >
                      {dropLine}
                      <div
                        className="an-pad-edit-wrap"
                        data-block-id={b.id}
                      >
                        <NoteRichEditor
                          ref={(handle) => {
                            if (handle) editorRefs.current.set(b.id, handle)
                            else editorRefs.current.delete(b.id)
                          }}
                          className={`${b.id === firstTextId ? 'title' : ''}${
                            searchLower &&
                            b.text.toLowerCase().includes(searchLower)
                              ? ' an-pad-text-hit'
                              : ''
                          }`}
                          value={b.text}
                          html={b.html}
                          placeholder={
                            b.id === firstTextId
                              ? 'Title'
                              : 'Notes under this screenshot…'
                          }
                          onFocus={() => {
                            if (blurTimerRef.current) {
                              window.clearTimeout(blurTimerRef.current)
                              blurTimerRef.current = null
                            }
                            setActiveTextId(b.id)
                          }}
                          onBlur={() => {
                            blurTimerRef.current = window.setTimeout(() => {
                              setSlashMenu(null)
                              setSelBubble(null)
                              blurTimerRef.current = null
                            }, 180)
                          }}
                          onKeyDown={(e) => {
                            onEditorKeyDown(e)
                            const el = editorRefs.current.get(b.id)?.el()
                            if (el) {
                              requestAnimationFrame(() => {
                                refreshSlash(b.id, el)
                                refreshSelBubble(b.id, el)
                              })
                            }
                          }}
                          onSelect={() => {
                            const el = editorRefs.current.get(b.id)?.el()
                            if (el) {
                              refreshSlash(b.id, el)
                              refreshSelBubble(b.id, el)
                            }
                          }}
                          onChange={(md, html) => {
                            setText(b.id, md, html)
                            if (hasContent || md.trim()) setDismissCoach(true)
                            const el = editorRefs.current.get(b.id)?.el()
                            if (el) refreshSlash(b.id, el)
                          }}
                        />
                      </div>
                    </div>
                  )
                }
                if (b.type === 'qa') {
                  const qaIndex = blocks
                    .slice(0, bi + 1)
                    .filter((x) => x.type === 'qa').length
                  return (
                    <div key={b.id} className="an-pad-block-slot">
                      {dropLine}
                      <div
                        className={`an-pad-qa-wrap${
                          dragBlockId === b.id ? ' is-dragging' : ''
                        }`}
                        data-block-id={b.id}
                        draggable={!effectiveReader}
                        onDragStart={(e) => {
                          beginBlockDrag(e, b.id, {
                            skipClosest:
                              '.an-qa-tools, .an-qa-reveal, .an-qa-img-btn, .an-qa-save, .an-qa-cancel, button, a, textarea, input, [contenteditable="true"]',
                          })
                        }}
                        onDragEnd={() => clearBlockDrag()}
                      >
                        <span
                          className="an-pad-drag-handle"
                          title="Drag to move"
                          role="button"
                          tabIndex={0}
                          draggable={!effectiveReader}
                          onDragStart={(e) => {
                            e.stopPropagation()
                            beginBlockDrag(e, b.id, { force: true })
                          }}
                          onDragEnd={() => clearBlockDrag()}
                        >
                          ⋮⋮
                        </span>
                        <NoteQaCard
                          index={qaIndex}
                          qa={b.qa}
                          onChange={(qa) => setQa(b.id, qa)}
                          onRemove={() => removeBlock(b.id)}
                        />
                      </div>
                    </div>
                  )
                }
                return (
                  <div key={b.id} className="an-pad-block-slot">
                    {dropLine}
                    <figure
                      className={`an-pad-shot${
                        b.collapsed ? ' is-collapsed' : ''
                      }${dragBlockId === b.id ? ' is-dragging' : ''}`}
                      data-block-id={b.id}
                      draggable={!effectiveReader && !b.collapsed}
                      onDragStart={(e) => {
                        if (b.collapsed) {
                          e.preventDefault()
                          return
                        }
                        beginBlockDrag(e, b.id, {
                          skipClosest:
                            '.an-shot-ink-tools, .an-pad-shot-x, .an-pad-shot-collapse, button, a, .an-shot-ink.tool-arrow, .an-shot-ink.tool-underline',
                        })
                      }}
                      onDragEnd={() => clearBlockDrag()}
                    >
                      <span
                        className="an-pad-drag-handle an-pad-drag-handle--shot"
                        title="Drag to move"
                        role="button"
                        tabIndex={0}
                        draggable={!effectiveReader && !b.collapsed}
                        onDragStart={(e) => {
                          e.stopPropagation()
                          if (b.collapsed) {
                            e.preventDefault()
                            return
                          }
                          beginBlockDrag(e, b.id, { force: true })
                        }}
                        onDragEnd={() => clearBlockDrag()}
                      >
                        ⋮⋮
                      </span>
                      {b.collapsed ? (
                        <button
                          type="button"
                          className="an-pad-shot-peek"
                          onClick={() => setImageCollapsed(b.id, false)}
                          title="Expand screenshot"
                        >
                          <img
                            src={b.image.dataUrl}
                            alt=""
                            draggable={false}
                          />
                          <span className="an-pad-shot-peek-label">
                            {b.image.caption?.trim() || 'Screenshot'}
                          </span>
                          <span className="an-pad-shot-peek-chev" aria-hidden>
                            ▾
                          </span>
                        </button>
                      ) : (
                        <>
                          <NoteShotInk
                            image={b.image}
                            onChange={(img) => setImage(b.id, img)}
                          />
                          <button
                            type="button"
                            className="an-pad-shot-collapse"
                            onClick={() => setImageCollapsed(b.id, true)}
                            title="Collapse screenshot"
                          >
                            ▴
                          </button>
                          <button
                            type="button"
                            className="an-pad-shot-x"
                            onClick={() => removeBlock(b.id)}
                            title="Remove screenshot"
                          >
                            ×
                          </button>
                        </>
                      )}
                    </figure>
                  </div>
                )
              })
            )}
            {dragBlockId && dropIndex === blocks.length ? (
              <div className="an-pad-drop-line" aria-hidden />
            ) : null}

            <div className="an-pad-meta an-pad-hide-reader">
              <p className="an-pad-tip-line an-pad-hide-focus">
                Drag ⋮⋮ on screenshots & Q&A to reorder · /qa · /shorthand ·
                /margin · Aa font & paper · ⌂ reader
              </p>
            </div>
          </div>
          <NoteMarginColumn
            open={marginOpen}
            value={marginData}
            readOnly={effectiveReader}
            onChange={(next) => {
              setMarginData(next)
              setPadDirty(true)
            }}
          />
          </div>
        </div>

        {slashMenu && !effectiveReader && (
          <div
            className="an-pad-slash"
            style={{ top: slashMenu.top, left: slashMenu.left }}
            role="listbox"
            aria-label="Slash commands"
          >
            {slashMenu.items.map((item, i) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={i === slashMenu.active}
                className={`an-pad-slash-item${
                  i === slashMenu.active ? ' on' : ''
                }`}
                onMouseDown={(e) => {
                  e.preventDefault()
                  applySlash(item)
                }}
              >
                <strong>{item.label}</strong>
                <span>{item.hint}</span>
              </button>
            ))}
          </div>
        )}

        {selBubble && !effectiveReader && (
          <div
            className="an-pad-sel-bubble"
            style={{ top: selBubble.top, left: selBubble.left }}
            role="toolbar"
            aria-label="Selection actions"
          >
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                withActiveEditor((h) => h.apply('bold'))
                setSelBubble(null)
              }}
            >
              Bold
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                withActiveEditor((h) => h.apply('italic'))
                setSelBubble(null)
              }}
            >
              Italic
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                withActiveEditor((h) => h.apply('link'))
                setSelBubble(null)
              }}
            >
              Link
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                withActiveEditor((h) => h.apply('cloze'))
                setSelBubble(null)
              }}
            >
              Mark
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                insertTimestampAtSelection()
              }}
            >
              Time
            </button>
          </div>
        )}

        <div className="an-pad-tools an-pad-hide-focus an-pad-hide-reader">
          {!toolsCollapsed && (
            <button
              type="button"
              className="an-pad-tools-scrim"
              aria-label="Close tools"
              onClick={() => {
                setToolsCollapsed(true)
                savePadToolsCollapsed(true)
              }}
            />
          )}
          {!toolsCollapsed && (
            <div
              className="an-pad-tools-panel"
              role="toolbar"
              aria-label="Note tools"
            >
              <header className="an-pad-tools-head">
                <strong>Tools</strong>
                <button
                  type="button"
                  className="an-pad-tools-close"
                  title="Close"
                  onClick={() => {
                    setToolsCollapsed(true)
                    savePadToolsCollapsed(true)
                  }}
                >
                  ✕
                </button>
              </header>

              <div className="an-pad-tools-group" aria-label="Format">
                <span className="an-pad-tools-label">Format</span>
                <div className="an-pad-tools-row">
                  <button
                    type="button"
                    title="Heading"
                    onClick={() => withActiveEditor((h) => h.apply('heading'))}
                  >
                    H
                  </button>
                  <button
                    type="button"
                    title="Bold (⌘B)"
                    onClick={() => withActiveEditor((h) => h.apply('bold'))}
                  >
                    <strong>B</strong>
                  </button>
                  <button
                    type="button"
                    title="Italic (⌘I)"
                    onClick={() => withActiveEditor((h) => h.apply('italic'))}
                  >
                    <em>I</em>
                  </button>
                  <button
                    type="button"
                    title="Underline (⌘U)"
                    onClick={() => withActiveEditor((h) => h.apply('underline'))}
                  >
                    <span style={{ textDecoration: 'underline' }}>U</span>
                  </button>
                  <button
                    type="button"
                    title="Link (⌘K)"
                    onClick={() => withActiveEditor((h) => h.apply('link'))}
                  >
                    Link
                  </button>
                  <button
                    type="button"
                    title="Smaller selected text"
                    onMouseDown={(e) => {
                      e.preventDefault()
                      withActiveEditor((h) => h.apply('fontSmaller'))
                    }}
                  >
                    A−
                  </button>
                  <button
                    type="button"
                    title="Larger selected text"
                    onMouseDown={(e) => {
                      e.preventDefault()
                      withActiveEditor((h) => h.apply('fontLarger'))
                    }}
                  >
                    A+
                  </button>
                  <button
                    type="button"
                    title="Bullet list"
                    onClick={() => withActiveEditor((h) => h.apply('bullet'))}
                  >
                    ≡
                  </button>
                  <button
                    type="button"
                    title="Highlight / cloze answer (⌘H)"
                    onClick={() => withActiveEditor((h) => h.apply('cloze'))}
                  >
                    <span className="an-pad-hl-ico">A</span>
                  </button>
                </div>
              </div>

              <div className="an-pad-tools-group" aria-label="Insert">
                <span className="an-pad-tools-label">Insert</span>
                <div className="an-pad-tools-row">
                  <label className="an-pad-tools-time" title="Timestamp">
                    <span>Time</span>
                    <input
                      type="text"
                      value={timeDraft}
                      onChange={(e) => setTimeDraft(e.target.value)}
                      placeholder="0:00"
                      aria-label="Timestamp"
                    />
                  </label>
                  <button
                    type="button"
                    className="an-pad-photo"
                    title="Add screenshot"
                    onClick={() => fileRef.current?.click()}
                  >
                    ▣
                  </button>
                  <button
                    type="button"
                    title="Add Q&A card at cursor (/qa)"
                    onClick={() => openQaForm()}
                  >
                    Q&A
                  </button>
                  <button
                    type="button"
                    title="Handwriting canvas"
                    onClick={() => setHandOpen(true)}
                  >
                    ✎
                  </button>
                  {!standalone && (
                    <button
                      type="button"
                      title="Capture paused video frame at cursor"
                      onClick={() => captureVideoFrame()}
                    >
                      ⧉
                    </button>
                  )}
                  {!standalone && (
                    <button
                      type="button"
                      title="Whiteboard snip — crop a diagram or table"
                      disabled={snipStarting}
                      onClick={() => openWhiteboardSnip()}
                    >
                      ⌗
                    </button>
                  )}
                  <button
                    type="button"
                    title="Pin source at caret"
                    onClick={() => void pinSourceAtCaret()}
                  >
                    ⌖
                  </button>
                </div>
              </div>

              <div className="an-pad-tools-group" aria-label="More">
                <span className="an-pad-tools-label">More</span>
                <div className="an-pad-tools-row">
                  <button
                    type="button"
                    title="Version history"
                    onClick={() => void openVersions()}
                  >
                    ⟲
                  </button>
                  <button
                    type="button"
                    title="Export Markdown"
                    onClick={() => exportCurrentMarkdown()}
                  >
                    MD
                  </button>
                  <button
                    type="button"
                    title="Print / PDF"
                    onClick={() => exportCurrentPdf()}
                  >
                    PDF
                  </button>
                  <button
                    type="button"
                    className={marginOpen ? 'on' : ''}
                    title="Toggle margin notes"
                    onClick={() => setMarginOpen((v) => !v)}
                  >
                    Margin
                  </button>
                  {!standalone && (
                    <a
                      className="an-pad-yt"
                      href={youtubeWatchUrl(videoId, {
                        startSec: parseNoteTime(timeDraft) ?? timestampSec,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open YouTube"
                    >
                      ▶
                    </a>
                  )}
                </div>
              </div>

              <button
                type="button"
                className="an-pad-tools-drill"
                title="Send to Practice Drill"
                onClick={() => void sendToPracticeDrill()}
              >
                Send to Practice Drill
              </button>
            </div>
          )}

          <button
            type="button"
            className={`an-pad-tools-fab${toolsCollapsed ? '' : ' is-open'}`}
            title={toolsCollapsed ? 'Open tools' : 'Close tools'}
            aria-expanded={!toolsCollapsed}
            onClick={() => {
              const next = !toolsCollapsed
              setToolsCollapsed(next)
              savePadToolsCollapsed(next)
            }}
          >
            <span className="material-symbols-outlined" aria-hidden>
              {toolsCollapsed ? 'construction' : 'close'}
            </span>
          </button>

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              void addFiles(e.target.files, resolvePasteTarget())
              e.target.value = ''
            }}
          />
        </div>
      </div>

      <NoteQaInsertForm
        open={qaFormOpen && !effectiveReader}
        onClose={() => setQaFormOpen(false)}
        onSubmit={insertQaCard}
      />

      {sheetOpen && (
        <div className="an-pad-sheet" role="dialog" aria-label="All notes">
          <button
            type="button"
            className="an-pad-sheet-backdrop"
            aria-label="Close"
            onClick={() => setSheetOpen(false)}
          />
          <div className="an-pad-sheet-panel">
            <div className="an-pad-sheet-grab" aria-hidden />
            <div className="an-pad-sheet-head">
              <div className="an-pad-sheet-tabs">
                <button
                  type="button"
                  className={sheetTab === 'list' ? 'active' : ''}
                  onClick={() => setSheetTab('list')}
                >
                  Notes
                </button>
                <button
                  type="button"
                  className={sheetTab === 'study' ? 'active' : ''}
                  onClick={() => setSheetTab('study')}
                >
                  Study
                </button>
              </div>
              <button
                type="button"
                className="an-pad-sheet-new"
                onClick={() => {
                  resetDraft()
                  setSheetOpen(false)
                }}
              >
                + New
              </button>
            </div>
            <div className="an-pad-sheet-search">
              <input
                type="search"
                className="an-pad-search"
                placeholder="Search this video’s notes…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search notes"
              />
            </div>

            <div className="an-pad-sheet-scroll">
              {!ready ? (
                <p className="an-pad-hint">Loading…</p>
              ) : videoNotes.length === 0 ? (
                <p className="an-pad-hint">
                  No notes yet. Type on the paper, paste screenshots under the
                  text they belong to, then tap Done.
                </p>
              ) : sheetTab === 'list' && filteredVideoNotes.length === 0 ? (
                <p className="an-pad-hint">No notes match “{searchQuery}”.</p>
              ) : sheetTab === 'list' ? (
                <div className="an-pad-grid">
                  {filteredVideoNotes.map((n) => {
                    const thumb = noteThumb(n)
                    const preview = notePreview(n)
                    return (
                      <article
                        key={n.id}
                        className={`an-pad-grid-card${
                          editingId === n.id ? ' active' : ''
                        }`}
                      >
                        <button
                          type="button"
                          className="an-pad-grid-open"
                          onClick={() => {
                            loadNote(n)
                            setSheetOpen(false)
                          }}
                        >
                          <div
                            className={`an-pad-grid-thumb${
                              thumb ? '' : ' empty'
                            }`}
                          >
                            {thumb ? (
                              <img src={thumb} alt="" />
                            ) : (
                              <span>{noteTitle(n).slice(0, 1)}</span>
                            )}
                          </div>
                          <strong>{noteTitle(n)}</strong>
                          <span>
                            {new Date(n.updatedAt).toLocaleString(undefined, {
                              month: 'short',
                              day: 'numeric',
                            })}
                            {n.timestampSec != null
                              ? ` · ${formatNoteClock(n.timestampSec)}`
                              : ''}
                          </span>
                          {preview ? (
                            <em className="an-pad-grid-preview">{preview}</em>
                          ) : null}
                        </button>
                        <button
                          type="button"
                          className="an-pad-list-del"
                          onClick={() => {
                            if (!confirm('Delete this note?')) return
                            void onRemove(n.id)
                            if (editingId === n.id) resetDraft()
                          }}
                        >
                          Delete
                        </button>
                      </article>
                    )
                  })}
                </div>
              ) : (
                <div className="an-pad-study-feed">
                  <div className="an-pad-study-tools">
                    <div className="an-pad-study-modes">
                      <button
                        type="button"
                        className="an-pad-cover-launch"
                        onClick={() => openStudy('tape')}
                      >
                        Tape
                      </button>
                      <button
                        type="button"
                        className="an-pad-cover-launch"
                        onClick={() => openStudy('type')}
                      >
                        Type
                      </button>
                      <button
                        type="button"
                        className="an-pad-cover-launch"
                        onClick={() => openStudy('match')}
                      >
                        Match
                      </button>
                      <button
                        type="button"
                        className="an-pad-cover-launch"
                        onClick={() => openStudy('blurt')}
                      >
                        Blurt
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => openStudy('quick')}
                      >
                        Quick
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => openStudy('formula')}
                      >
                        Formula
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => openStudy('explain')}
                      >
                        Explain
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => openStudy('progressive')}
                      >
                        Progressive
                      </button>
                    </div>
                    <label className="an-pad-tape-toggle">
                      <input
                        type="checkbox"
                        checked={tapeOn}
                        onChange={(e) => setTapeOn(e.target.checked)}
                      />
                      Cover highlights in feed
                    </label>
                    <p className="an-pad-tip-line">
                      Mark answers with Cloze — then Tape · Type · Match · Blurt.
                    </p>
                  </div>
                  {studyTerms.length > 0 && (
                    <div className="an-pad-glossary" aria-label="Key terms">
                      <span className="an-pad-glossary-label">Key terms</span>
                      <div className="an-pad-glossary-chips">
                        {studyTerms.map((t) => (
                          <span
                            key={`${t.kind}-${t.term}`}
                            className={`an-pad-glossary-chip ${t.kind}`}
                          >
                            {t.term}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {studyStamps.length > 0 && (
                    <div className="an-pad-chapters" aria-label="Timestamps">
                      <span className="an-pad-glossary-label">Chapters</span>
                      <div className="an-pad-chapter-row">
                        {studyStamps.map((s) => (
                          <a
                            key={`${s.noteId}-${s.sec}`}
                            className="an-pad-chapter"
                            href={youtubeWatchUrl(videoId, {
                              startSec: s.sec,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={s.noteTitle}
                          >
                            ▶ {s.label}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                  {filteredVideoNotes.map((n) => {
                    const tags = n.topicIds?.length
                      ? n.topicIds
                      : defaultTopicIds
                    return (
                      <article key={n.id} className="an-pad-study-item">
                        <header>
                          <button
                            type="button"
                            className="an-pad-card-title"
                            onClick={() => {
                              loadNote(n)
                              setSheetOpen(false)
                            }}
                          >
                            {noteTitle(n)}
                          </button>
                          <div className="an-pad-card-meta">
                            <time>
                              {new Date(n.updatedAt).toLocaleString(
                                undefined,
                                {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                },
                              )}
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
                          </div>
                          {tags && tags.length > 0 && (
                            <div className="an-pad-topic-chips">
                              {tags.map((id) => (
                                <span key={id} className="an-pad-chip">
                                  {TOPICS.find((t) => t.id === id)?.title ??
                                    id}
                                </span>
                              ))}
                            </div>
                          )}
                        </header>
                        <NoteBlocksRead
                          blocks={noteBlocks(n)}
                          tape={tapeOn}
                        />
                      </article>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {coverOpen && (
        <NotePadCoverMode
          key={coverMode}
          notes={videoNotes}
          initialMode={coverMode}
          onClose={() => setCoverOpen(false)}
          onGrade={onRecallGrade}
        />
      )}

      {handOpen && (
        <NoteHandCanvas
          onClose={() => setHandOpen(false)}
          onInsert={insertHandImage}
        />
      )}

      {snipOpen && (
        <VideoFrameSnip
          initialFrame={snipFrame}
          autoCapture={false}
          onCancel={() => {
            setSnipOpen(false)
            setSnipFrame(null)
          }}
          onCapture={insertSnipImage}
        />
      )}

      {versionsOpen && (
        <div className="an-versions" role="dialog" aria-label="Version history">
          <header className="an-versions-top">
            <strong>Versions</strong>
            <button
              type="button"
              className="ghost"
              onClick={() => setVersionsOpen(false)}
            >
              Close
            </button>
          </header>
          {versions.length === 0 ? (
            <p className="muted-line">No snapshots yet — save the note.</p>
          ) : (
            <ul className="an-versions-list">
              {versions.map((v) => (
                <li key={v.id}>
                  <div>
                    <strong>
                      {new Date(v.createdAt).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </strong>
                    {v.label ? <span> · {v.label}</span> : null}
                  </div>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => restoreVersion(v)}
                  >
                    Restore
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
