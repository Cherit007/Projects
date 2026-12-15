/** Rich YouTube study notes (text + screenshots), keyed by YouTube video id. */

/** Free-floating notes (not tied to a YouTube video). */
export const STANDALONE_NOTE_VIDEO_ID = '_standalone'

/** Bump when additive knowledge fields land; readers normalize older rows. */
export const NOTE_SCHEMA_VERSION = 3

export type NoteKind =
  | 'blank'
  | 'concept'
  | 'formula'
  | 'revision'
  | 'mistake'
  | 'current-affairs'

/** SM-2 card stored on the note (reuses Prep lab math, not a second engine). */
export type NoteRevisionState = {
  due: string
  interval: number
  ease: number
  reps: number
}

export type NoteSourceRef =
  | {
      type: 'youtube'
      videoId: string
      title?: string
      timestampSec?: number
    }
  | {
      type: 'pdf'
      docId: string
      name?: string
      page?: number
    }

export type NoteRecallAttempt = {
  id: string
  at: string
  mode: string
  result: 'remembered' | 'partial' | 'forgot'
  note?: string
}

/** Simple ink on a screenshot (normalized 0–1 coordinates). */
export type NoteInkStroke = {
  id: string
  kind: 'arrow' | 'underline'
  x1: number
  y1: number
  x2: number
  y2: number
}

export type VideoNoteImage = {
  id: string
  /** Compressed JPEG data URL (local / after cloud hydrate) */
  dataUrl: string
  createdAt: string
  /** Optional arrow / underline markup */
  ink?: NoteInkStroke[]
  /** Caption / description under the shot */
  caption?: string
  /** Firebase Storage path when synced across devices */
  storagePath?: string
}

/** Self-check Q&A card interleaved like a screenshot. */
export type NoteQaPayload = {
  /** Question text (optional if questionImage is set) */
  question: string
  /** Answer text (optional if answerImage is set) */
  answer: string
  /** Optional short hint / explanation under the answer */
  description?: string
  /** Question as image (whiteboard snip / photo) — text optional when set */
  questionImage?: VideoNoteImage
  /** Answer as image — text optional when set */
  answerImage?: VideoNoteImage
}

export function qaHasQuestion(qa: NoteQaPayload): boolean {
  return Boolean(qa.question.trim() || qa.questionImage?.dataUrl || qa.questionImage?.storagePath)
}

export function qaHasAnswer(qa: NoteQaPayload): boolean {
  return Boolean(qa.answer.trim() || qa.answerImage?.dataUrl || qa.answerImage?.storagePath)
}

export function qaIsComplete(qa: NoteQaPayload): boolean {
  return qaHasQuestion(qa) && qaHasAnswer(qa)
}

/** Interleaved Apple Notes–style blocks: text, then pic, then notes under it… */
export type VideoNoteBlock =
  | {
      id: string
      type: 'text'
      /** Markdown export / search / cloud text */
      text: string
      /**
       * Exact contentEditable HTML when known — preferred on reload so
       * Enter/line breaks survive lossy markdown roundtrips.
       */
      html?: string
    }
  | {
      id: string
      type: 'image'
      image: VideoNoteImage
      /** Compact strip so surrounding notes stay visible */
      collapsed?: boolean
    }
  | {
      id: string
      type: 'qa'
      qa: NoteQaPayload
    }

export type VideoNoteEntry = {
  id: string
  /** YouTube 11-char id — or STANDALONE_NOTE_VIDEO_ID for free notes */
  videoId: string
  /** ExamPulse library row when known */
  libraryVideoId?: string
  /** Canonical section for rollups */
  section: string
  body: string
  /** Optional clip time in seconds */
  timestampSec?: number
  images: VideoNoteImage[]
  /** Preferred document shape; body/images kept for older readers */
  blocks?: VideoNoteBlock[]
  /** Syllabus topic ids (same ids as VideoEntry.topicIds / qbank) */
  topicIds?: string[]
  /** Pad typography preset */
  fontPreset?: 'clean' | 'classic' | 'hand' | 'mixed'
  createdAt: string
  updatedAt: string
  /** Knowledge-system fields (optional — older notes omit them) */
  schemaVersion?: number
  kind?: NoteKind
  starred?: boolean
  /** Pin to top of Notes Studio dashboard */
  pinned?: boolean
  /** Free-form labels (Phase 1+; empty on older notes) */
  tags?: string[]
  archived?: boolean
  trashedAt?: string | null
  lastViewedAt?: string
  /** Explicit title; otherwise derived from first text line */
  titleOverride?: string
  /** Optional notebook (standalone notes work without one) */
  notebookId?: string | null
  /** Optional chapter within a notebook */
  chapterId?: string | null
  /** Manual related-note links */
  linkedNoteIds?: string[]
  sourceRefs?: NoteSourceRef[]
  revision?: NoteRevisionState
  recallHistory?: NoteRecallAttempt[]
  /** Lightweight study session stamps (ISO) */
  studySessions?: string[]
  /** Textbook-style margin: mnemonic + translation cards */
  marginNotes?: {
    mnemonic?: string
    meaning?: string
    meaningLabel?: string
  }
}

/** Fill defaults so old IndexedDB rows keep working. */
export function normalizeVideoNote(raw: VideoNoteEntry): VideoNoteEntry {
  return {
    ...raw,
    videoId: raw.videoId || STANDALONE_NOTE_VIDEO_ID,
    section: raw.section || 'Notes',
    body: raw.body ?? '',
    images: Array.isArray(raw.images) ? raw.images : [],
    schemaVersion: raw.schemaVersion ?? 1,
    kind: raw.kind ?? 'blank',
    starred: !!raw.starred,
    pinned: !!raw.pinned,
    tags: Array.isArray(raw.tags)
      ? raw.tags.map((t) => String(t).trim()).filter(Boolean)
      : [],
    archived: !!raw.archived,
    trashedAt: raw.trashedAt ?? null,
    linkedNoteIds: Array.isArray(raw.linkedNoteIds)
      ? raw.linkedNoteIds.filter(Boolean)
      : [],
    sourceRefs: Array.isArray(raw.sourceRefs) ? raw.sourceRefs : [],
    recallHistory: Array.isArray(raw.recallHistory) ? raw.recallHistory : [],
    notebookId: raw.notebookId ?? null,
    chapterId: raw.chapterId ?? null,
    studySessions: Array.isArray(raw.studySessions) ? raw.studySessions : [],
  }
}

export function isStandaloneNote(note: VideoNoteEntry): boolean {
  return (
    !note.videoId ||
    note.videoId === STANDALONE_NOTE_VIDEO_ID ||
    note.videoId === '_note'
  )
}

export function newNoteId(prefix = 'vn'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`
}

export function emptyTextBlock(text = ''): VideoNoteBlock {
  return { id: newNoteId('blk'), type: 'text', text }
}

export function imageBlock(image: VideoNoteImage): VideoNoteBlock {
  return { id: newNoteId('blk'), type: 'image', image }
}

export function qaBlock(qa: NoteQaPayload): VideoNoteBlock {
  return {
    id: newNoteId('blk'),
    type: 'qa',
    qa: {
      question: qa.question.trim(),
      answer: qa.answer.trim(),
      description: qa.description?.trim() || undefined,
      ...(qa.questionImage ? { questionImage: { ...qa.questionImage } } : {}),
      ...(qa.answerImage ? { answerImage: { ...qa.answerImage } } : {}),
    },
  }
}

/** Fresh draft: one empty text block ready to type. */
export function emptyDraftBlocks(): VideoNoteBlock[] {
  return [emptyTextBlock()]
}

/** Drop the old blank-note seed (`# Untitled` + blank lines) that left tall gaps. */
export function stripLegacyUntitledSeed(
  blocks: VideoNoteBlock[],
): VideoNoteBlock[] {
  if (!blocks.length) return blocks
  const first = blocks[0]
  if (first?.type !== 'text') return blocks
  const t = first.text.replace(/\r\n/g, '\n').trim()
  if (t !== '# Untitled' && t !== 'Untitled') return blocks
  return [{ ...first, text: '', html: undefined }, ...blocks.slice(1)]
}

/** Resolve blocks for display/edit; migrates legacy body + trailing images. */
export function noteBlocks(note: VideoNoteEntry): VideoNoteBlock[] {
  if (note.blocks && note.blocks.length > 0) {
    return stripLegacyUntitledSeed(note.blocks)
  }
  const out: VideoNoteBlock[] = []
  if (note.body.trim()) out.push(emptyTextBlock(note.body))
  for (const image of note.images) {
    out.push(imageBlock(image))
  }
  const resolved = out.length ? out : emptyDraftBlocks()
  return stripLegacyUntitledSeed(resolved)
}

export function blocksToBody(blocks: VideoNoteBlock[]): string {
  return blocks
    .filter((b): b is Extract<VideoNoteBlock, { type: 'text' }> => b.type === 'text')
    .map((b) => b.text)
    .join('\n\n')
    .trim()
}

export function blocksToImages(blocks: VideoNoteBlock[]): VideoNoteImage[] {
  const out: VideoNoteImage[] = []
  const seen = new Set<string>()
  for (const b of blocks) {
    if (b.type === 'image' && b.image?.id && !seen.has(b.image.id)) {
      seen.add(b.image.id)
      out.push(b.image)
    }
    if (b.type === 'qa') {
      for (const img of [b.qa.questionImage, b.qa.answerImage]) {
        if (img?.id && !seen.has(img.id)) {
          seen.add(img.id)
          out.push(img)
        }
      }
    }
  }
  return out
}

export function noteTitle(note: VideoNoteEntry): string {
  if (note.titleOverride?.trim()) return note.titleOverride.trim().slice(0, 72)
  const first = noteBlocks(note).find(
    (b) => b.type === 'text' && b.text.trim(),
  )
  if (first && first.type === 'text') {
    const line = first.text
      .trim()
      .split('\n')[0]
      ?.replace(/^#\s+/, '')
      .replace(/\*\*/g, '')
      .replace(/==([^=]+)==/g, '$1')
      .slice(0, 72)
    if (line) return line
  }
  if (note.images.length || noteBlocks(note).some((b) => b.type === 'image')) {
    return 'Photo note'
  }
  if (noteBlocks(note).some((b) => b.type === 'qa')) return 'Q&A note'
  return 'Untitled'
}

export function blocksHaveContent(blocks: VideoNoteBlock[]): boolean {
  return blocks.some((b) => {
    if (b.type === 'image') return true
    if (b.type === 'qa') return qaIsComplete(b.qa)
    return b.text.trim().length > 0
  })
}

/** True when a text block has no visible content (ignores empty HTML shells). */
export function isBlankTextBlock(b: VideoNoteBlock): boolean {
  if (b.type !== 'text') return false
  const plain = b.text
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00a0/g, ' ')
    .trim()
  if (plain) return false
  if (!b.html?.trim()) return true
  const stripped = b.html
    .replace(/<br\s*\/?>/gi, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, '')
  return !stripped
}

/**
 * Drop blank text that sits immediately before an image/Q&A (tall empty gap),
 * collapse consecutive blank texts, and keep one notes field after each
 * media *run* (not between stacked shots — that was the white band above
 * the next image).
 */
export function compactNoteBlocks(blocks: VideoNoteBlock[]): VideoNoteBlock[] {
  const stripped: VideoNoteBlock[] = []
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]!
    const next = blocks[i + 1]
    // Keep the leading title shell even when blank; only drop mid-note
    // empty gaps that sit immediately above a shot/Q&A card.
    if (
      i > 0 &&
      isBlankTextBlock(b) &&
      (next?.type === 'image' || next?.type === 'qa')
    ) {
      continue
    }
    stripped.push(b)
  }

  const ensured: VideoNoteBlock[] = []
  for (let i = 0; i < stripped.length; i++) {
    const b = stripped[i]!
    ensured.push(b)
    if (b.type !== 'image' && b.type !== 'qa') continue
    const next = stripped[i + 1]
    // Stacked screenshots/cards: no empty editor between them
    if (next?.type === 'image' || next?.type === 'qa') continue
    // Already has a notes field under this shot
    if (next?.type === 'text') continue
    ensured.push(emptyTextBlock())
  }

  const collapsed: VideoNoteBlock[] = []
  for (const b of ensured) {
    const prev = collapsed[collapsed.length - 1]
    if (isBlankTextBlock(b) && prev && isBlankTextBlock(prev)) {
      continue
    }
    collapsed.push(b)
  }
  return collapsed.length ? collapsed : emptyDraftBlocks()
}

/**
 * Reorder an image or Q&A block to `insertIndex` in the block list
 * (0 = top). Text blocks are not moved. `compactNoteBlocks` keeps a
 * notes field under every shot/card afterward.
 */
export function moveMediaBlockToIndex(
  blocks: VideoNoteBlock[],
  blockId: string,
  insertIndex: number,
): VideoNoteBlock[] {
  const from = blocks.findIndex((b) => b.id === blockId)
  if (from < 0) return blocks
  const block = blocks[from]!
  if (block.type === 'text') return blocks
  const without = blocks.filter((b) => b.id !== blockId)
  let idx = insertIndex
  if (from < insertIndex) idx -= 1
  idx = Math.max(0, Math.min(without.length, idx))
  // Keep the leading title text block above media (avoids a big empty title gap mid-note)
  if (without[0]?.type === 'text') idx = Math.max(1, idx)
  if (idx === from) return blocks
  return compactNoteBlocks([
    ...without.slice(0, idx),
    block,
    ...without.slice(idx),
  ])
}

/**
 * Insert screenshot(s) at the caret inside a text block (Apple Notes paste).
 * Splits that text: before stays above the pic, after moves under it.
 *
 * Prefer `split` from the live contentEditable (markdown before/after caret).
 * A plain `caret` index is only a fallback and must not be treated as a
 * markdown offset when the editor is rich-text.
 * If both are omitted, inserts after the whole active text block.
 *
 * Blank `before` text is omitted so we never leave an empty editor above the
 * image (those render at 4rem and look like “spaces” before the shot).
 */
export function insertImageAfterText(
  blocks: VideoNoteBlock[],
  textBlockId: string | null,
  images: VideoNoteImage[],
  caret?: number | null,
  split?: { before: string; after: string } | null,
): { blocks: VideoNoteBlock[]; focusTextId: string; imageBlockId: string | null } {
  if (!images.length) {
    return {
      blocks: compactNoteBlocks(blocks),
      focusTextId:
        textBlockId || (blocks.find((b) => b.type === 'text')?.id ?? ''),
      imageBlockId: null,
    }
  }

  const imgBlocks = images.map(imageBlock)
  const idx = textBlockId
    ? blocks.findIndex((b) => b.id === textBlockId)
    : -1

  // No focused text block → append at end with an empty notes field under
  if (idx < 0 || blocks[idx]?.type !== 'text') {
    let end = blocks.length
    while (end > 0) {
      const b = blocks[end - 1]
      if (b?.type === 'text' && !b.text.trim()) end--
      else break
    }
    const under = emptyTextBlock()
    const next = compactNoteBlocks([
      ...blocks.slice(0, end),
      ...imgBlocks,
      under,
    ])
    const focus =
      next.find((b) => b.type === 'text' && b.id === under.id)?.id ??
      [...next].reverse().find((b) => b.type === 'text')?.id ??
      ''
    return {
      blocks: next,
      focusTextId: focus,
      imageBlockId: imgBlocks[0]?.id ?? null,
    }
  }

  const textBlock = blocks[idx] as Extract<VideoNoteBlock, { type: 'text' }>
  let before: string
  let after: string
  if (split) {
    before = split.before.replace(/\s+$/, '')
    after = split.after.replace(/^\s+/, '')
  } else {
    const at =
      caret == null
        ? textBlock.text.length
        : Math.max(0, Math.min(textBlock.text.length, Math.floor(caret)))
    before = textBlock.text.slice(0, at).replace(/\s+$/, '')
    after = textBlock.text.slice(at).replace(/^\s+/, '')
  }
  const under = emptyTextBlock(after)
  // Keep leading title shell; skip other empty heads (tall gap above shots)
  const head: VideoNoteBlock | null = before.trim()
    ? { ...textBlock, text: before }
    : idx === 0
      ? { ...textBlock, text: '', html: undefined }
      : null

  const next = compactNoteBlocks([
    ...blocks.slice(0, idx),
    ...(head ? [head] : []),
    ...imgBlocks,
    under,
    ...blocks.slice(idx + 1),
  ])
  const focus =
    next.find((b) => b.type === 'text' && b.id === under.id)?.id ??
    [...next].reverse().find((b) => b.type === 'text')?.id ??
    ''
  return {
    blocks: next,
    focusTextId: focus,
    imageBlockId: imgBlocks[0]?.id ?? null,
  }
}

/**
 * Insert a Q&A card at the caret (same split rules as screenshots).
 */
export function insertQaAfterText(
  blocks: VideoNoteBlock[],
  textBlockId: string | null,
  qa: NoteQaPayload,
  caret?: number | null,
  split?: { before: string; after: string } | null,
): { blocks: VideoNoteBlock[]; focusTextId: string; qaBlockId: string | null } {
  const card = qaBlock(qa)
  if (card.type !== 'qa' || !qaIsComplete(card.qa)) {
    return {
      blocks: compactNoteBlocks(blocks),
      focusTextId:
        textBlockId || (blocks.find((b) => b.type === 'text')?.id ?? ''),
      qaBlockId: null,
    }
  }

  const idx = textBlockId
    ? blocks.findIndex((b) => b.id === textBlockId)
    : -1

  if (idx < 0 || blocks[idx]?.type !== 'text') {
    let end = blocks.length
    while (end > 0) {
      const b = blocks[end - 1]
      if (b?.type === 'text' && !b.text.trim()) end--
      else break
    }
    const under = emptyTextBlock()
    const next = compactNoteBlocks([
      ...blocks.slice(0, end),
      card,
      under,
    ])
    const focus =
      next.find((b) => b.type === 'text' && b.id === under.id)?.id ??
      [...next].reverse().find((b) => b.type === 'text')?.id ??
      ''
    return { blocks: next, focusTextId: focus, qaBlockId: card.id }
  }

  const textBlock = blocks[idx] as Extract<VideoNoteBlock, { type: 'text' }>
  let before: string
  let after: string
  if (split) {
    before = split.before.replace(/\s+$/, '')
    after = split.after.replace(/^\s+/, '')
  } else {
    const at =
      caret == null
        ? textBlock.text.length
        : Math.max(0, Math.min(textBlock.text.length, Math.floor(caret)))
    before = textBlock.text.slice(0, at).replace(/\s+$/, '')
    after = textBlock.text.slice(at).replace(/^\s+/, '')
  }
  const under = emptyTextBlock(after)
  // Keep a leading title shell even when the caret split has no "before" text
  const head: VideoNoteBlock | null = before.trim()
    ? { ...textBlock, text: before }
    : idx === 0
      ? { ...textBlock, text: '', html: undefined }
      : null

  const next = compactNoteBlocks([
    ...blocks.slice(0, idx),
    ...(head ? [head] : []),
    card,
    under,
    ...blocks.slice(idx + 1),
  ])
  const focus =
    next.find((b) => b.type === 'text' && b.id === under.id)?.id ??
    [...next].reverse().find((b) => b.type === 'text')?.id ??
    ''
  return { blocks: next, focusTextId: focus, qaBlockId: card.id }
}

/** Wrap selected textarea text, or place marker pair with caret between. */
export function wrapTextareaSelection(
  el: HTMLTextAreaElement,
  before: string,
  after = before,
): string {
  const start = el.selectionStart
  const end = el.selectionEnd
  const value = el.value
  // No selection → open markers and leave caret inside (never invent "text")
  if (start === end) {
    const next = value.slice(0, start) + before + after + value.slice(end)
    const caret = start + before.length
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(caret, caret)
    })
    return next
  }
  const selected = value.slice(start, end)
  // Toggle off if the selection is already wrapped
  if (
    selected.startsWith(before) &&
    selected.endsWith(after) &&
    selected.length >= before.length + after.length
  ) {
    const inner = selected.slice(before.length, selected.length - after.length)
    const next = value.slice(0, start) + inner + value.slice(end)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start, start + inner.length)
    })
    return next
  }
  const next =
    value.slice(0, start) + before + selected + after + value.slice(end)
  requestAnimationFrame(() => {
    el.focus()
    el.setSelectionRange(start, start + before.length + selected.length + after.length)
  })
  return next
}

export function prefixTextareaLine(
  el: HTMLTextAreaElement,
  prefix: string,
): string {
  const start = el.selectionStart
  const value = el.value
  const lineStart = value.lastIndexOf('\n', start - 1) + 1
  const next = value.slice(0, lineStart) + prefix + value.slice(lineStart)
  const caret = start + prefix.length
  requestAnimationFrame(() => {
    el.focus()
    el.setSelectionRange(caret, caret)
  })
  return next
}

export function formatNoteClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
  }
  return `${m}:${String(r).padStart(2, '0')}`
}

export function parseNoteTime(raw: string): number | undefined {
  const t = raw.trim()
  if (!t) return undefined
  if (/^\d+$/.test(t)) return Number(t)
  const m = t.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/)
  if (!m) return undefined
  const h = m[1] ? Number(m[1]) : 0
  return h * 3600 + Number(m[2]) * 60 + Number(m[3])
}

export function notePreview(note: VideoNoteEntry, max = 110): string {
  const texts = noteBlocks(note)
    .filter((b): b is Extract<VideoNoteBlock, { type: 'text' }> => b.type === 'text')
    .map((b) => b.text.trim())
    .filter(Boolean)
  if (texts.length < 2 && texts[0]) {
    const lines = texts[0].split('\n').map((l) => l.trim()).filter(Boolean)
    const rest = lines.slice(1).join(' ')
    return rest.slice(0, max)
  }
  return texts.slice(1).join(' · ').slice(0, max)
}

export function noteThumb(note: VideoNoteEntry): string | null {
  const img = noteBlocks(note).find((b) => b.type === 'image')
  return img && img.type === 'image' ? img.image.dataUrl : null
}

type PadDraft = {
  editingId: string | null
  blocks: VideoNoteBlock[]
  timeDraft: string
  updatedAt: string
  /** Restore caret after expand / reload */
  caretBlockId?: string | null
  caretOffset?: number | null
  /**
   * Same signature the pad uses for unsaved detection. When set and equal to
   * the draft blocks signature, hydrate prefers IndexedDB over this draft.
   */
  alignedSavedSig?: string | null
}

export function padDraftKey(videoId: string): string {
  return `exampulse-pad-draft:${videoId}`
}

export function loadPadDraft(videoId: string): PadDraft | null {
  try {
    const raw = sessionStorage.getItem(padDraftKey(videoId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as PadDraft
    if (!parsed?.blocks?.length) return null
    return parsed
  } catch {
    return null
  }
}

export function savePadDraft(videoId: string, draft: Omit<PadDraft, 'updatedAt'>): void {
  try {
    if (!blocksHaveContent(draft.blocks) && !draft.editingId) {
      sessionStorage.removeItem(padDraftKey(videoId))
      return
    }
    const payload: PadDraft = { ...draft, updatedAt: new Date().toISOString() }
    sessionStorage.setItem(padDraftKey(videoId), JSON.stringify(payload))
  } catch {
    /* quota / private mode */
  }
}

export function clearPadDraft(videoId: string): void {
  try {
    sessionStorage.removeItem(padDraftKey(videoId))
  } catch {
    /* ignore */
  }
}

/** Clone blocks so edits don't mutate IndexedDB objects. */
export function cloneNoteBlocks(note: VideoNoteEntry): VideoNoteBlock[] {
  return compactNoteBlocks(
    noteBlocks(note).map((b) => {
      if (b.type === 'text') {
        return {
          id: b.id,
          type: 'text' as const,
          text: b.text,
          // Keep exact editor HTML so Enter/layout survives reload
          ...(b.html ? { html: b.html } : {}),
        }
      }
      if (b.type === 'qa') {
        return {
          id: b.id,
          type: 'qa' as const,
          qa: {
            question: b.qa.question,
            answer: b.qa.answer,
            ...(b.qa.description ? { description: b.qa.description } : {}),
            ...(b.qa.questionImage
              ? {
                  questionImage: {
                    ...b.qa.questionImage,
                    ink: b.qa.questionImage.ink?.map((s) => ({ ...s })),
                  },
                }
              : {}),
            ...(b.qa.answerImage
              ? {
                  answerImage: {
                    ...b.qa.answerImage,
                    ink: b.qa.answerImage.ink?.map((s) => ({ ...s })),
                  },
                }
              : {}),
          },
        }
      }
      return {
        id: b.id,
        type: 'image' as const,
        collapsed: b.collapsed,
        image: {
          ...b.image,
          storagePath: b.image.storagePath,
          ink: b.image.ink?.map((s) => ({ ...s })),
        },
      }
    }),
  )
}

/** Count structure markers — prefer denser line breaks + rich HTML when tied. */
export function noteFormatScore(blocks: VideoNoteBlock[]): number {
  let score = 0
  for (const b of blocks) {
    if (b.type !== 'text') continue
    const t = b.text
    score += (t.match(/\*\*[^*]+\*\*/g) || []).length * 2
    score += (t.match(/(^|[^*])\*[^*\n]+\*(?!\*)/g) || []).length
    score += (t.match(/<u>.*?<\/u>/gi) || []).length
    score += (t.match(/==[^=]+==/g) || []).length
    score += (t.match(/^#{1,3}\s/gm) || []).length * 2
    score += (t.match(/^[-*•]\s/gm) || []).length
    score += (t.match(/^\d+\.\s/gm) || []).length
    score += (t.match(/\|.+\|/g) || []).length
    score += (t.match(/an-fs-(s|l|xl)/g) || []).length
    // Line breaks / member lists matter more than bold count
    score += (t.match(/\n/g) || []).length * 3
    if (b.html) {
      score += (b.html.match(/<div|<li|<br|<mark/gi) || []).length * 2
    }
  }
  return score
}

/** Resize + JPEG-compress a pasted/uploaded screenshot for IndexedDB. */
export async function compressNoteImage(
  source: Blob | ImageBitmap,
  maxWidth = 1280,
  quality = 0.72,
): Promise<string> {
  const bitmap =
    source instanceof ImageBitmap ? source : await createImageBitmap(source)
  const scale = Math.min(1, maxWidth / Math.max(1, bitmap.width))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new Error('Canvas unavailable')
  }
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', quality)
}

export async function compressNoteImageFile(file: File): Promise<string> {
  return compressNoteImage(file)
}

/** Build absolute Capture URL for a YouTube video (hash router safe). */
export function videoCaptureHref(opts: {
  videoId: string
  timestampSec?: number
  section?: string
  /** Compact Apple Notes–style floating pad */
  pad?: boolean
}): string {
  const base = `${window.location.origin}${import.meta.env.BASE_URL}`
  const params = new URLSearchParams()
  params.set('v', opts.videoId)
  if (opts.timestampSec != null && opts.timestampSec > 0) {
    params.set('t', String(Math.floor(opts.timestampSec)))
  }
  if (opts.section) params.set('section', opts.section)
  if (opts.pad !== false) params.set('pad', '1')
  // Prefer hash route used on GitHub Pages
  const path = `youtube/capture?${params.toString()}`
  if (import.meta.env.BASE_URL.includes('/Projects/exam-tracker')) {
    return `${base}#/${path}`
  }
  return `${base.replace(/\/$/, '')}/${path}`
}

/**
 * Open a floating notes pad window (narrow, on the right) so it can sit
 * on top of / beside the YouTube player.
 */
export function openNotesPadWindow(href: string, videoId: string): Window | null {
  const width = Math.min(520, Math.max(400, Math.round(window.screen.availWidth * 0.32)))
  const height = Math.min(960, Math.max(640, Math.round(window.screen.availHeight * 0.92)))
  const left = Math.max(0, window.screen.availWidth - width - 12)
  const top = Math.max(8, Math.round((window.screen.availHeight - height) / 2))
  const features = [
    `width=${width}`,
    `height=${height}`,
    `left=${left}`,
    `top=${top}`,
    'popup=yes',
    'resizable=yes',
    'scrollbars=yes',
  ].join(',')
  return window.open(href, `exampulse_notes_pad_${videoId}`, features)
}

/** Bookmarklet source that opens Capture for the current YouTube tab. */
export function buildCaptureBookmarklet(): string {
  const base = `${window.location.origin}${import.meta.env.BASE_URL}`
  const useHash = import.meta.env.BASE_URL.includes('/Projects/exam-tracker')
  const prefix = useHash ? '#/youtube/capture?' : 'youtube/capture?'
  const js = [
    '(function(){',
    'var u=location.href;',
    'var m=u.match(/[?&]v=([\\w-]{11})/)||u.match(/youtu\\.be\\/([\\w-]{11})/)||u.match(/\\/(?:embed|shorts|live)\\/([\\w-]{11})/);',
    "if(!m){alert('Open a YouTube watch page first');return;}",
    'var t=(u.match(/[?&](?:t|start)=(\\d+)/)||[])[1]||"";',
    'var q="v="+m[1]+(t?"&t="+t:"");',
    `var dest=${JSON.stringify(base)}+${JSON.stringify(prefix)}+q+"&pad=1";`,
    'var w=Math.min(520,Math.max(400,Math.round(screen.availWidth*0.32)));',
    'var h=Math.min(960,Math.max(640,Math.round(screen.availHeight*0.92)));',
    'var l=Math.max(0,screen.availWidth-w-12);',
    'var t=Math.max(8,Math.round((screen.availHeight-h)/2));',
    "window.open(dest,'exampulse_notes_pad_'+m[1],'width='+w+',height='+h+',left='+l+',top='+t+',popup=yes,resizable=yes,scrollbars=yes');",
    '})();',
  ].join('')
  return `javascript:${js}`
}
