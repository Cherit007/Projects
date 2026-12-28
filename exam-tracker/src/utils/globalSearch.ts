/** Local search across exams, topics, notes, videos, PDFs, and questions. */

import { EXAMS } from '../data/exams'
import { TOPICS } from '../data/topics'
import { activeNotes, noteSearchHaystack, openNoteHref } from './noteKnowledge'
import { listNotebooks } from './notebooksDb'
import { getPdfBookmarks, listPdfDocs } from './pdfStudyDb'
import type { BankQuestion } from './questionBank'
import { listQuestions } from './questionBankDb'
import type { VideoEntry } from './videoLibrary'
import { noteTitle } from './videoNotes'
import { listVideoNotes } from './videoNotesDb'

export type SearchGroup =
  | 'Exams'
  | 'Topics'
  | 'Notes'
  | 'Notebooks'
  | 'Videos'
  | 'PDFs'
  | 'Questions'

export type SearchItem = {
  id: string
  group: SearchGroup
  title: string
  detail: string
  href?: string
  question?: BankQuestion
  haystack: string
}

const TOPIC_TITLE = new Map(TOPICS.map((t) => [t.id, t.title]))

function item(
  group: SearchGroup,
  id: string,
  title: string,
  detail: string,
  extra: string,
  target: { href?: string; question?: BankQuestion },
): SearchItem {
  return {
    id: `${group}:${id}`,
    group,
    title,
    detail,
    ...target,
    haystack: `${title} ${detail} ${extra}`.toLowerCase(),
  }
}

async function safe<T>(p: Promise<T[]>): Promise<T[]> {
  try {
    return await p
  } catch {
    return []
  }
}

export function staticSearchItems(videos: VideoEntry[]): SearchItem[] {
  return [
    ...EXAMS.map((e) =>
      item('Exams', e.id, e.shortName, e.name, (e.tags ?? []).join(' '), {
        href: `/exam/${e.id}`,
      }),
    ),
    ...TOPICS.map((t) =>
      item('Topics', t.id, t.title, t.subtopics.slice(0, 2).join(' · '), t.subtopics.join(' '), {
        href: `/topics/${t.id}`,
      }),
    ),
    ...videos.map((v) =>
      item('Videos', v.id, v.title, [v.section, v.channel].filter(Boolean).join(' · '), '', {
        href: `/youtube?watch=${encodeURIComponent(v.id)}`,
      }),
    ),
  ]
}

export async function storedSearchItems(): Promise<SearchItem[]> {
  const [notes, notebooks, pdfs, questions] = await Promise.all([
    safe(listVideoNotes()),
    safe(listNotebooks()),
    safe(listPdfDocs()),
    safe(listQuestions()),
  ])
  const pdfItems = await Promise.all(
    pdfs.map(async (d) => {
      const bookmarks = await safe(getPdfBookmarks(d.id))
      return [
        item('PDFs', d.id, d.name, d.folder ?? 'PDF', (d.tags ?? []).join(' '), {
          href: `/pdf/${d.id}`,
        }),
        ...bookmarks.map((b) =>
          item('PDFs', `${d.id}:${b.id}`, b.name, `${d.name} · page ${b.page}`, b.note ?? '', {
            href: `/pdf/${d.id}?page=${b.page}`,
          }),
        ),
      ]
    }),
  )
  return [
    ...activeNotes(notes).map((n) =>
      item('Notes', n.id, noteTitle(n), n.section || 'Note', noteSearchHaystack(n), {
        href: openNoteHref(n),
      }),
    ),
    ...notebooks.map((nb) =>
      item('Notebooks', nb.id, nb.title, 'Notebook', nb.chapters.map((c) => c.title).join(' '), {
        href: `/notes?bucket=notebooks&notebook=${encodeURIComponent(nb.id)}`,
      }),
    ),
    ...pdfItems.flat(),
    ...questions
      .filter((q) => q.stem)
      .map((q) =>
        item('Questions', q.id, q.stem!, TOPIC_TITLE.get(q.topicId) ?? q.topicId, q.prompt ?? '', {
          question: q,
        }),
      ),
  ]
}

export function searchItems(items: SearchItem[], query: string, perGroup = 5): SearchItem[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return []
  const phrase = terms.join(' ')
  const groups = new Map<SearchGroup, Array<{ it: SearchItem; score: number }>>()
  for (const it of items) {
    if (!terms.every((t) => it.haystack.includes(t))) continue
    const title = it.title.toLowerCase()
    const score =
      (title === phrase ? 4 : 0) +
      (title.startsWith(phrase) ? 2 : 0) +
      (title.includes(phrase) ? 1 : 0)
    const list = groups.get(it.group) ?? []
    list.push({ it, score })
    groups.set(it.group, list)
  }
  return [...groups.values()]
    .map((list) => list.sort((a, b) => b.score - a.score).slice(0, perGroup))
    .sort((a, b) => b[0]!.score - a[0]!.score)
    .flatMap((list) => list.map((r) => r.it))
}
