/** Local UI prefs for Notes Studio dashboard (not note content). */

export type NotesStudioView = 'list' | 'grid' | 'compact'
export type NotesStudioSort = 'edited' | 'created' | 'alpha'

const VIEW_KEY = 'exampulse-notes-studio-view-v1'
const SORT_KEY = 'exampulse-notes-studio-sort-v1'

export function loadNotesStudioView(): NotesStudioView {
  try {
    const v = localStorage.getItem(VIEW_KEY)
    if (v === 'list' || v === 'grid' || v === 'compact') return v
  } catch {
    /* ignore */
  }
  return 'list'
}

export function saveNotesStudioView(view: NotesStudioView) {
  try {
    localStorage.setItem(VIEW_KEY, view)
  } catch {
    /* ignore */
  }
}

export function loadNotesStudioSort(): NotesStudioSort {
  try {
    const v = localStorage.getItem(SORT_KEY)
    if (v === 'edited' || v === 'created' || v === 'alpha') return v
  } catch {
    /* ignore */
  }
  return 'edited'
}

export function saveNotesStudioSort(sort: NotesStudioSort) {
  try {
    localStorage.setItem(SORT_KEY, sort)
  } catch {
    /* ignore */
  }
}
