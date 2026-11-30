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
import { NoteBlocksRead } from './NoteRichText'
import { TopicPicker } from './TopicPicker'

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
  const [activeTextId, setActiveTextId] = useState<string | null>(null)
  const [focusTextId, setFocusTextId] = useState<string | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [sheetTab, setSheetTab] = useState<SheetTab>('list')
  const [tapeOn, setTapeOn] = useState(true)
  const [topicsOpen, setTopicsOpen] = useState(false)
  const [hydrated, setHydrated] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const textRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map())
  const paperRef = useRef<HTMLDivElement>(null)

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

  const flash = useCallback((msg: string, ms = 1600) => {
    setStatus(msg)
    window.setTimeout(() => setStatus(''), ms)
  }, [])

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
      if (!opts?.silent) flash('Opened')
    },
    [flash, defaultTopicIds, fontPreset],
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
    const el = textRefs.current.get(focusTextId)
    if (el) {
      el.focus()
      const len = el.value.length
      el.setSelectionRange(len, len)
      autoSize(el)
    }
    setFocusTextId(null)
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
    if (!el) return
    setActiveTextId(id)
    setText(id, apply(el))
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
      setBusy(true)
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
        // Stay on the note (Apple Notes) — don't wipe the paper
        const nextBlocks = cloneNoteBlocks(saved)
        const nextTopics = saved.topicIds ?? []
        const nextFont = saved.fontPreset ?? fontPreset
        const nextTime =
          saved.timestampSec != null
            ? formatNoteClock(saved.timestampSec)
            : timeDraft
        setEditingId(saved.id)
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
        clearPadDraft(videoId)
        flash(opts?.silent ? 'Auto-saved' : 'Saved')
      } catch (e) {
        flash(e instanceof Error ? e.message : 'Save failed', 2400)
      } finally {
        busyRef.current = false
        setBusy(false)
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
    ],
  )

  // Persist to IndexedDB every 10s while there are unsaved edits
  useEffect(() => {
    if (!hydrated) return
    const id = window.setInterval(() => {
      if (!unsavedRef.current || busyRef.current) return
      void save({ silent: true })
    }, 10_000)
    return () => window.clearInterval(id)
  }, [hydrated, save])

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

  const onEditorKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    const meta = e.metaKey || e.ctrlKey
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

  return (
    <div className={`an-pad an-font-${fontPreset}`} onPaste={onPaste}>
      <header className="an-pad-top">
        <button
          type="button"
          className="an-pad-back"
          onClick={() => {
            setSheetTab('list')
            setSheetOpen(true)
          }}
        >
          ‹ Notes
          {videoNotes.length > 0 ? (
            <span className="an-pad-count">{videoNotes.length}</span>
          ) : null}
        </button>
        <div className="an-pad-folder">
          <strong title={folderTitle}>{folderTitle}</strong>
          <em>
            {section}
            {status ? ` · ${status}` : editingId ? ' · Editing' : ' · New note'}
          </em>
        </div>
        <div className="an-pad-top-actions">
          <button
            type="button"
            className="an-pad-icon-btn"
            title="Auto-format headings, lists, tables"
            onClick={() => runAutoFormat()}
          >
            ¶
          </button>
          <button
            type="button"
            className="an-pad-icon-btn"
            title="New note"
            onClick={() => resetDraft()}
          >
            ✎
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

      <div className="an-pad-font-bar" role="group" aria-label="Font style">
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

      <div className="an-pad-canvas-wrap">
        <div className="an-pad-canvas" aria-label="Note">
          <div className={`an-pad-paper an-font-${fontPreset}`} ref={paperRef}>
            {blocks.map((b) =>
              b.type === 'text' ? (
                <textarea
                  key={b.id}
                  ref={(el) => {
                    if (el) {
                      textRefs.current.set(b.id, el)
                      autoSize(el)
                    } else textRefs.current.delete(b.id)
                  }}
                  className={`an-pad-text${
                    b.id === firstTextId ? ' title' : ''
                  }`}
                  value={b.text}
                  placeholder={
                    b.id === firstTextId
                      ? 'Title'
                      : 'Notes under this screenshot…'
                  }
                  rows={b.id === firstTextId ? 1 : 3}
                  spellCheck
                  onFocus={() => setActiveTextId(b.id)}
                  onKeyDown={onEditorKeyDown}
                  onChange={(e) => {
                    setText(b.id, e.target.value)
                    autoSize(e.target)
                  }}
                />
              ) : (
                <figure
                  key={b.id}
                  className="an-pad-shot"
                  data-block-id={b.id}
                >
                  <img src={b.image.dataUrl} alt="" />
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
            )}

            <div className="an-pad-meta">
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
              <p className="an-pad-tip-line">
                Auto-saves every 10s. Paste keeps tables/lists; ¶ formats
                headings. Highlight with ▮ (`==answer==`) for Study tape /
                cloze → Practice.
              </p>
            </div>
          </div>
        </div>

        <div className="an-pad-float-bar" role="toolbar" aria-label="Format">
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

            <div className="an-pad-sheet-scroll">
              {!ready ? (
                <p className="an-pad-hint">Loading…</p>
              ) : videoNotes.length === 0 ? (
                <p className="an-pad-hint">
                  No notes yet. Type on the paper, paste screenshots under the
                  text they belong to, then tap Done.
                </p>
              ) : sheetTab === 'list' ? (
                <ul className="an-pad-list">
                  {videoNotes.map((n) => {
                    const thumb = noteThumb(n)
                    const preview = notePreview(n)
                    return (
                      <li key={n.id}>
                        <button
                          type="button"
                          className={`an-pad-list-row${
                            editingId === n.id ? ' active' : ''
                          }`}
                          onClick={() => {
                            loadNote(n)
                            setSheetOpen(false)
                          }}
                        >
                          <div className="an-pad-list-copy">
                            <strong>{noteTitle(n)}</strong>
                            <span>
                              {new Date(n.updatedAt).toLocaleString(undefined, {
                                month: 'short',
                                day: 'numeric',
                              })}
                              {n.timestampSec != null
                                ? ` · ${formatNoteClock(n.timestampSec)}`
                                : ''}
                              {n.topicIds?.[0]
                                ? ` · ${
                                    TOPICS.find((t) => t.id === n.topicIds![0])
                                      ?.title ?? ''
                                  }`
                                : ''}
                              {preview ? ` — ${preview}` : ''}
                            </span>
                          </div>
                          {thumb ? <img src={thumb} alt="" /> : null}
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
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <div className="an-pad-study-feed">
                  <div className="an-pad-study-tools">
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
                  {videoNotes.map((n) => {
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
    </div>
  )
}
