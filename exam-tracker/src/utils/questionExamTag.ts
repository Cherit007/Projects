/** Exam and year metadata for practice questions. */

import type { BankQuestion } from './questionBank'

export const UNKNOWN_TAG = 'unknown'

const KNOWN_EXAMS: Array<[RegExp, string]> = [
  [/\bCGL\b/i, 'SSC CGL'],
  [/\bCHSL\b/i, 'SSC CHSL'],
  [/\bCPO\b/i, 'SSC CPO'],
  [/\bMTS\b/i, 'SSC MTS'],
  [/\bIBPS\s*PO\b/i, 'IBPS PO'],
  [/\bIBPS\s*SO\b/i, 'IBPS SO'],
  [/\bSBI\s*PO\b/i, 'SBI PO'],
  [/\bRBI\b/i, 'RBI'],
  [/\bSEBI\b/i, 'SEBI'],
  [/\bNABARD\b/i, 'NABARD'],
  [/\bRRB\b/i, 'RRB'],
]

export type ExamTag = { exam: string | null; year: number | null }

/**
 * Reads the exam and cycle year from a source tag such as
 * "SSC CGL MAINS 2020 {29 Jan. 2022}". The first year is the cycle year.
 */
export function parseExamTag(tag: string): ExamTag {
  const exam = KNOWN_EXAMS.find(([re]) => re.test(tag))?.[1] ?? null
  const year = tag.match(/\b(19[89]\d|20\d\d)\b/)?.[1]
  return { exam, year: exam && year ? Number(year) : null }
}

export function questionExamTag(q: BankQuestion): ExamTag {
  if (q.examTag || q.examYear) {
    return { exam: q.examTag || null, year: q.examYear ?? null }
  }
  // Catalog prompts look like "Alg Q12 · pack-id · SSC CGL MAINS 2019".
  const parts = (q.prompt ?? '').split(' · ')
  if (parts.length < 3) return { exam: null, year: null }
  return parseExamTag(parts.slice(2).join(' · '))
}

export type ExamFilter = { exam: string; year: string }

export function matchesExamFilter(q: BankQuestion, f: ExamFilter): boolean {
  if (f.exam === 'all' && f.year === 'all') return true
  const tag = questionExamTag(q)
  if (f.exam !== 'all' && (tag.exam ?? UNKNOWN_TAG) !== f.exam) return false
  if (f.year !== 'all' && String(tag.year ?? UNKNOWN_TAG) !== f.year) return false
  return true
}

export function examFilterOptions(questions: BankQuestion[], exam: string) {
  const exams = new Map<string, number>()
  const years = new Map<string, number>()
  for (const q of questions) {
    const tag = questionExamTag(q)
    const e = tag.exam ?? UNKNOWN_TAG
    exams.set(e, (exams.get(e) ?? 0) + 1)
    if (exam !== 'all' && e !== exam) continue
    const y = String(tag.year ?? UNKNOWN_TAG)
    years.set(y, (years.get(y) ?? 0) + 1)
  }
  const unknownLast = (a: string, b: string) =>
    Number(a === UNKNOWN_TAG) - Number(b === UNKNOWN_TAG)
  return {
    exams: [...exams.entries()].sort(
      ([a], [b]) => unknownLast(a, b) || a.localeCompare(b),
    ),
    years: [...years.entries()].sort(
      ([a], [b]) => unknownLast(a, b) || b.localeCompare(a),
    ),
  }
}
