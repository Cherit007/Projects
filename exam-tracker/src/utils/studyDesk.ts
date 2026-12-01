/** Customizable Study Desk pins (localStorage). */

export type StudyDeskItemType =
  | 'notebook'
  | 'note'
  | 'topic'
  | 'pdf'
  | 'revision'
  | 'canvas'
  | 'highlights'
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

export const DEFAULT_STUDY_DESK: StudyDeskItem[] = [
  {
    id: 'desk-revision',
    type: 'revision',
    label: 'Revision list',
    href: '/notes?bucket=revision',
    color: '#c47a2c',
    blurb: 'Due cards',
  },
  {
    id: 'desk-highlights',
    type: 'highlights',
    label: 'Highlights',
    href: '/notes/highlights',
    color: '#2a6f97',
    blurb: 'Marks & cues',
  },
  {
    id: 'desk-canvas',
    type: 'canvas',
    label: 'Mind maps',
    href: '/notes/canvas',
    color: '#0d6b5c',
    blurb: 'Knowledge canvas',
  },
]

export function loadStudyDesk(): StudyDeskItem[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return [...DEFAULT_STUDY_DESK]
    const parsed = JSON.parse(raw) as StudyDeskItem[]
    return Array.isArray(parsed) && parsed.length
      ? parsed.slice(0, 12)
      : [...DEFAULT_STUDY_DESK]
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
