/** Customizable Study Desk pins (localStorage). */

export type StudyDeskItemType =
  | 'notebook'
  | 'note'
  | 'topic'
  | 'pdf'
  | 'revision'
  | 'custom'

export type StudyDeskItem = {
  id: string
  type: StudyDeskItemType
  label: string
  href: string
  color?: string
  blurb?: string
}

const KEY = 'exampulse-study-desk-v1'

const REMOVED_DESK_HREFS = new Set(['/notes/highlights', '/notes/canvas'])

export const DEFAULT_STUDY_DESK: StudyDeskItem[] = [
  {
    id: 'desk-revision',
    type: 'revision',
    label: 'Revision list',
    href: '/notes?bucket=revision',
    color: '#c47a2c',
    blurb: 'Due for review',
  },
  {
    id: 'desk-notes',
    type: 'note',
    label: 'Open editor',
    href: '/notes/workspace',
    color: '#6d5efc',
    blurb: 'Continue writing',
  },
]

function sanitizeDesk(items: StudyDeskItem[]): StudyDeskItem[] {
  return items
    .filter((item) => {
      if (REMOVED_DESK_HREFS.has(item.href)) return false
      const t = String(item.type)
      return t !== 'canvas' && t !== 'highlights'
    })
    .slice(0, 12)
}

export function loadStudyDesk(): StudyDeskItem[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return [...DEFAULT_STUDY_DESK]
    const parsed = JSON.parse(raw) as StudyDeskItem[]
    if (!Array.isArray(parsed) || !parsed.length) return [...DEFAULT_STUDY_DESK]
    const cleaned = sanitizeDesk(parsed)
    return cleaned.length ? cleaned : [...DEFAULT_STUDY_DESK]
  } catch {
    return [...DEFAULT_STUDY_DESK]
  }
}

export function saveStudyDesk(items: StudyDeskItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items.slice(0, 12)))
  } catch {
    /* ignore */
  }
}

export function greetingForHour(h = new Date().getHours()): string {
  if (h < 5) return 'Late night'
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  if (h < 21) return 'Good evening'
  return 'Good night'
}
