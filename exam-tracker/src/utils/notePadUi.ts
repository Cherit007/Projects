/** UI helpers for the YouTube notes pad (slash menu, resume, type size). */

export type SlashCommandId = 'h' | 'b' | 't' | 'c' | 'time' | 'bold'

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
]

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

export function loadTypeScale(): number {
  try {
    const n = Number(localStorage.getItem(TYPE_KEY))
    if (n >= 0.85 && n <= 1.45) return n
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

/** Quiet relative label for the save chip. */
export function savedAgoLabel(savedAtMs: number | null, unsaved: boolean): string {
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
  'Press / for heading, bullet, table, cloze, or timestamp',
  'Select text for Bold · Cloze · Card · Time',
] as const
