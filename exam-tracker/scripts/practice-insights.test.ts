import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cutoffGap, parseCutoffText } from '../src/utils/cutoffGap'
import {
  buildSimulationAttempt,
  catchUpSections,
  missingSections,
  openSection,
  SIMULATION_TEMPLATES,
} from '../src/utils/examSimulation'
import { buildReviewQueue, paceBuckets } from '../src/utils/practiceInsights'
import {
  DEFAULT_PRACTICE_CONFIG,
  emptyAttemptState,
  scoreAttempt,
  type AnswerKey,
  type BankQuestion,
  type PracticeAttempt,
} from '../src/utils/questionBank'
import { matchesExamFilter, questionExamTag } from '../src/utils/questionExamTag'

const DAY = 86_400_000
const T0 = Date.parse('2026-12-01T00:00:00Z')

const q = (id: string, topicId = 'qa-percentage', extra: Partial<BankQuestion> = {}): BankQuestion => ({
  id,
  topicId,
  imageDataUrl: '',
  answerKey: 'A',
  stem: id,
  createdAt: '',
  updatedAt: '',
  ...extra,
})

function attempt(day: number, choice: AnswerKey | null, extra = {}): PracticeAttempt {
  const at = new Date(T0 + day * DAY).toISOString()
  return {
    id: `a${day}`,
    topicId: 'qa-percentage',
    topicTitle: 'P',
    config: { ...DEFAULT_PRACTICE_CONFIG, questionCount: 1, durationSec: 60 },
    questionIds: ['q1'],
    answers: { q1: { ...emptyAttemptState(), choice, timeSpentMs: 90_000, ...extra } },
    startedAt: at,
    endsAt: at,
    submittedAt: at,
    status: 'submitted',
  }
}

test('review queue schedules and clears mistakes', () => {
  const bank = [q('q1')]
  const miss = attempt(0, 'B')
  assert.equal(buildReviewQueue([miss], bank).get('q1')?.dueAt, T0 + DAY)
  const once = buildReviewQueue([attempt(1, 'A'), miss], bank).get('q1')
  assert.equal(once?.dueAt, T0 + 4 * DAY)
  assert.equal(buildReviewQueue([miss, attempt(1, 'A'), attempt(4, 'A')], bank).size, 0)
  assert.equal(buildReviewQueue([attempt(0, null)], bank).size, 0)
  assert.equal(buildReviewQueue([attempt(0, null, { mistakeReason: 'time' })], bank).size, 1)
})

test('pace buckets', () => {
  assert.equal(paceBuckets(attempt(0, 'B'), [q('q1')]).slowWrong, 1)
})

test('exam tags use the cycle year', () => {
  const tagged = q('x', 'qa-algebra', { prompt: 'Alg Q1 · pack · SSC CGL MAINS 2020 {29 Jan. 2022}' })
  assert.deepEqual(questionExamTag(tagged), { exam: 'SSC CGL', year: 2020 })
  assert.ok(matchesExamFilter(q('y'), { exam: 'unknown', year: 'all' }))
  assert.ok(!matchesExamFilter(tagged, { exam: 'SSC CGL', year: '2019' }))
})

test('simulation sections advance and score per section', () => {
  const bank: BankQuestion[] = []
  for (const t of ['qa-percentage', 'qa-di', 're-puzzle', 'en-rc']) {
    for (let i = 0; i < 40; i++) bank.push(q(`${t}-${i}`, t))
  }
  const tpl = SIMULATION_TEMPLATES.find((t) => t.id === 'ibpspo-pre')!
  assert.equal(missingSections(tpl, bank).length, 0)
  const a = openSection(buildSimulationAttempt(tpl, bank, new Set()), 0, T0)
  assert.equal(new Set(a.questionIds).size, 100)
  const later = catchUpSections(a, T0 + 25 * 60_000)!
  assert.equal(later.simulation?.active, 1)
  assert.equal(catchUpSections(a, T0 + 61 * 60_000), null)
  for (const id of a.questionIds) a.answers[id] = { ...a.answers[id]!, choice: 'A' }
  const s = scoreAttempt(a, bank)
  assert.equal(s.marks, 100)
  assert.equal(s.maxMarks, 100)
})

test('cutoff parsing and gap', () => {
  assert.equal(parseCutoffText('Expected Prelims OBC ~52–58/125').prelims?.score, 58)
  const rbi = parseCutoffText('P1 OBC 99/200 (UR 108.75) · P2 shortlist 164.25/300 · Final 218/375')
  assert.equal(rbi.mains?.maxScore, 300)
  const mock = { id: 'm', examId: 'e', source: '', score: 20, maxScore: 50, date: '2026-12-01', note: '', stage: 'prelims' as const }
  const gap = cutoffGap([mock, { ...mock, id: 's', stage: 'sectional' }], 'e', 'prelims', { score: 50, maxScore: 100, updatedAt: '' })
  assert.equal(gap?.gap, 10)
  assert.equal(gap?.points.length, 1)
})
