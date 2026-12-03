/**
 * Utilities for the knowledge-system notes layer:
 * counts, export, dedupe, split/merge, progressive hide, note quality.
 */

import {
  blocksToBody,
  emptyTextBlock,
  noteBlocks,
  noteTitle,
  type NoteKind,
  type VideoNoteBlock,
  type VideoNoteEntry,
} from './videoNotes'
import { notePlainText } from './noteKnowledge'

export function noteWordStats(note: VideoNoteEntry): {
  words: number
  chars: number
  readingMinutes: number
} {
  const text = notePlainText(note)
  const chars = text.length
  const words = text.trim() ? text.trim().split(/\s+/).length : 0
  const readingMinutes = Math.max(1, Math.ceil(words / 200))
  return { words, chars, readingMinutes }
}

export function noteToMarkdown(note: VideoNoteEntry): string {
  const title = noteTitle(note)
  const lines = [`# ${title}`, '']
  if (note.kind && note.kind !== 'blank') {
    lines.push(`<!-- kind: ${note.kind} -->`, '')
  }
  if (note.topicIds?.length) {
    lines.push(`<!-- topics: ${note.topicIds.join(', ')} -->`, '')
  }
  for (const b of noteBlocks(note)) {
    if (b.type === 'text') {
      lines.push(b.text.trimEnd(), '')
    } else if (b.type === 'qa') {
      const qLine = b.qa.question.trim()
        ? `**Q.** ${b.qa.question}`
        : b.qa.questionImage
          ? '**Q.** *(image)*'
          : '**Q.**'
      const aLine = b.qa.answer.trim()
        ? `**A.** ${b.qa.answer}`
        : b.qa.answerImage
          ? '**A.** *(image)*'
          : '**A.**'
      lines.push(
        qLine,
        '',
        aLine,
        b.qa.description ? `_${b.qa.description}_` : '',
        '',
      )
    } else {
      lines.push(
        `![screenshot](${b.image.dataUrl.slice(0, 48)}…)`,
        b.image.caption ? `*${b.image.caption}*` : '',
        '',
      )
    }
  }
  return lines.join('\n').trim() + '\n'
}

export function downloadNoteMarkdown(note: VideoNoteEntry) {
  const md = noteToMarkdown(note)
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${noteTitle(note).replace(/[^\w\- ]+/g, '').slice(0, 48) || 'note'}.md`
  a.click()
  URL.revokeObjectURL(url)
}

export function printNotePdf(note: VideoNoteEntry) {
  const title = noteTitle(note)
  const body = noteBlocks(note)
    .map((b) => {
      if (b.type === 'text') {
        return `<pre style="white-space:pre-wrap;font:inherit">${escapeHtml(b.text)}</pre>`
      }
      if (b.type === 'qa') {
        const qImg = b.qa.questionImage?.dataUrl
          ? `<img src="${b.qa.questionImage.dataUrl}" style="max-width:100%;margin-top:8px"/>`
          : ''
        const aImg = b.qa.answerImage?.dataUrl
          ? `<img src="${b.qa.answerImage.dataUrl}" style="max-width:100%;margin-top:8px"/>`
          : ''
        const qText = b.qa.question.trim()
          ? escapeHtml(b.qa.question)
          : ''
        const aText = b.qa.answer.trim()
          ? escapeHtml(b.qa.answer)
          : ''
        return `<section style="border:1px solid #ccc;border-radius:10px;padding:12px;margin:12px 0"><strong>Q.</strong> ${qText}${qImg}<p><strong>A.</strong> ${aText}</p>${aImg}${b.qa.description ? `<p><em>${escapeHtml(b.qa.description)}</em></p>` : ''}</section>`
      }
      return `<figure><img src="${b.image.dataUrl}" style="max-width:100%"/><figcaption>${escapeHtml(b.image.caption || '')}</figcaption></figure>`
    })
    .join('')
  const html = `<!doctype html><html><head><meta charset="utf-8"/><title>${escapeHtml(title)}</title>
<style>body{font-family:Georgia,serif;padding:24px;color:#122;max-width:720px;margin:0 auto}h1{font-size:1.4rem}</style></head>
<body><h1>${escapeHtml(title)}</h1>${body}<script>window.onload=()=>window.print()</script></body></html>`
  const w = window.open('', '_blank', 'noopener,noreferrer')
  if (!w) return
  w.document.write(html)
  w.document.close()
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Near-duplicate groups by normalized title + first 120 chars. */
export function findDuplicateNotes(notes: VideoNoteEntry[]): VideoNoteEntry[][] {
  const map = new Map<string, VideoNoteEntry[]>()
  for (const n of notes) {
    if (n.trashedAt) continue
    const key = `${noteTitle(n).toLowerCase()}::${notePlainText(n)
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .slice(0, 120)}`
    const list = map.get(key) ?? []
    list.push(n)
    map.set(key, list)
  }
  return [...map.values()].filter((g) => g.length > 1)
}

export function mergeNoteBlocks(
  a: VideoNoteEntry,
  b: VideoNoteEntry,
): VideoNoteBlock[] {
  const left = noteBlocks(a)
  const right = noteBlocks(b)
  const divider = emptyTextBlock(
    `\n---\n\n## Merged from ${noteTitle(b)}\n`,
  )
  return [...left, divider, ...right]
}

export function splitNoteAtBlock(
  note: VideoNoteEntry,
  blockIndex: number,
): { before: VideoNoteBlock[]; after: VideoNoteBlock[] } {
  const blocks = noteBlocks(note)
  const i = Math.max(0, Math.min(blocks.length, blockIndex))
  return { before: blocks.slice(0, i), after: blocks.slice(i) }
}

/** Progressive hide: wrap formulas/examples/images markers for study (non-destructive view). */
export type ProgressiveHideOpts = {
  formulas?: boolean
  examples?: boolean
  important?: boolean
  images?: boolean
  paragraphs?: boolean
}

export function progressiveHideMarkdown(
  md: string,
  opts: ProgressiveHideOpts,
): string {
  let out = md
  if (opts.formulas) {
    out = out.replace(
      />\s*\[!formula\][\s\S]*?(?=\n>\s*\[!|\n##|\n#|$)/gi,
      '> [!formula]\n> ==••••==\n',
    )
  }
  if (opts.examples) {
    out = out.replace(
      />\s*\[!example\][\s\S]*?(?=\n>\s*\[!|\n##|\n#|$)/gi,
      '> [!example]\n> ==••••==\n',
    )
  }
  if (opts.important) {
    out = out.replace(
      />\s*\[!(important|remember)\][\s\S]*?(?=\n>\s*\[!|\n##|\n#|$)/gi,
      '> [!$1]\n> ==••••==\n',
    )
  }
  if (opts.paragraphs) {
    out = out
      .split('\n')
      .map((line) => {
        const t = line.trim()
        if (!t || t.startsWith('#') || t.startsWith('>') || t.startsWith('|') || t.startsWith('-'))
          return line
        if (t.length < 40) return line
        return `==${t}==`
      })
      .join('\n')
  }
  return out
}

export type TopicNoteQuality = {
  concept: number
  formula: number
  revision: number
  mistake: number
  currentAffairs: number
  blank: number
  total: number
  withRevisionDue: number
  pyqLinked: number
}

export function topicNoteQuality(
  notes: VideoNoteEntry[],
  topicId: string,
): TopicNoteQuality {
  const list = notes.filter(
    (n) =>
      !n.trashedAt &&
      !n.archived &&
      (n.topicIds ?? []).includes(topicId),
  )
  const count = (k: NoteKind) => list.filter((n) => (n.kind ?? 'blank') === k).length
  return {
    concept: count('concept'),
    formula: count('formula'),
    revision: count('revision'),
    mistake: count('mistake'),
    currentAffairs: count('current-affairs'),
    blank: count('blank'),
    total: list.length,
    withRevisionDue: list.filter(
      (n) => n.revision && n.revision.due <= new Date().toISOString().slice(0, 10),
    ).length,
    pyqLinked: list.filter((n) =>
      notePlainText(n).toLowerCase().includes('pyq'),
    ).length,
  }
}

export function noteGraphEdges(notes: VideoNoteEntry[]): Array<{
  from: string
  to: string
  reason: 'topic' | 'link' | 'wiki'
}> {
  const byTitle = new Map(
    notes.filter((n) => !n.trashedAt).map((n) => [noteTitle(n).toLowerCase(), n.id]),
  )
  const edges: Array<{ from: string; to: string; reason: 'topic' | 'link' | 'wiki' }> =
    []
  const seen = new Set<string>()
  const add = (from: string, to: string, reason: 'topic' | 'link' | 'wiki') => {
    if (from === to) return
    const k = [from, to].sort().join('>')
    if (seen.has(k + reason)) return
    seen.add(k + reason)
    edges.push({ from, to, reason })
  }
  for (const n of notes) {
    if (n.trashedAt) continue
    for (const id of n.linkedNoteIds ?? []) add(n.id, id, 'link')
    const text = blocksToBody(noteBlocks(n))
    for (const m of text.matchAll(/\[\[([^\]]+)\]\]/g)) {
      const tid = byTitle.get(m[1]!.trim().toLowerCase())
      if (tid) add(n.id, tid, 'wiki')
    }
  }
  // Topic co-membership (sample pairs)
  const byTopic = new Map<string, string[]>()
  for (const n of notes) {
    if (n.trashedAt) continue
    for (const t of n.topicIds ?? []) {
      const list = byTopic.get(t) ?? []
      list.push(n.id)
      byTopic.set(t, list)
    }
  }
  for (const ids of byTopic.values()) {
    for (let i = 0; i < ids.length && i < 6; i++) {
      for (let j = i + 1; j < ids.length && j < 6; j++) {
        add(ids[i]!, ids[j]!, 'topic')
      }
    }
  }
  return edges
}
