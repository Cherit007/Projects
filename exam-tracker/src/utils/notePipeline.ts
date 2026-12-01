/**
 * Note → exam learning resources (local, no AI required).
 * Generated artifacts keep sourceRefs back to the note.
 */

import {
  emptyTextBlock,
  newNoteId,
  STANDALONE_NOTE_VIDEO_ID,
  type NoteSourceRef,
  type VideoNoteBlock,
  type VideoNoteEntry,
} from './videoNotes'

export type PipelineAction =
  | 'flashcard'
  | 'cloze'
  | 'mcq'
  | 'short'
  | 'formula-sheet'
  | 'summary'
  | 'revision-sheet'
  | 'mind-map-prompt'

export function selectionToCloze(text: string): string {
  const t = text.trim()
  if (!t) return ''
  if (t.includes('==')) return t
  return `==${t}==`
}

export function selectionToFlashcard(text: string): string {
  const t = text.trim()
  if (!t) return ''
  const parts = t.split(/\n+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0]} — ==${parts.slice(1).join(' ')}==`
  }
  return `Prompt — ==${t}==`
}

export function selectionToMcqDraft(text: string): string {
  const t = text.trim()
  return `## MCQ
**Q.** ${t}

A)  
B)  
C)  
D)  

> [!tip]
> Answer: 
`
}

export function selectionToShortAnswer(text: string): string {
  return `## Short answer
**Q.** Explain: ${text.trim()}

**Key points**
- 
`
}

export function buildFormulaSheet(note: VideoNoteEntry): string {
  const title = note.titleOverride || 'Formula sheet'
  return `# ${title} — formulas

> Source note preserved; this sheet is derived.

## Formulas
> [!formula]


## Shortcuts
> [!tip]


## Pitfalls
> [!mistake]

`
}

export function buildSummaryStub(note: VideoNoteEntry, excerpt: string): string {
  return `# Summary · ${note.titleOverride || 'Note'}

> [!summary]
> ${excerpt.trim().slice(0, 400) || '…'}

## Key takeaways
- 

## Must remember
> [!remember]

`
}

export function buildRevisionSheet(excerpt: string): string {
  return `# Revision sheet

## Cue
${excerpt.trim().slice(0, 200)}

## Answer
==…==

## Memory trick

`
}

export function derivedNoteBlocks(markdown: string): VideoNoteBlock[] {
  return [emptyTextBlock(markdown)]
}

export function sourceRefForNote(note: VideoNoteEntry): NoteSourceRef[] {
  return [
    ...(note.sourceRefs ?? []),
    note.videoId && note.videoId !== STANDALONE_NOTE_VIDEO_ID
      ? {
          type: 'youtube' as const,
          videoId: note.videoId,
          timestampSec: note.timestampSec,
          title: note.titleOverride,
        }
      : null,
  ].filter(Boolean) as NoteSourceRef[]
}

/** Local “study intelligence” suggestions — heuristic, not LLM. */
export function localIntelligenceHints(note: VideoNoteEntry): string[] {
  const text = (note.blocks ?? [])
    .filter((b) => b.type === 'text')
    .map((b) => (b.type === 'text' ? b.text : ''))
    .join('\n')
  const hints: string[] = []
  if (!/==.+==/.test(text)) {
    hints.push('Add cloze marks (==answer==) so Recall Studio can quiz you.')
  }
  if (!/>\s*\[!formula]/i.test(text) && /formula|equation|%/i.test(text)) {
    hints.push('Wrap key formulas in a /formula callout for Progressive reveal.')
  }
  if (!(note.topicIds?.length)) {
    hints.push('Tag a syllabus topic so this note appears in Learning Workspace.')
  }
  if (!note.revision) {
    hints.push('Schedule revision to put this note into spaced practice.')
  }
  if (text.length < 80) {
    hints.push('Expand with an example or common mistake callout.')
  }
  if (/\[\[.+\]\]/.test(text) === false && text.length > 200) {
    hints.push('Link related notes with [[Exact Title]] for the knowledge graph.')
  }
  return hints.slice(0, 5)
}

export function mnemonicStub(concept: string): string {
  const words = concept.trim().split(/\s+/).slice(0, 6)
  if (words.length < 2) return `Memory trick for “${concept.trim()}”: …`
  const acrostic = words.map((w) => w[0]?.toUpperCase() ?? '').join('')
  return `Mnemonic for “${concept.trim()}”: ${acrostic} — invent a phrase that fits.`
}

export function newDerivedId() {
  return newNoteId('gen')
}
