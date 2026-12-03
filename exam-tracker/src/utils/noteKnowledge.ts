import { examsSharingTopic } from '../data/exams'
import { TOPIC_BY_ID } from '../data/topics'
import { todayIso } from './spacedRepetition'
import {
  blocksToBody,
  noteBlocks,
  noteTitle,
  type NoteKind,
  type VideoNoteEntry,
} from './videoNotes'

export type NotesSort =
  | 'edited'
  | 'created'
  | 'alpha'
  | 'revision'
  | 'viewed'

export type NotesFilter = {
  q?: string
  kind?: NoteKind | 'all'
  topicId?: string | 'all' | 'unmapped'
  examId?: string | 'all'
  bucket?:
    | 'active'
    | 'starred'
    | 'pinned'
    | 'revision'
    | 'unmapped'
    | 'archived'
    | 'trash'
    | 'recent'
    | 'viewed'
  tag?: string | 'all'
  notebookId?: string | 'all' | 'none'
}

export function notePlainText(note: VideoNoteEntry): string {
  const parts = [note.titleOverride ?? '', note.body]
  for (const b of noteBlocks(note)) {
    if (b.type === 'text') parts.push(b.text)
  }
  return parts.join('\n')
}

export function noteSearchHaystack(note: VideoNoteEntry): string {
  return `${noteTitle(note)}\n${notePlainText(note)}\n${(note.topicIds ?? []).join(' ')}\n${(note.tags ?? []).join(' ')}`.toLowerCase()
}

export function isRevisionDue(note: VideoNoteEntry, on = todayIso()): boolean {
  return !!note.revision && note.revision.due <= on
}

export function activeNotes(notes: VideoNoteEntry[]): VideoNoteEntry[] {
  return notes.filter((n) => !n.trashedAt && !n.archived)
}

export function filterNotes(
  notes: VideoNoteEntry[],
  filter: NotesFilter,
): VideoNoteEntry[] {
  const q = filter.q?.trim().toLowerCase()
  return notes.filter((n) => {
    const trashed = !!n.trashedAt
    const archived = !!n.archived && !trashed
    const bucket = filter.bucket ?? 'active'

    if (bucket === 'trash') {
      if (!trashed) return false
    } else if (bucket === 'archived') {
      if (!archived) return false
    } else if (bucket === 'starred') {
      if (trashed || archived || !n.starred) return false
    } else if (bucket === 'pinned') {
      if (trashed || archived || !n.pinned) return false
    } else if (bucket === 'revision') {
      if (trashed || archived || !isRevisionDue(n)) return false
    } else if (bucket === 'unmapped') {
      if (trashed || archived || (n.topicIds && n.topicIds.length)) return false
    } else if (bucket === 'recent' || bucket === 'viewed' || bucket === 'active') {
      if (trashed || archived) return false
    }

    if (filter.kind && filter.kind !== 'all' && (n.kind ?? 'blank') !== filter.kind) {
      return false
    }
    if (filter.notebookId && filter.notebookId !== 'all') {
      if (filter.notebookId === 'none') {
        if (n.notebookId) return false
      } else if (n.notebookId !== filter.notebookId) {
        return false
      }
    }
    if (filter.tag && filter.tag !== 'all') {
      const tags = n.tags ?? []
      if (!tags.includes(filter.tag)) return false
    }
    if (filter.topicId && filter.topicId !== 'all') {
      if (filter.topicId === 'unmapped') {
        if (n.topicIds?.length) return false
      } else if (!n.topicIds?.includes(filter.topicId)) {
        return false
      }
    }
    if (filter.examId && filter.examId !== 'all') {
      const ids = n.topicIds ?? []
      const hit = ids.some((tid) =>
        examsSharingTopic(tid).some((e) => e.id === filter.examId),
      )
      if (!hit) return false
    }
    if (q && !noteSearchHaystack(n).includes(q)) return false
    return true
  })
}

export function sortNotes(
  notes: VideoNoteEntry[],
  sort: NotesSort,
): VideoNoteEntry[] {
  const list = [...notes]
  list.sort((a, b) => {
    if (sort === 'alpha') {
      return noteTitle(a).localeCompare(noteTitle(b))
    }
    if (sort === 'created') {
      return b.createdAt.localeCompare(a.createdAt)
    }
    if (sort === 'viewed') {
      return (b.lastViewedAt ?? '').localeCompare(a.lastViewedAt ?? '')
    }
    if (sort === 'revision') {
      const ad = a.revision?.due ?? '9999'
      const bd = b.revision?.due ?? '9999'
      return ad.localeCompare(bd)
    }
    return b.updatedAt.localeCompare(a.updatedAt)
  })
  return list
}

export function notesDashboardStats(notes: VideoNoteEntry[]) {
  const active = activeNotes(notes)
  return {
    total: active.length,
    starred: active.filter((n) => n.starred).length,
    revisionDue: active.filter((n) => isRevisionDue(n)).length,
    unmapped: active.filter((n) => !n.topicIds?.length).length,
    archived: notes.filter((n) => n.archived && !n.trashedAt).length,
    trash: notes.filter((n) => !!n.trashedAt).length,
  }
}

/** Parse [[Wiki Links]] from note markdown. */
export function extractWikiLinks(note: VideoNoteEntry): string[] {
  const text = notePlainText(note)
  const out: string[] = []
  const re = /\[\[([^\]]+)\]\]/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const t = m[1]!.trim()
    if (t && !out.includes(t)) out.push(t)
  }
  return out
}

export function resolveWikiLinks(
  note: VideoNoteEntry,
  all: VideoNoteEntry[],
): VideoNoteEntry[] {
  const titles = extractWikiLinks(note).map((t) => t.toLowerCase())
  if (!titles.length) return []
  return all.filter((n) => {
    if (n.id === note.id || n.trashedAt) return false
    return titles.includes(noteTitle(n).toLowerCase())
  })
}

export function relatedNotes(
  note: VideoNoteEntry,
  all: VideoNoteEntry[],
  limit = 8,
): VideoNoteEntry[] {
  const manual = new Set(note.linkedNoteIds ?? [])
  const topicSet = new Set(note.topicIds ?? [])
  const wiki = new Set(resolveWikiLinks(note, all).map((n) => n.id))
  const scored = all
    .filter((n) => n.id !== note.id && !n.trashedAt && !n.archived)
    .map((n) => {
      let score = 0
      if (manual.has(n.id)) score += 5
      if (wiki.has(n.id)) score += 4
      for (const t of n.topicIds ?? []) {
        if (topicSet.has(t)) score += 2
      }
      if (n.kind && n.kind === note.kind && n.kind !== 'blank') score += 1
      return { n, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.n.updatedAt.localeCompare(a.n.updatedAt))
  return scored.slice(0, limit).map((x) => x.n)
}

export function noteExamLabels(note: VideoNoteEntry): string[] {
  const labels = new Set<string>()
  for (const tid of note.topicIds ?? []) {
    for (const e of examsSharingTopic(tid)) labels.add(e.shortName)
  }
  return [...labels].slice(0, 8)
}

export function noteTopicLabels(note: VideoNoteEntry): string[] {
  return (note.topicIds ?? [])
    .map((id) => TOPIC_BY_ID[id]?.title ?? id)
    .slice(0, 6)
}

export function openNoteHref(note: VideoNoteEntry): string {
  if (!note.videoId || note.videoId === '_standalone' || note.videoId === '_note') {
    return `/notes?note=${encodeURIComponent(note.id)}`
  }
  return `/youtube/capture?v=${encodeURIComponent(note.videoId)}&pad=1&note=${encodeURIComponent(note.id)}`
}

export function duplicateNoteContent(note: VideoNoteEntry): {
  blocks: ReturnType<typeof noteBlocks>
  body: string
} {
  const blocks = noteBlocks(note).map((b) => {
    if (b.type === 'text') {
      return { ...b, id: `${b.id}_copy`, text: b.text }
    }
    if (b.type === 'qa') {
      return {
        ...b,
        id: `${b.id}_copy`,
        qa: {
          ...b.qa,
          ...(b.qa.questionImage
            ? {
                questionImage: {
                  ...b.qa.questionImage,
                  id: `${b.qa.questionImage.id}_copy`,
                },
              }
            : {}),
          ...(b.qa.answerImage
            ? {
                answerImage: {
                  ...b.qa.answerImage,
                  id: `${b.qa.answerImage.id}_copy`,
                },
              }
            : {}),
        },
      }
    }
    return {
      ...b,
      id: `${b.id}_copy`,
      image: { ...b.image, id: `${b.image.id}_copy` },
    }
  })
  return { blocks, body: blocksToBody(blocks) }
}
