import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { Link } from 'react-router-dom'
import { TOPICS } from '../data/topics'
import { useQuestionBank } from '../hooks/useQuestionBank'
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
  filterSlashCommands,
  loadFocusMode,
  NOTE_PAPER_THEMES,
  loadPaperTheme,
  loadReaderMode,
  loadTypeScale,
  noteHasMarkdown,
  saveFocusMode,
  saveNotesContinue,
  savePaperTheme,
  saveReaderMode,
  saveTypeScale,
  type NotePaperTheme,
  type SlashCommand,
} from '../utils/notePadUi'
import {
  clozeToBankInput,
  defaultTopicIdForSection,
  extractClozesFromBlocks,
  extractClozesFromNote,
} from '../utils/noteStudy'
import {
  blocksHaveContent,
  clearPadDraft,
  cloneNoteBlocks,
  compressNoteImageFile,
  emptyDraftBlocks,
  emptyTextBlock,
  formatNoteClock,
  insertImageAfterText,
  loadPadDraft,
  newNoteId,
  noteBlocks,
  notePreview,
  noteThumb,
  noteTitle,
  parseNoteTime,
  prefixTextareaLine,
  savePadDraft,
  wrapTextareaSelection,
  type VideoNoteBlock,
  type VideoNoteEntry,
  type VideoNoteImage,
} from '../utils/videoNotes'
import { youtubeWatchUrl } from '../utils/videoLibrary'
import { NoteBlocksRead, NoteRichText } from './NoteRichText'
import { NotePadCoverMode } from './NotePadCoverMode'
import { NoteShotInk } from './NoteShotInk'
import { TopicPicker } from './TopicPicker'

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
  /** Default syllabus links from the library video */
  defaultTopicIds?: string[]
  onEnsureLibrary: () => Promise<{ id: string }>
  onAdd: (input: {
    videoId: string
    section: string
    libraryVideoId?: string
    timestampSec?: number
    blocks: VideoNoteBlock[]
    topicIds?: string[]
    fontPreset?: NoteFontPreset
  }) => Promise<VideoNoteEntry>
  onUpdate: (
    id: string,
    patch: {
      blocks: VideoNoteBlock[]
      timestampSec?: number
      section?: string
      topicIds?: string[]
      fontPreset?: NoteFontPreset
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
  defaultTopicIds,
  onEnsureLibrary,
  onAdd,
  onUpdate,
  onRemove,
}: Props) {
  const { addQuestions } = useQuestionBank()
  const [blocks, setBlocks] = useState<VideoNoteBlock[]>(() => emptyDraftBlocks())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [timeDraft, setTimeDraft] = useState('')
  const [topicIds, setTopicIds] = useState<string[]>(() => defaultTopicIds ?? [])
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
  const [topicsOpen, setTopicsOpen] = useState(false)
  const [hydrated, setHydrated] = useState(false)
  const [focusMode, setFocusMode] = useState(() => loadFocusMode())
  const [readerMode, setReaderMode] = useState(() => loadReaderMode())
  const [paperTheme, setPaperTheme] = useState<NotePaperTheme>(() =>
    loadPaperTheme(),
  )
  const [typeScale, setTypeScale] = useState(() => loadTypeScale())
  const [slashMenu, setSlashMenu] = useState<SlashMenu | null>(null)
  const [selBubble, setSelBubble] = useState<SelBubble | null>(null)
  const [coverOpen, setCoverOpen] = useState(false)
  const [dismissCoach, setDismissCoach] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [outlineOpen, setOutlineOpen] = useState(false)
  const [styleOpen, setStyleOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const textRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map())
  const paperRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const blurTimerRef = useRef<number | null>(null)

  const videoNotes = useMemo(
    () => [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [notes],
  )

  const firstTextId = blocks.find((b) => b.type === 'text')?.id
  const hasContent = blocksHaveContent(blocks)
  const contentSig = useMemo(
    () =>
      JSON.stringify({
        blocks,
        topicIds,
        fontPreset,
        timeDraft,
      }),
    [blocks, topicIds, fontPreset, timeDraft],
  )
  const [lastSavedSig, setLastSavedSig] = useState('')
  const unsaved = hasContent && contentSig !== lastSavedSig
  const busyRef = useRef(false)
  const unsavedRef = useRef(unsaved)
  unsavedRef.current = unsaved
  const saveStatus = unsaved
    ? 'Unsaved'
    : savedAtMs != null || editingId
      ? 'Saved'
      : 'New note'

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
      if ((e.metaKey || e.ctrlKey) && e.key === '.') {
        e.preventDefault()
        setFocusMode((v) => {
          const next = !v
          saveFocusMode(next)
          return next
        })
      }
      if (e.key === 'Escape') {
        setSlashMenu(null)
        setSelBubble(null)
        setStyleOpen(false)
        if (coverOpen) setCoverOpen(false)
        if (readerMode) {
          setReaderMode(false)
          saveReaderMode(false)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [coverOpen, readerMode])

  const autoSize = (el: HTMLTextAreaElement) => {
    el.style.height = 'auto'
    const min = el.classList.contains('title') ? 44 : 64
    el.style.height = `${Math.max(min, el.scrollHeight)}px`
  }

  const resetDraft = useCallback(
    (opts?: { focus?: boolean }) => {
      const fresh = emptyDraftBlocks()
      const time =
        timestampSec != null ? formatNoteClock(timestampSec) : ''
      const topics = defaultTopicIds?.length ? [...defaultTopicIds] : []
      setBlocks(fresh)
      setEditingId(null)
      setTopicIds(topics)
      setActiveTextId(fresh[0]?.id ?? null)
      if (opts?.focus !== false) setFocusTextId(fresh[0]?.id ?? null)
      setTimeDraft(time)
      setLastSavedSig(
        JSON.stringify({
          blocks: fresh,
          topicIds: topics,
          fontPreset,
          timeDraft: time,
        }),
      )
      clearPadDraft(videoId)
    },
    [timestampSec, videoId, defaultTopicIds, fontPreset],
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
      setBlocks(copy)
      setEditingId(note.id)
      setTopicIds(topics)
      if (note.fontPreset) setFontPreset(note.fontPreset)
      setTimeDraft(time)
      setLastSavedSig(
        JSON.stringify({
          blocks: copy,
          topicIds: topics,
          fontPreset: preset,
          timeDraft: time,
        }),
      )
      const first = copy.find((b) => b.type === 'text')
      setActiveTextId(first?.id ?? null)
      setFocusTextId(first?.id ?? null)
      setSavedAtMs(Date.now())
      rememberContinue(note)
      if (!opts?.silent) flash('Opened')
    },
    [flash, defaultTopicIds, fontPreset, rememberContinue],
  )

  // Hydrate draft / continue last note once per video
  useEffect(() => {
    setHydrated(false)
    setSheetOpen(false)
    const draft = loadPadDraft(videoId)
    if (draft && (blocksHaveContent(draft.blocks) || draft.editingId)) {
      setBlocks(
        draft.blocks?.length ? draft.blocks : emptyDraftBlocks(),
      )
      setEditingId(draft.editingId)
      setTimeDraft(
        draft.timeDraft ||
          (timestampSec != null ? formatNoteClock(timestampSec) : ''),
      )
      const first = draft.blocks.find((b) => b.type === 'text')
      setActiveTextId(first?.id ?? null)
      setFocusTextId(first?.id ?? null)
      setHydrated(true)
      return
    }
    const fresh = emptyDraftBlocks()
    setBlocks(fresh)
    setEditingId(null)
    setTopicIds(defaultTopicIds?.length ? [...defaultTopicIds] : [])
    setActiveTextId(fresh[0]?.id ?? null)
    setFocusTextId(fresh[0]?.id ?? null)
    setTimeDraft(
      timestampSec != null ? formatNoteClock(timestampSec) : '',
    )
    setHydrated(true)
  }, [videoId, timestampSec, defaultTopicIds])

  // After notes load, if blank canvas, open newest note for studying continuity
  useEffect(() => {
    if (!hydrated || !ready) return
    if (editingId || blocksHaveContent(blocks)) return
    if (videoNotes[0]) loadNote(videoNotes[0], { silent: true })
  }, [hydrated, ready, videoNotes, editingId, blocks, loadNote])

  // Persist working draft
  useEffect(() => {
    if (!hydrated) return
    const t = window.setTimeout(() => {
      savePadDraft(videoId, { editingId, blocks, timeDraft })
    }, 280)
    return () => window.clearTimeout(t)
  }, [videoId, editingId, blocks, timeDraft, hydrated])

  useEffect(() => {
    if (!focusTextId) return
    const id = focusTextId
    const t = window.requestAnimationFrame(() => {
      const el = textRefs.current.get(id)
      if (el) {
        el.focus()
        const len = el.value.length
        el.setSelectionRange(len, len)
        autoSize(el)
      }
    })
    setFocusTextId(null)
    return () => window.cancelAnimationFrame(t)
  }, [focusTextId, blocks])

  useEffect(() => {
    if (!sheetOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSheetOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sheetOpen])

  const setText = (id: string, text: string) => {
    setBlocks((prev) =>
      prev.map((b) => (b.id === id && b.type === 'text' ? { ...b, text } : b)),
    )
  }

  const removeBlock = (id: string) => {
    setBlocks((prev) => {
      const next = prev.filter((b) => b.id !== id)
      // Keep a text block under every image for Apple Notes flow
      const ensured: VideoNoteBlock[] = []
      for (let i = 0; i < next.length; i++) {
        const b = next[i]
        ensured.push(b)
        if (
          b.type === 'image' &&
          (i === next.length - 1 || next[i + 1]?.type !== 'text')
        ) {
          ensured.push({ id: newNoteId('blk'), type: 'text', text: '' })
        }
      }
      return ensured.length ? ensured : emptyDraftBlocks()
    })
  }

  const resolvePasteTarget = (): {
    textBlockId: string | null
    caret: number | null
  } => {
    const active = document.activeElement
    if (active instanceof HTMLTextAreaElement) {
      for (const [id, el] of textRefs.current) {
        if (el === active) {
          return {
            textBlockId: id,
            caret: active.selectionStart ?? active.value.length,
          }
        }
      }
    }
    if (activeTextId) {
      const el = textRefs.current.get(activeTextId)
      return {
        textBlockId: activeTextId,
        caret: el?.selectionStart ?? el?.value.length ?? null,
      }
    }
    return {
      textBlockId: firstTextId ?? null,
      caret: null,
    }
  }

  const addFiles = async (
    files: FileList | File[] | null,
    target?: { textBlockId: string | null; caret: number | null },
  ) => {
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
      const where = target ?? resolvePasteTarget()
      let scrollImageId: string | null = null
      setBlocks((prev) => {
        const result = insertImageAfterText(
          prev,
          where.textBlockId,
          next,
          where.caret,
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
    const el = textRefs.current.get(id)
    const textBlock = blocks.find((b) => b.id === id && b.type === 'text')
    const value = textBlock?.type === 'text' ? textBlock.text : ''
    const caret =
      where.caret != null
        ? where.caret
        : el?.selectionStart ?? value.length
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
    const block = blocks.find((b) => b.id === id && b.type === 'text')
    if (!block || block.type !== 'text') return
    const next = autoFormatMarkdown(block.text)
    if (next === block.text) {
      flash('Nothing to format')
      return
    }
    setText(id, next)
    flash('Auto-formatted')
  }

  const onPaste = (e: ClipboardEvent) => {
    const data = e.clipboardData
    if (!data) return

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

  const withActiveTextarea = (apply: (el: HTMLTextAreaElement) => string) => {
    const id =
      activeTextId ||
      firstTextId ||
      blocks.find((b) => b.type === 'text')?.id
    if (!id) return
    const el = textRefs.current.get(id)
    if (!el) {
      setActiveTextId(id)
      setFocusTextId(id)
      return
    }
    setActiveTextId(id)
    setText(id, apply(el))
  }

  const setImage = (blockId: string, image: VideoNoteImage) => {
    setBlocks((prev) =>
      prev.map((b) =>
        b.id === blockId && b.type === 'image' ? { ...b, image } : b,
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
      return noteBlocks(n).some(
        (b) =>
          b.type === 'text' && b.text.toLowerCase().includes(searchLower),
      )
    },
    [searchLower],
  )

  const jumpToOutline = (blockId: string, offset: number) => {
    setReaderMode(false)
    saveReaderMode(false)
    setActiveTextId(blockId)
    setFocusTextId(blockId)
    requestAnimationFrame(() => {
      const el = textRefs.current.get(blockId)
      if (!el) return
      el.focus()
      el.setSelectionRange(offset, offset)
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }

  const resolvedTopicIds = useMemo(() => {
    if (topicIds.length) return topicIds
    return [defaultTopicIdForSection(section)]
  }, [topicIds, section])

  const clozeCount = useMemo(
    () => extractClozesFromBlocks(blocks).length,
    [blocks],
  )

  const save = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!blocksHaveContent(blocks) || busyRef.current) return
      busyRef.current = true
      // Silent/close saves must not flip the UI into busy "…" mode
      if (!opts?.silent) setBusy(true)
      try {
        const row = libraryVideoId
          ? { id: libraryVideoId }
          : await onEnsureLibrary()
        const ts = parseNoteTime(timeDraft) ?? timestampSec
        const tags = topicIds.length ? topicIds : undefined
        let saved: VideoNoteEntry
        if (editingId) {
          saved = await onUpdate(editingId, {
            blocks,
            timestampSec: ts,
            section,
            topicIds: tags,
            fontPreset,
          })
        } else {
          saved = await onAdd({
            videoId,
            section,
            libraryVideoId: row.id,
            timestampSec: ts,
            blocks,
            topicIds: tags,
            fontPreset,
          })
        }
        const nextTopics = saved.topicIds ?? topicIds
        const nextFont = saved.fontPreset ?? fontPreset
        const nextTime =
          saved.timestampSec != null
            ? formatNoteClock(saved.timestampSec)
            : timeDraft
        setEditingId(saved.id)
        if (opts?.silent) {
          // Keep in-memory blocks so caret/scroll/edit mode stay put
          setLastSavedSig(
            JSON.stringify({
              blocks,
              topicIds,
              fontPreset,
              timeDraft,
            }),
          )
        } else {
          const nextBlocks = cloneNoteBlocks(saved)
          setBlocks(nextBlocks)
          setTopicIds(nextTopics)
          if (saved.fontPreset) setFontPreset(saved.fontPreset)
          setLastSavedSig(
            JSON.stringify({
              blocks: nextBlocks,
              topicIds: nextTopics,
              fontPreset: nextFont,
              timeDraft: nextTime,
            }),
          )
        }
        clearPadDraft(videoId)
        setSavedAtMs(Date.now())
        rememberContinue(saved)
        if (!opts?.silent) flash('Saved')
      } catch (e) {
        if (!opts?.silent) {
          flash(e instanceof Error ? e.message : 'Save failed', 2400)
        }
      } finally {
        busyRef.current = false
        if (!opts?.silent) setBusy(false)
      }
    },
    [
      blocks,
      editingId,
      fontPreset,
      libraryVideoId,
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

  // Save when the pad window is closed / hidden (no periodic autosave)
  useEffect(() => {
    if (!hydrated) return
    const persist = () => {
      if (!unsavedRef.current || busyRef.current) return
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
  }, [hydrated])

  const pushClozesToPractice = async (from?: VideoNoteEntry | 'draft') => {
    const sourceBlocks =
      from === 'draft' || !from ? blocks : noteBlocks(from)
    const clozes =
      from === 'draft' || !from
        ? extractClozesFromBlocks(sourceBlocks)
        : extractClozesFromNote(from)
    if (!clozes.length) {
      flash('Highlight answers with ==like this== first', 2200)
      return
    }
    const topicId = resolvedTopicIds[0] ?? defaultTopicIdForSection(section)
    const pool = clozes.map((c) => c.answer)
    try {
      setBusy(true)
      const inputs = clozes.map((c) =>
        clozeToBankInput(c, {
          topicId,
          distractorPool: pool,
          sourceNoteId: typeof from === 'object' ? from.id : editingId ?? undefined,
        }),
      )
      const added = await addQuestions(inputs)
      flash(`Added ${added.length} cloze card${added.length === 1 ? '' : 's'}`)
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not add cards', 2400)
    } finally {
      setBusy(false)
    }
  }

  const bumpType = (delta: number) => {
    setTypeScale((s) => {
      const next = Math.min(1.45, Math.max(0.85, Math.round((s + delta) * 100) / 100))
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

  const menuAnchor = (el: HTMLTextAreaElement) => {
    const rect = el.getBoundingClientRect()
    const canvas = canvasRef.current?.getBoundingClientRect()
    const topBase = canvas ? rect.top - canvas.top : rect.top
    const leftBase = canvas ? rect.left - canvas.left : rect.left
    return {
      top: Math.max(8, topBase + 28),
      left: Math.max(8, leftBase + 12),
    }
  }

  const refreshSlash = (blockId: string, el: HTMLTextAreaElement) => {
    const caret = el.selectionStart ?? 0
    const hit = detectSlashQuery(el.value, caret)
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

  const refreshSelBubble = (blockId: string, el: HTMLTextAreaElement) => {
    if (el.selectionStart === el.selectionEnd) {
      setSelBubble(null)
      return
    }
    const rect = el.getBoundingClientRect()
    const canvas = canvasRef.current?.getBoundingClientRect()
    const top = (canvas ? rect.top - canvas.top : 0) - 4
    const left =
      (canvas ? rect.left - canvas.left : 0) + Math.min(rect.width * 0.35, 160)
    setSelBubble({
      top: Math.max(4, top),
      left: Math.max(8, left),
      blockId,
    })
    setSlashMenu(null)
  }

  const applySlash = (cmd: SlashCommand) => {
    if (!slashMenu) return
    const el = textRefs.current.get(slashMenu.blockId)
    if (!el) return
    const value = el.value
    const without = value.slice(0, slashMenu.from) + value.slice(slashMenu.to)
    const caret = slashMenu.from
    const menu = slashMenu
    setSlashMenu(null)

    const write = (next: string, selectAt = caret) => {
      setText(menu.blockId, next)
      setActiveTextId(menu.blockId)
      requestAnimationFrame(() => {
        const node = textRefs.current.get(menu.blockId)
        if (!node) return
        node.focus()
        node.setSelectionRange(selectAt, selectAt)
        autoSize(node)
      })
    }

    if (cmd.id === 'h' || cmd.id === 'b') {
      const prefix = cmd.id === 'h' ? '# ' : '- '
      const lineStart = without.lastIndexOf('\n', caret - 1) + 1
      write(
        without.slice(0, lineStart) + prefix + without.slice(lineStart),
        caret + prefix.length,
      )
      return
    }
    if (cmd.id === 't') {
      const table = '| Term | Meaning |\n| --- | --- |\n|  |  |'
      const pad = caret > 0 && without[caret - 1] !== '\n' ? '\n' : ''
      write(without.slice(0, caret) + pad + table + '\n' + without.slice(caret))
      return
    }
    if (cmd.id === 'c' || cmd.id === 'bold') {
      const before = cmd.id === 'c' ? '==' : '**'
      const after = before
      write(
        without.slice(0, caret) + before + after + without.slice(caret),
        caret + before.length,
      )
      return
    }
    if (cmd.id === 'time') {
      const stamp = formatNoteClock(
        parseNoteTime(timeDraft) ?? timestampSec ?? 0,
      )
      const token = `▶ ${stamp} `
      write(without.slice(0, caret) + token + without.slice(caret), caret + token.length)
      setTimeDraft(stamp)
    }
  }

  const insertTimestampAtSelection = () => {
    const stamp = formatNoteClock(
      parseNoteTime(timeDraft) ?? timestampSec ?? 0,
    )
    withActiveTextarea((el) => {
      const start = el.selectionStart
      const end = el.selectionEnd
      const value = el.value
      const next =
        value.slice(0, start) + `▶ ${stamp} ` + value.slice(end)
      requestAnimationFrame(() => {
        el.focus()
        const c = start + stamp.length + 3
        el.setSelectionRange(c, c)
      })
      setTimeDraft(stamp)
      return next
    })
    setSelBubble(null)
  }

  const pushSelectionCard = async () => {
    const id = selBubble?.blockId || activeTextId
    if (!id) return
    const el = textRefs.current.get(id)
    if (!el || el.selectionStart === el.selectionEnd) {
      flash('Select text first', 1600)
      return
    }
    const selected = el.value.slice(el.selectionStart, el.selectionEnd).trim()
    if (!selected) return
    const topicId = resolvedTopicIds[0] ?? defaultTopicIdForSection(section)
    const answer =
      selected.length <= 64 ? selected : `${selected.slice(0, 61)}…`
    try {
      setBusy(true)
      await addQuestions([
        clozeToBankInput(
          {
            id: newNoteId('sel'),
            stem: 'From your notes — recall: _____',
            answer,
            sourceLine: selected,
          },
          {
            topicId,
            distractorPool: extractClozesFromBlocks(blocks).map((c) => c.answer),
            sourceNoteId: editingId ?? undefined,
          },
        ),
      ])
      flash('Card → Practice')
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not add card', 2200)
    } finally {
      setBusy(false)
      setSelBubble(null)
    }
  }

  const onEditorKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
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
      withActiveTextarea((el) => wrapTextareaSelection(el, '**', '**'))
      return
    }
    if (meta && e.key.toLowerCase() === 'h') {
      e.preventDefault()
      withActiveTextarea((el) => wrapTextareaSelection(el, '==', '=='))
      return
    }
    if (meta && e.key === 'Enter') {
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

  const filteredVideoNotes = useMemo(
    () => videoNotes.filter(noteMatchesSearch),
    [videoNotes, noteMatchesSearch],
  )

  return (
    <div
      className={`an-pad an-font-${fontPreset} an-paper-${paperTheme}${
        focusMode ? ' an-pad-focus' : ''
      }${readerMode ? ' an-pad-reader' : ''}`}
      style={{
        ['--an-type-scale' as string]: String(
          readerMode ? Math.max(typeScale, 1.15) : typeScale,
        ),
      }}
      onPaste={readerMode ? undefined : onPaste}
    >
      <header className="an-pad-top">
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
        <p className="an-pad-status-chip" title={folderTitle}>
          {status || saveStatus}
        </p>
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
            className={`an-pad-icon-btn${readerMode ? ' on' : ''}`}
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
            className="an-pad-done"
            disabled={busy || !unsaved}
            onClick={() => void save()}
          >
            {busy ? '…' : unsaved ? 'Done' : 'Saved'}
          </button>
        </div>
      </header>

      {styleOpen && !readerMode && (
        <div className="an-pad-style-panel an-pad-hide-focus" role="region" aria-label="Style">
          <div className="an-pad-style-row">
            <button
              type="button"
              className="an-pad-icon-btn"
              title="Smaller text"
              onClick={() => bumpType(-0.05)}
            >
              A−
            </button>
            <button
              type="button"
              className="an-pad-icon-btn"
              title="Larger text"
              onClick={() => bumpType(0.05)}
            >
              A+
            </button>
            <button
              type="button"
              className={`an-pad-icon-btn${focusMode ? ' on' : ''}`}
              title="Focus mode (⌘.)"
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
        {outline.length > 0 && !readerMode && (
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
          <div className={`an-pad-paper an-font-${fontPreset}`} ref={paperRef}>
            {showCoach && !readerMode && (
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
            {readerMode ? (
              <NoteBlocksRead
                blocks={blocks}
                className="an-blocks-read an-pad-reader-body"
              />
            ) : (
              blocks.map((b) =>
                b.type === 'text' ? (
                  <div
                    key={b.id}
                    className="an-pad-edit-wrap"
                    data-block-id={b.id}
                  >
                    <textarea
                      ref={(el) => {
                        if (el) {
                          textRefs.current.set(b.id, el)
                          autoSize(el)
                        } else textRefs.current.delete(b.id)
                      }}
                      className={`an-pad-text${
                        b.id === firstTextId ? ' title' : ''
                      }${
                        searchLower &&
                        b.text.toLowerCase().includes(searchLower)
                          ? ' an-pad-text-hit'
                          : ''
                      }`}
                      value={b.text}
                      placeholder={
                        b.id === firstTextId
                          ? 'Title'
                          : 'Notes under this screenshot…'
                      }
                      rows={b.id === firstTextId ? 1 : 3}
                      spellCheck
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
                      onKeyDown={onEditorKeyDown}
                      onKeyUp={(e) => {
                        refreshSlash(b.id, e.currentTarget)
                        refreshSelBubble(b.id, e.currentTarget)
                      }}
                      onSelect={(e) =>
                        refreshSelBubble(b.id, e.currentTarget)
                      }
                      onClick={(e) =>
                        refreshSelBubble(b.id, e.currentTarget)
                      }
                      onChange={(e) => {
                        setText(b.id, e.target.value)
                        autoSize(e.target)
                        refreshSlash(b.id, e.target)
                        if (hasContent || e.target.value.trim())
                          setDismissCoach(true)
                      }}
                    />
                    {activeTextId !== b.id &&
                      b.text.trim() &&
                      noteHasMarkdown(b.text) && (
                        <div className="an-pad-live-preview" aria-hidden>
                          <span className="an-pad-live-label">Preview</span>
                          <NoteRichText
                            text={b.text}
                            className="an-rich an-pad-live-rich"
                          />
                        </div>
                      )}
                  </div>
                ) : (
                  <figure
                    key={b.id}
                    className="an-pad-shot"
                    data-block-id={b.id}
                  >
                    <NoteShotInk
                      image={b.image}
                      onChange={(img) => setImage(b.id, img)}
                    />
                    <button
                      type="button"
                      className="an-pad-shot-x"
                      onClick={() => removeBlock(b.id)}
                      title="Remove screenshot"
                    >
                      ×
                    </button>
                  </figure>
                ),
              )
            )}

            <div className="an-pad-meta an-pad-hide-reader">
              <button
                type="button"
                className="an-pad-meta-toggle"
                onClick={() => setTopicsOpen((v) => !v)}
              >
                {topicsOpen ? 'Hide topics' : 'Syllabus topics'}
                {topicIds.length > 0 ? ` · ${topicIds.length}` : ''}
              </button>
              {topicIds.length > 0 && !topicsOpen && (
                <div className="an-pad-topic-chips">
                  {topicIds.map((id) => (
                    <span key={id} className="an-pad-chip">
                      {TOPICS.find((t) => t.id === id)?.title ?? id}
                    </span>
                  ))}
                </div>
              )}
              {topicsOpen && (
                <TopicPicker
                  compact
                  max={4}
                  value={topicIds}
                  onChange={setTopicIds}
                  label="Link to syllabus (for practice + filters)"
                />
              )}
              <div className="an-pad-meta-actions">
                <button
                  type="button"
                  className="an-pad-cloze-btn"
                  disabled={busy || clozeCount === 0}
                  onClick={() => void pushClozesToPractice('draft')}
                  title="Wrap answers in ==like this== then send to Practice"
                >
                  {clozeCount
                    ? `Add ${clozeCount} cloze → Practice`
                    : 'Cloze → Practice'}
                </button>
                {clozeCount > 0 && (
                  <Link
                    className="an-pad-practice-link"
                    to={`/practice?topic=${encodeURIComponent(resolvedTopicIds[0] ?? '')}`}
                  >
                    Open practice
                  </Link>
                )}
              </div>
              <p className="an-pad-tip-line an-pad-hide-focus">
                Aa opens font & paper · ⌂ reader · →/_ on screenshots
              </p>
            </div>
          </div>
        </div>

        {slashMenu && !readerMode && (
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

        {selBubble && !readerMode && (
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
                withActiveTextarea((el) =>
                  wrapTextareaSelection(el, '**', '**'),
                )
                setSelBubble(null)
              }}
            >
              Bold
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                withActiveTextarea((el) =>
                  wrapTextareaSelection(el, '==', '=='),
                )
                setSelBubble(null)
              }}
            >
              Cloze
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                void pushSelectionCard()
              }}
            >
              Card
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

        <div
          className="an-pad-float-bar an-pad-hide-focus an-pad-hide-reader"
          role="toolbar"
          aria-label="Format"
        >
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
            title="Bold (⌘B)"
            onClick={() =>
              withActiveTextarea((el) => wrapTextareaSelection(el, '**', '**'))
            }
          >
            <strong>B</strong>
          </button>
          <button
            type="button"
            title="Bullet list"
            onClick={() =>
              withActiveTextarea((el) => prefixTextareaLine(el, '- '))
            }
          >
            ≡
          </button>
          <button
            type="button"
            title="Highlight / cloze answer (⌘H)"
            onClick={() =>
              withActiveTextarea((el) => wrapTextareaSelection(el, '==', '=='))
            }
          >
            <span className="an-pad-hl-ico">A</span>
          </button>
          <span className="an-pad-float-sep" />
          <input
            type="text"
            value={timeDraft}
            onChange={(e) => setTimeDraft(e.target.value)}
            placeholder="0:00"
            aria-label="Timestamp"
            className="an-pad-time"
          />
          <button
            type="button"
            className="an-pad-photo"
            title="Add screenshot"
            onClick={() => fileRef.current?.click()}
          >
            ▣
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
        </div>
      </div>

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
                    <button
                      type="button"
                      className="an-pad-cover-launch"
                      onClick={() => {
                        setSheetOpen(false)
                        setCoverOpen(true)
                      }}
                    >
                      Cover mode — full screen
                    </button>
                    <label className="an-pad-tape-toggle">
                      <input
                        type="checkbox"
                        checked={tapeOn}
                        onChange={(e) => setTapeOn(e.target.checked)}
                      />
                      Cover highlights (tap to reveal)
                    </label>
                    <p className="an-pad-tip-line">
                      Yellow / dotted spans are answers — tap to uncover.
                    </p>
                  </div>
                  {filteredVideoNotes.map((n) => {
                    const nClozes = extractClozesFromNote(n).length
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
                            {nClozes > 0 && (
                              <button
                                type="button"
                                className="an-pad-cloze-mini"
                                disabled={busy}
                                onClick={() => void pushClozesToPractice(n)}
                              >
                                +{nClozes} practice
                              </button>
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
          notes={videoNotes}
          onClose={() => setCoverOpen(false)}
        />
      )}
    </div>
  )
}
