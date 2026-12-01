import type { Topic } from '../data/types'
import type { ErrorEntry } from '../hooks/useProgress'
import type { PdfDocMeta } from './pdfStudy'
import type { PracticeAttempt } from './questionBank'
import { scoreAttempt, type BankQuestion } from './questionBank'
import type { RevisionCard } from './spacedRepetition'
import { todayIso } from './spacedRepetition'
import type { VideoEntry } from './videoLibrary'
import type { VideoNoteEntry } from './videoNotes'
import { topicProgress } from './topicMeta'

export type WorkspacePanel =
  | 'notes'
  | 'videos'
  | 'pdfs'
  | 'revision'
  | 'practice'
  | 'analytics'

export type WorkspaceRecommend = {
  title: string
  detail: string
  minutes: number
  kind: 'revision' | 'errors' | 'learn' | 'practice' | 'done'
  href?: string
  panel?: WorkspacePanel
}

/** PDFs tagged with the topic id/title, or named like the topic. */
export function pdfsForTopic(docs: PdfDocMeta[], topic: Topic): PdfDocMeta[] {
  const title = topic.title.toLowerCase()
  const tokens = title
    .split(/[^a-z0-9]+/i)
    .map((t) => t.toLowerCase())
    .filter((t) => t.length > 3)
  return docs.filter((d) => {
    const tags = (d.tags || []).map((t) => t.toLowerCase())
    if (tags.includes(topic.id) || tags.includes(title)) return true
    if (tokens.some((tok) => tags.some((t) => t.includes(tok)))) return true
    const name = d.name.toLowerCase()
    if (name.includes(title)) return true
    return tokens.filter((tok) => name.includes(tok)).length >= 2
  })
}

export function videosForTopic(
  library: VideoEntry[],
  topicId: string,
): VideoEntry[] {
  return library.filter((v) => v.topicIds?.includes(topicId))
}

export function notesForTopic(
  notes: VideoNoteEntry[],
  topicId: string,
): VideoNoteEntry[] {
  return notes.filter((n) => n.topicIds?.includes(topicId))
}

export function topicPracticeStats(
  attempts: PracticeAttempt[],
  questions: BankQuestion[],
  topicId: string,
): { solved: number; attempted: number; accuracy: number | null; submitted: number } {
  const topicAttempts = attempts.filter(
    (a) => a.topicId === topicId && a.status === 'submitted',
  )
  let solved = 0
  let attempted = 0
  let correctChoices = 0
  let answeredChoices = 0
  for (const a of topicAttempts) {
    const s = scoreAttempt(a, questions)
    solved += s.correct
    attempted += s.correct + s.wrong + s.skipped
    correctChoices += s.correct
    answeredChoices += s.correct + s.wrong
  }
  return {
    solved,
    attempted,
    accuracy: answeredChoices
      ? Math.round((correctChoices / answeredChoices) * 100)
      : null,
    submitted: topicAttempts.length,
  }
}

export function revisionItemCount(
  topicId: string,
  revision: Record<string, RevisionCard>,
  errorLog: ErrorEntry[],
): number {
  const errors = errorLog.filter((e) => e.topicId === topicId).length
  if (errors > 0) return errors
  return revision[topicId] ? 1 : 0
}

export function recommendForTopic(input: {
  topic: Topic
  isDone: (id: string) => boolean
  isSubDone: (id: string, i: number) => boolean
  revision: Record<string, RevisionCard>
  errorLog: ErrorEntry[]
  bankCount: number
}): WorkspaceRecommend {
  const { topic, isDone, isSubDone, revision, errorLog, bankCount } = input
  const card = revision[topic.id]
  const today = todayIso()
  const topicErrors = errorLog.filter((e) => e.topicId === topic.id)

  if (card && card.due <= today) {
    return {
      title: `Revise ${topic.title}`,
      detail: 'Spaced revision card is due today',
      minutes: 10,
      kind: 'revision',
      href: '/prep',
      panel: 'revision',
    }
  }

  const latest = topicErrors[0]
  if (latest) {
    const fromNote = latest.note?.trim()
    const matchedSub = topic.subtopics.find((s) => {
      const words = s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 4)
      const hay = `${latest.note} ${latest.topicLabel}`.toLowerCase()
      return words.some((w) => hay.includes(w))
    })
    const title = matchedSub
      ? `Review ${matchedSub.replace(/^./, (c) => c.toLowerCase())}`
      : fromNote
        ? fromNote.length > 72
          ? `${fromNote.slice(0, 69)}…`
          : fromNote
        : `Review ${latest.mistakeType} mistakes`
    return {
      title,
      detail: 'Based on your recent mistakes',
      minutes: 10,
      kind: 'errors',
      href: '/prep',
      panel: 'revision',
    }
  }

  if (!isDone(topic.id)) {
    const pendingIdx = topic.subtopics.findIndex((_, i) => !isSubDone(topic.id, i))
    if (pendingIdx >= 0) {
      const sub = topic.subtopics[pendingIdx]!
      return {
        title: `Study ${sub}`,
        detail: `Subtopic ${pendingIdx + 1} of ${topic.subtopics.length}`,
        minutes: 15,
        kind: 'learn',
        panel: 'notes',
      }
    }
  }

  if (bankCount > 0) {
    const n = Math.min(15, bankCount)
    return {
      title: `Drill ${n} topic questions`,
      detail: 'Practice bank is ready for this topic',
      minutes: Math.max(10, Math.round(n * 1.2)),
      kind: 'practice',
      href: `/practice?topic=${encodeURIComponent(topic.id)}`,
      panel: 'practice',
    }
  }

  const prog = topicProgress(topic, isDone, isSubDone)
  if (prog.fullyDone) {
    return {
      title: 'Keep this topic warm',
      detail: 'Add a mock error or schedule a light drill',
      minutes: 10,
      kind: 'done',
      panel: 'practice',
    }
  }

  return {
    title: `Open ${topic.title}`,
    detail: 'Link notes, videos, or practice to build this workspace',
    minutes: 10,
    kind: 'learn',
    panel: 'notes',
  }
}
