/** Study helpers: cloze extraction from ==highlights==, section→topic mapping. */

import { STEM_ONLY_IMAGE } from '../data/percentageChampionPack'
import type { AnswerKey, BankQuestion } from './questionBank'
import { newId } from './questionBank'
import { canonicalizeVideoSection } from './videoLibrary'
import {
  noteBlocks,
  type VideoNoteBlock,
  type VideoNoteEntry,
} from './videoNotes'

export type ClozeItem = {
  id: string
  /** Sentence / line with _____ where the answer was */
  stem: string
  answer: string
  /** Original line for context */
  sourceLine: string
}

const HIGHLIGHT_RE = /==([^=]+)==/g

/** Map YouTube note section bucket → syllabus topic id. */
export function defaultTopicIdForSection(section: string): string {
  const s = canonicalizeVideoSection(section)
    .toLowerCase()
    .replace(/[·–—_/]+/g, ' ')
  if (s.includes('current')) return 'ga-current'
  if (s.includes('economy') || s.includes('budget')) return 'ga-economy'
  if (
    s.includes('polity') ||
    s.includes('gk static') ||
    s.includes('history') ||
    s.includes('geography') ||
    s.includes('static')
  ) {
    return 'ga-static'
  }
  if (s.includes('banking')) return 'ba-rbi-basics'
  if (s.includes('computer') || s.includes('it')) return 'comp-fundamentals'
  if (s.includes('vocab')) return 'en-vocab'
  if (s.includes('grammar')) return 'en-grammar'
  if (s.includes('rc') || s.includes('reading')) return 'en-rc'
  if (s.includes('puzzle')) return 're-puzzle'
  if (s.includes('reasoning')) return 're-critical'
  if (s.includes('di')) return 'qa-di'
  if (s.includes('number')) return 'qa-number-system'
  if (s.includes('quant') || s.includes('arithmetic')) return 'qa-percent-pl'
  return 'ga-static'
}

export function extractClozesFromText(text: string): ClozeItem[] {
  const out: ClozeItem[] = []
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  for (const line of lines) {
    const matches = [...line.matchAll(HIGHLIGHT_RE)]
    if (!matches.length) continue
    for (const m of matches) {
      const answer = m[1].trim()
      if (!answer) continue
      const stem = line.replace(HIGHLIGHT_RE, '_____').replace(/^#\s+/, '').trim()
      if (!stem.includes('_____')) continue
      out.push({
        id: newId('cloze'),
        stem,
        answer,
        sourceLine: line.trim(),
      })
    }
  }
  return out
}

export function extractClozesFromBlocks(blocks: VideoNoteBlock[]): ClozeItem[] {
  const items: ClozeItem[] = []
  for (const b of blocks) {
    if (b.type === 'text') items.push(...extractClozesFromText(b.text))
  }
  // Dedupe identical stem+answer
  const seen = new Set<string>()
  return items.filter((c) => {
    const k = `${c.stem}::${c.answer}`.toLowerCase()
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

export function extractClozesFromNote(note: VideoNoteEntry): ClozeItem[] {
  return extractClozesFromBlocks(noteBlocks(note))
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const KEYS: AnswerKey[] = ['A', 'B', 'C', 'D']

/** Build a stem MCQ from a cloze, using sibling answers as distractors when possible. */
export function clozeToBankInput(
  cloze: ClozeItem,
  opts: {
    topicId: string
    distractorPool?: string[]
    sourceNoteId?: string
  },
): {
  topicId: string
  imageDataUrl: string
  answerKey: AnswerKey
  prompt?: string
  stem: string
  options: Partial<Record<AnswerKey, string>>
  explanation: string
  source: BankQuestion['source']
  difficulty: 'easy' | 'medium' | 'hard'
} {
  const pool = (opts.distractorPool ?? [])
    .map((s) => s.trim())
    .filter((s) => s && s.toLowerCase() !== cloze.answer.toLowerCase())
  const unique = [...new Set(pool)].slice(0, 8)
  const distractors = shuffle(unique).slice(0, 3)
  while (distractors.length < 3) {
    distractors.push(
      distractors.length === 0
        ? '—'
        : distractors.length === 1
          ? 'Not sure'
          : 'Revise later',
    )
  }
  const choices = shuffle([cloze.answer, ...distractors.slice(0, 3)])
  const options: Partial<Record<AnswerKey, string>> = {}
  let answerKey: AnswerKey = 'A'
  choices.forEach((label, i) => {
    const key = KEYS[i]
    options[key] = label
    if (label === cloze.answer) answerKey = key
  })

  return {
    topicId: opts.topicId,
    imageDataUrl: STEM_ONLY_IMAGE,
    answerKey,
    prompt: 'From your notes — fill the blank',
    stem: cloze.stem,
    options,
    explanation: `Answer: ${cloze.answer}${
      opts.sourceNoteId ? ` · note ${opts.sourceNoteId}` : ''
    }`,
    source: 'note-cloze',
    difficulty: 'medium',
  }
}
