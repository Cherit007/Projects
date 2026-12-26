/** UI helpers for the YouTube notes pad (slash menu, resume, type size). */

export type SlashCommandId =
  | 'h'
  | 'b'
  | 't'
  | 'c'
  | 'time'
  | 'bold'
  | 'formula'
  | 'definition'
  | 'example'
  | 'important'
  | 'remember'
  | 'question'
  | 'comparison'
  | 'summary'
  | 'mistake'
  | 'tip'
  | 'image'
  | 'code'
  | 'math'
  | 'shorthand'
  | 'margin'
  | 'qa'

export type SlashCommand = {
  id: SlashCommandId
  label: string
  hint: string
  aliases: string[]
}

export const SLASH_COMMANDS: SlashCommand[] = [
  {
    id: 'h',
    label: 'Heading',
    hint: 'Turn this line into a heading',
    aliases: ['h', 'heading', 'title'],
  },
  {
    id: 'b',
    label: 'Bullet',
    hint: 'Start a bullet list',
    aliases: ['b', 'bullet', 'ul', 'list'],
  },
  {
    id: 't',
    label: 'Table',
    hint: 'Insert a 2-column table',
    aliases: ['t', 'table'],
  },
  {
    id: 'c',
    label: 'Cloze',
    hint: 'Wrap as ==answer== for Study',
    aliases: ['c', 'cloze', 'hl', 'highlight'],
  },
  {
    id: 'time',
    label: 'Timestamp',
    hint: 'Insert the video timestamp',
    aliases: ['time', 'ts', 'stamp'],
  },
  {
    id: 'bold',
    label: 'Bold',
    hint: 'Wrap selection as bold',
    aliases: ['bold', 'strong'],
  },
  {
    id: 'formula',
    label: 'Formula',
    hint: 'Insert a formula callout block',
    aliases: ['formula', 'eq', 'equation'],
  },
  {
    id: 'definition',
    label: 'Definition',
    hint: 'Definition callout',
    aliases: ['definition', 'def'],
  },
  {
    id: 'example',
    label: 'Example',
    hint: 'Worked example callout',
    aliases: ['example', 'eg', 'ex'],
  },
  {
    id: 'important',
    label: 'Important',
    hint: 'High-yield fact callout',
    aliases: ['important', 'fact', 'key'],
  },
  {
    id: 'remember',
    label: 'Remember',
    hint: 'Memory cue callout',
    aliases: ['remember', 'memo'],
  },
  {
    id: 'question',
    label: 'Question',
    hint: 'FAQ / self-check prompt',
    aliases: ['question', 'faq', 'q'],
  },
  {
    id: 'comparison',
    label: 'Comparison',
    hint: 'Compare A vs B table',
    aliases: ['comparison', 'compare', 'vs'],
  },
  {
    id: 'summary',
    label: 'Summary',
    hint: 'Summary callout',
    aliases: ['summary', 'sum'],
  },
  {
    id: 'mistake',
    label: 'Mistake',
    hint: 'Common mistake callout',
    aliases: ['mistake', 'error', 'trap'],
  },
  {
    id: 'tip',
    label: 'Exam tip',
    hint: 'Exam tip / shortcut',
    aliases: ['tip', 'shortcut'],
  },
  {
    id: 'image',
    label: 'Image',
    hint: 'Open screenshot picker',
    aliases: ['image', 'img', 'shot', 'screenshot'],
  },
  {
    id: 'code',
    label: 'Code',
    hint: 'Insert a fenced code block',
    aliases: ['code', 'pre'],
  },
  {
    id: 'math',
    label: 'Math',
    hint: 'Inline $formula$ (LaTeX-ish)',
    aliases: ['math', 'latex', 'tex'],
  },
  {
    id: 'shorthand',
    label: 'Shorthand',
    hint: 'Quick shorthand pad — type messy, tap Tidy',
    aliases: ['shorthand', 'tidy', 'quick'],
  },
  {
    id: 'margin',
    label: 'Margin notes',
    hint: 'Show mnemonic & translation margin',
    aliases: ['margin', 'mnemonic', 'hindi', 'meaning'],
  },
  {
    id: 'qa',
    label: 'Q&A card',
    hint: 'Insert a reveal-answer question anywhere',
    aliases: ['qa', 'quiz', 'flashcard', 'ask'],
  },
]

/** Callout kinds that map to `> [!kind]` markdown. */
export const CALLOUT_SLASH_IDS = new Set<SlashCommandId>([
  'formula',
  'definition',
  'example',
  'important',
  'remember',
  'question',
  'summary',
  'mistake',
  'tip',
])

export function calloutMarkdown(kind: string, body = ''): string {
  return `\n> [!${kind}]\n> ${body || ''}\n`
}

/** Detect `/query` just before the caret; returns query + range to replace. */
export function detectSlashQuery(
  value: string,
  caret: number,
): { query: string; from: number; to: number } | null {
  const before = value.slice(0, caret)
  const m = before.match(/(^|\n|\s)\/([a-z0-9]*)$/i)
  if (!m) return null
  const from = before.lastIndexOf('/')
  if (from < 0) return null
  // Only trigger at line start or after whitespace
  if (from > 0 && !/[\s\n]/.test(before[from - 1]!)) return null
  return { query: before.slice(from + 1), from, to: caret }
}

export function filterSlashCommands(query: string): SlashCommand[] {
  const q = query.trim().toLowerCase()
  if (!q) return SLASH_COMMANDS
  return SLASH_COMMANDS.filter(
    (c) =>
      c.aliases.some((a) => a.startsWith(q)) ||
      c.label.toLowerCase().startsWith(q),
  )
}

const TYPE_KEY = 'exampulse-note-type-scale'
const FOCUS_KEY = 'exampulse-note-focus'
const CONTINUE_KEY = 'exampulse-notes-continue'
const PAD_TOP_COLLAPSE_KEY = 'exampulse-note-top-collapsed'
const PAD_TOOLS_COLLAPSE_KEY = 'exampulse-note-tools-collapsed'
const SPLIT_PAD_BAR_COLLAPSE_KEY = 'exampulse-yt-split-pad-bar-collapsed'
const YT_ACTIVE_KEY = 'exampulse-yt-active'

export function loadPadTopCollapsed(): boolean {
  try {
    return localStorage.getItem(PAD_TOP_COLLAPSE_KEY) === '1'
  } catch {
    return false
  }
}

export function savePadTopCollapsed(on: boolean): void {
  try {
    localStorage.setItem(PAD_TOP_COLLAPSE_KEY, on ? '1' : '0')
  } catch {
    /* ignore */
  }
}

export function loadPadToolsCollapsed(): boolean {
  try {
    const v = localStorage.getItem(PAD_TOOLS_COLLAPSE_KEY)
    // Default: collapsed FAB (unset → closed). Explicit "0" keeps it open.
    if (v === null) return true
    return v === '1'
  } catch {
    return true
  }
}

export function savePadToolsCollapsed(on: boolean): void {
  try {
    localStorage.setItem(PAD_TOOLS_COLLAPSE_KEY, on ? '1' : '0')
  } catch {
    /* ignore */
  }
}

export function loadSplitPadBarCollapsed(): boolean {
  try {
    return localStorage.getItem(SPLIT_PAD_BAR_COLLAPSE_KEY) === '1'
  } catch {
    return false
  }
}

export function saveSplitPadBarCollapsed(on: boolean): void {
  try {
    localStorage.setItem(SPLIT_PAD_BAR_COLLAPSE_KEY, on ? '1' : '0')
  } catch {
    /* ignore */
  }
}

/**
 * Active watch id from the router location search only (`?watch=`).
 * Hash routes use `#/youtube?watch=…` — parse that, not window.location.search.
 * Do not fall back to localStorage: navbar → /youtube must open the library.
 */
export function readYtWatchFromLocationSearch(search: string): string | null {
  try {
    const id = new URLSearchParams(
      search.startsWith('?') ? search.slice(1) : search,
    ).get('watch')
    return id && id.trim() ? id.trim() : null
  } catch {
    return null
  }
}

/** @deprecated Prefer readYtWatchFromLocationSearch + React Router search. */
export function loadYtActiveId(): string | null {
  try {
    const hash = window.location.hash || ''
    const q = hash.indexOf('?')
    if (q >= 0) {
      const fromHash = readYtWatchFromLocationSearch(hash.slice(q))
      if (fromHash) return fromHash
    }
    return readYtWatchFromLocationSearch(window.location.search)
  } catch {
    return null
  }
}

/** Remember last id for optional “continue” UI — does not auto-open the player. */
export function persistYtActiveId(id: string | null): void {
  try {
    if (id) localStorage.setItem(YT_ACTIVE_KEY, id)
    else localStorage.removeItem(YT_ACTIVE_KEY)
  } catch {
    /* ignore */
  }
}

export function loadTypeScale(): number {
  try {
    const n = Number(localStorage.getItem(TYPE_KEY))
    if (n >= 0.8 && n <= 1.6) return n
  } catch {
    /* ignore */
  }
  return 1
}

export function saveTypeScale(scale: number): void {
  try {
    localStorage.setItem(TYPE_KEY, String(scale))
  } catch {
    /* ignore */
  }
}

export function loadFocusMode(): boolean {
  try {
    return localStorage.getItem(FOCUS_KEY) === '1'
  } catch {
    return false
  }
}

export function saveFocusMode(on: boolean): void {
  try {
    localStorage.setItem(FOCUS_KEY, on ? '1' : '0')
  } catch {
    /* ignore */
  }
}

export type NotesContinue = {
  videoId: string
  section: string
  folderTitle: string
  noteId?: string
  noteTitle?: string
  updatedAt: string
}

export function saveNotesContinue(entry: NotesContinue): void {
  try {
    localStorage.setItem(CONTINUE_KEY, JSON.stringify(entry))
  } catch {
    /* ignore */
  }
  try {
    // Lazy import avoids circular deps with continueStudying helpers.
    void import('./continueStudying').then(({ touchContinueStudying }) => {
      const title = entry.noteTitle || entry.folderTitle || 'Note'
      const href = entry.noteId
        ? `/notes?note=${encodeURIComponent(entry.noteId)}`
        : '/notes'
      touchContinueStudying({
        kind: 'note',
        id: entry.noteId || entry.videoId,
        title,
        href,
        detail: entry.folderTitle || 'Note',
        at: entry.updatedAt,
      })
    })
  } catch {
    /* ignore */
  }
}

export function loadNotesContinue(): NotesContinue | null {
  try {
    const raw = localStorage.getItem(CONTINUE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as NotesContinue
    if (!parsed?.videoId) return null
    return parsed
  } catch {
    return null
  }
}

export function clearNotesContinue(): void {
  try {
    localStorage.removeItem(CONTINUE_KEY)
  } catch {
    /* ignore */
  }
}

/** Quiet relative label for the save chip (Docs-style). */
export function savedAgoLabel(
  savedAtMs: number | null,
  unsaved: boolean,
  saving = false,
): string {
  if (saving) return 'Saving…'
  if (unsaved) return 'Editing…'
  if (savedAtMs == null) return 'Not saved'
  const sec = Math.max(0, Math.round((Date.now() - savedAtMs) / 1000))
  if (sec < 4) return 'Saved · just now'
  if (sec < 60) return `Saved · ${sec}s ago`
  const min = Math.round(sec / 60)
  if (min < 60) return `Saved · ${min}m ago`
  return 'Saved'
}

export const EMPTY_COACH_TIPS = [
  'Type freely — paste screenshots under the line they belong to',
  '⌘B/I/U bold italic underline · ⌘K link · Tab indents lists',
  '⌘F find · ⌥↑↓ move lines · ⌘⇧D duplicate · ⌘⇧Enter split',
] as const

const PAPER_KEY = 'exampulse-note-paper'
const READER_KEY = 'exampulse-note-reader'

export type NotePaperTheme =
  | 'cream'
  | 'academic'
  | 'cornell'
  | 'day'
  | 'night'
  | 'lined'
  | 'dotted'
  | 'mist'
  | 'kraft'
  | 'slate'

export const NOTE_PAPER_THEMES: Array<{
  id: NotePaperTheme
  label: string
  hint: string
}> = [
  { id: 'day', label: 'Day', hint: 'Clean white paper' },
  { id: 'cream', label: 'Cream', hint: 'Warm reading paper' },
  { id: 'lined', label: 'Lined', hint: 'Notebook ruled lines' },
  { id: 'dotted', label: 'Dotted', hint: 'Soft dot grid' },
  { id: 'academic', label: 'Academic', hint: 'Margin + subtle grid' },
  { id: 'cornell', label: 'Cornell', hint: 'Cue column guide' },
  { id: 'mist', label: 'Mist', hint: 'Cool blue-gray wash' },
  { id: 'kraft', label: 'Kraft', hint: 'Warm craft paper' },
  { id: 'slate', label: 'Slate', hint: 'Cool gray desk' },
  { id: 'night', label: 'Night', hint: 'Late-night reading' },
]

export function loadPaperTheme(): NotePaperTheme {
  try {
    const saved = localStorage.getItem(PAPER_KEY) as NotePaperTheme | null
    if (saved && NOTE_PAPER_THEMES.some((t) => t.id === saved)) return saved
  } catch {
    /* ignore */
  }
  return 'day'
}

export function savePaperTheme(theme: NotePaperTheme): void {
  try {
    localStorage.setItem(PAPER_KEY, theme)
  } catch {
    /* ignore */
  }
}

export function loadReaderMode(): boolean {
  try {
    return localStorage.getItem(READER_KEY) === '1'
  } catch {
    return false
  }
}

export function saveReaderMode(on: boolean): void {
  try {
    localStorage.setItem(READER_KEY, on ? '1' : '0')
  } catch {
    /* ignore */
  }
}

export type NoteOutlineItem = {
  id: string
  blockId: string
  level: number
  text: string
  /** Character offset of the heading line in the block */
  offset: number
}

/** Collect `#` / `##` / `###` headings from text blocks for the outline rail. */
export function extractNoteOutline(
  blocks: Array<{ id: string; type: string; text?: string }>,
): NoteOutlineItem[] {
  const out: NoteOutlineItem[] = []
  for (const b of blocks) {
    if (b.type !== 'text' || !b.text) continue
    let offset = 0
    const lines = b.text.replace(/\r\n/g, '\n').split('\n')
    for (const line of lines) {
      const m = line.match(/^(#{1,3})\s+(.+)$/)
      if (m) {
        out.push({
          id: `${b.id}-${offset}`,
          blockId: b.id,
          level: m[1].length,
          text: m[2].replace(/\*\*/g, '').replace(/==([^=]+)==/g, '$1').trim(),
          offset,
        })
      }
      offset += line.length + 1
    }
  }
  return out
}

export function noteHasMarkdown(text: string): boolean {
  return /(\*\*|==|^#\s|^\s*[-*]\s|\|)/m.test(text)
}
