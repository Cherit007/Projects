/** Derive unused / incorrect / marked status for practice bank filters. */

import {
  scoreAttempt,
  type BankQuestion,
  type PracticeAttempt,
} from './questionBank'

export type QuestionPoolMode = 'all' | 'unused' | 'incorrect' | 'marked'

export type QuestionStatusIndex = {
  seen: Set<string>
  incorrect: Set<string>
  marked: Set<string>
}

/** Build per-question status from attempts (submitted + in-progress marks). */
export function buildQuestionStatusIndex(
  attempts: PracticeAttempt[],
  questions: BankQuestion[],
): QuestionStatusIndex {
  const seen = new Set<string>()
  const incorrect = new Set<string>()
  const marked = new Set<string>()
  const byId = new Map(questions.map((q) => [q.id, q]))

  for (const attempt of attempts) {
    for (const qid of attempt.questionIds) {
      if (!byId.has(qid)) continue
      seen.add(qid)
      const st = attempt.answers[qid]
      if (st?.markedForReview) marked.add(qid)
    }
    if (attempt.status !== 'submitted') continue
    const score = scoreAttempt(attempt, questions)
    for (const row of score.perQuestion) {
      if (!byId.has(row.questionId)) continue
      if (!row.isSkipped && !row.isCorrect) incorrect.add(row.questionId)
      if (row.markedForReview) marked.add(row.questionId)
    }
  }

  return { seen, incorrect, marked }
}

export function filterQuestionsByMode(
  pool: BankQuestion[],
  mode: QuestionPoolMode,
  index: QuestionStatusIndex,
): BankQuestion[] {
  if (mode === 'all') return pool
  if (mode === 'unused') return pool.filter((q) => !index.seen.has(q.id))
  if (mode === 'incorrect') return pool.filter((q) => index.incorrect.has(q.id))
  return pool.filter((q) => index.marked.has(q.id))
}

export function countByMode(
  pool: BankQuestion[],
  index: QuestionStatusIndex,
): Record<QuestionPoolMode, number> {
  return {
    all: pool.length,
    unused: pool.filter((q) => !index.seen.has(q.id)).length,
    incorrect: pool.filter((q) => index.incorrect.has(q.id)).length,
    marked: pool.filter((q) => index.marked.has(q.id)).length,
  }
}
