/** Mistake review queue and speed/accuracy analysis derived from attempts. */

import {
  scoreAttempt,
  type BankQuestion,
  type MistakeReason,
  type PracticeAttempt,
} from './questionBank'

const DAY = 24 * 60 * 60 * 1000

export const MISTAKE_REASONS: Array<[MistakeReason, string]> = [
  ['concept', 'Concept'],
  ['silly', 'Silly'],
  ['time', 'Time'],
]

export type ReviewItem = {
  questionId: string
  /** Epoch ms when the question is due again. */
  dueAt: number
  /** Correct answers in a row since the last miss. */
  streak: number
  reason?: MistakeReason
}

function submittedInOrder(attempts: PracticeAttempt[]): PracticeAttempt[] {
  return attempts
    .filter((a) => a.status === 'submitted')
    .sort((a, b) =>
      (a.submittedAt ?? a.startedAt).localeCompare(b.submittedAt ?? b.startedAt),
    )
}

function submittedMs(a: PracticeAttempt): number {
  return new Date(a.submittedAt ?? a.startedAt).getTime()
}

/**
 * A wrong answer (or a skipped one tagged with a reason) enters the queue and
 * is due after 1 day. One correct answer pushes it 3 days out; a second
 * correct answer in a row clears it.
 */
export function buildReviewQueue(
  attempts: PracticeAttempt[],
  questions: BankQuestion[],
): Map<string, ReviewItem> {
  const byId = new Map(questions.map((q) => [q.id, q]))
  const queue = new Map<string, ReviewItem>()
  for (const attempt of submittedInOrder(attempts)) {
    const at = submittedMs(attempt)
    for (const qid of attempt.questionIds) {
      const q = byId.get(qid)
      const st = attempt.answers[qid]
      if (!q || !st) continue
      const missed =
        st.choice == null ? Boolean(st.mistakeReason) : st.choice !== q.answerKey
      if (missed) {
        queue.set(qid, {
          questionId: qid,
          dueAt: at + DAY,
          streak: 0,
          reason: st.mistakeReason,
        })
        continue
      }
      const item = queue.get(qid)
      if (!item || st.choice == null) continue
      if (item.streak >= 1) queue.delete(qid)
      else queue.set(qid, { ...item, streak: item.streak + 1, dueAt: at + 3 * DAY })
    }
  }
  return queue
}

export function dueReviewIds(
  queue: Map<string, ReviewItem>,
  now = Date.now(),
): Set<string> {
  const out = new Set<string>()
  for (const item of queue.values()) {
    if (item.dueAt <= now) out.add(item.questionId)
  }
  return out
}

/** Target time per question in ms. */
export function targetMsFor(attempt: PracticeAttempt, index: number): number {
  const section = attempt.simulation?.sections.find(
    (s) => index >= s.start && index < s.start + s.count,
  )
  if (section) return (section.durationSec * 1000) / Math.max(1, section.count)
  return (attempt.config.durationSec * 1000) / Math.max(1, attempt.questionIds.length)
}

export type PaceBuckets = {
  fastRight: number
  slowRight: number
  rushedWrong: number
  slowWrong: number
  skipped: number
  targetMs: number
}

export function paceBuckets(
  attempt: PracticeAttempt,
  questions: BankQuestion[],
): PaceBuckets {
  const score = scoreAttempt(attempt, questions)
  const out: PaceBuckets = {
    fastRight: 0,
    slowRight: 0,
    rushedWrong: 0,
    slowWrong: 0,
    skipped: 0,
    targetMs: Math.round(
      (attempt.config.durationSec * 1000) / Math.max(1, attempt.questionIds.length),
    ),
  }
  score.perQuestion.forEach((row, i) => {
    if (row.isSkipped) {
      out.skipped += 1
      return
    }
    const slow = row.timeSpentMs > targetMsFor(attempt, i)
    if (row.isCorrect) out[slow ? 'slowRight' : 'fastRight'] += 1
    else out[slow ? 'slowWrong' : 'rushedWrong'] += 1
  })
  return out
}

export type TopicInsight = {
  topicId: string
  seen: number
  correct: number
  wrong: number
  skipped: number
  accuracy: number
  avgMs: number
  skipRate: number
  /** Average time as a multiple of the target time. */
  paceRatio: number
}

export type AttemptTrend = {
  id: string
  title: string
  date: string
  accuracy: number
  avgMs: number
}

export function practiceInsights(
  attempts: PracticeAttempt[],
  questions: BankQuestion[],
): { topics: TopicInsight[]; trend: AttemptTrend[]; reasons: Record<MistakeReason, number> } {
  const byId = new Map(questions.map((q) => [q.id, q]))
  const acc = new Map<
    string,
    { seen: number; correct: number; wrong: number; skipped: number; ms: number; ratio: number }
  >()
  const reasons: Record<MistakeReason, number> = { concept: 0, silly: 0, time: 0 }
  const trend: AttemptTrend[] = []

  for (const attempt of submittedInOrder(attempts)) {
    const known = attempt.questionIds
      .map((id) => byId.get(id))
      .filter((q): q is BankQuestion => Boolean(q))
    const score = scoreAttempt(attempt, known)
    trend.push({
      id: attempt.id,
      title: attempt.topicTitle,
      date: attempt.submittedAt ?? attempt.startedAt,
      accuracy: score.accuracy,
      avgMs: score.avgTimeMs,
    })
    score.perQuestion.forEach((row, i) => {
      const q = byId.get(row.questionId)
      if (!q) return
      const reason = attempt.answers[row.questionId]?.mistakeReason
      if (reason) reasons[reason] += 1
      const t = acc.get(q.topicId) ?? {
        seen: 0,
        correct: 0,
        wrong: 0,
        skipped: 0,
        ms: 0,
        ratio: 0,
      }
      t.seen += 1
      if (row.isSkipped) t.skipped += 1
      else {
        if (row.isCorrect) t.correct += 1
        else t.wrong += 1
        t.ms += row.timeSpentMs
        t.ratio += row.timeSpentMs / Math.max(1, targetMsFor(attempt, i))
      }
      acc.set(q.topicId, t)
    })
  }

  const topics = [...acc.entries()].map(([topicId, t]) => {
    const answered = t.correct + t.wrong
    return {
      topicId,
      seen: t.seen,
      correct: t.correct,
      wrong: t.wrong,
      skipped: t.skipped,
      accuracy: answered ? Math.round((t.correct / answered) * 100) : 0,
      avgMs: answered ? Math.round(t.ms / answered) : 0,
      skipRate: Math.round((t.skipped / t.seen) * 100),
      paceRatio: answered ? t.ratio / answered : 0,
    }
  })
  topics.sort((a, b) => b.paceRatio - a.paceRatio)
  return { topics, trend: trend.slice(-10), reasons }
}

/** Up to three topics where answers take longest relative to target. */
export function slowTopicIds(topics: TopicInsight[]): string[] {
  return topics
    .filter((t) => t.correct + t.wrong >= 3 && t.paceRatio > 1)
    .slice(0, 3)
    .map((t) => t.topicId)
}
