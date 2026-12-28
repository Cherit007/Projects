/** Exam-pattern simulations with separately timed sections. */

import { isRetiredCatalogQuestion } from '../data/gaganCatalogMeta'
import { TOPICS } from '../data/topics'
import { topicWeight } from '../data/topicWeights'
import type { TopicArea } from '../data/types'
import type { SectionKey } from './prepAnalytics'
import {
  emptyAttemptState,
  newId,
  shuffleInPlace,
  type AttemptScore,
  type AttemptSection,
  type BankQuestion,
  type PracticeAttempt,
} from './questionBank'

export type SimulationSection = {
  name: string
  areas: TopicArea[]
  sectionKey: SectionKey
  count: number
  minutes: number
  marksCorrect: number
  marksWrong: number
}

export type SimulationTemplate = {
  id: string
  title: string
  examId: string
  stage: 'prelims' | 'mains' | 'sectional'
  sections: SimulationSection[]
}

function section(
  name: string,
  areas: TopicArea[],
  sectionKey: SectionKey,
  count: number,
  minutes: number,
  marksCorrect: number,
  marksWrong: number,
): SimulationSection {
  return { name, areas, sectionKey, count, minutes, marksCorrect, marksWrong }
}

const tier1 = [
  section('Reasoning', ['reasoning'], 'reasoning', 25, 15, 2, 0.5),
  section('General Awareness', ['ga'], 'ga', 25, 15, 2, 0.5),
  section('Quantitative Aptitude', ['quant'], 'quant', 25, 15, 2, 0.5),
  section('English', ['english'], 'english', 25, 15, 2, 0.5),
]
const tier2 = [
  section('Mathematical Abilities', ['quant'], 'quant', 30, 30, 3, 1),
  section('Reasoning', ['reasoning'], 'reasoning', 30, 30, 3, 1),
  section('English', ['english'], 'english', 45, 40, 3, 1),
  section('General Awareness', ['ga'], 'ga', 25, 20, 3, 1),
  section('Computer Knowledge', ['computer'], 'itPk', 20, 15, 3, 1),
]
const bank = (name: string, area: TopicArea, key: SectionKey, n: number, marks: number) =>
  section(name, [area], key, n, 20, marks / n, marks / n / 4)
const ibpsPo = [
  bank('English', 'english', 'english', 30, 30),
  bank('Quantitative Aptitude', 'quant', 'quant', 35, 30),
  bank('Reasoning', 'reasoning', 'reasoning', 35, 40),
]

export const SIMULATION_TEMPLATES: SimulationTemplate[] = [
  {
    id: 'cgl-t1-quant',
    title: 'SSC CGL Tier-I · Quant',
    examId: 'ssccgl',
    stage: 'sectional',
    sections: [tier1[2]!],
  },
  {
    id: 'cgl-t2-maths',
    title: 'SSC CGL Tier-II · Maths',
    examId: 'ssccgl',
    stage: 'sectional',
    sections: [tier2[0]!],
  },
  {
    id: 'ibpspo-pre-quant',
    title: 'IBPS PO Prelims · Quant',
    examId: 'ibpspo',
    stage: 'sectional',
    sections: [ibpsPo[1]!],
  },
  {
    id: 'cgl-t1',
    title: 'SSC CGL Tier-I · Full paper',
    examId: 'ssccgl',
    stage: 'prelims',
    sections: tier1,
  },
  {
    id: 'cgl-t2',
    title: 'SSC CGL Tier-II · Paper-I',
    examId: 'ssccgl',
    stage: 'mains',
    sections: tier2,
  },
  {
    id: 'ibpspo-pre',
    title: 'IBPS PO Prelims · Full paper',
    examId: 'ibpspo',
    stage: 'prelims',
    sections: ibpsPo,
  },
]

const AREA_BY_TOPIC = new Map(TOPICS.map((t) => [t.id, t.area]))

export function sectionPool(
  s: SimulationSection,
  questions: BankQuestion[],
): BankQuestion[] {
  return questions.filter((q) => {
    const area = AREA_BY_TOPIC.get(q.topicId)
    return area != null && s.areas.includes(area) && !isRetiredCatalogQuestion(q.id)
  })
}

/** Sections that don't have enough questions in the bank. */
export function missingSections(
  t: SimulationTemplate,
  questions: BankQuestion[],
): Array<{ name: string; have: number; need: number }> {
  return t.sections
    .map((s) => ({ name: s.name, have: sectionPool(s, questions).length, need: s.count }))
    .filter((s) => s.have < s.need)
}

/** Weighted round-robin across topics, unseen questions first. */
export function pickBalanced(
  pool: BankQuestion[],
  count: number,
  examId: string,
  seen: Set<string>,
): BankQuestion[] {
  const byTopic = new Map<string, BankQuestion[]>()
  for (const q of shuffleInPlace([...pool])) {
    const list = byTopic.get(q.topicId) ?? []
    list.push(q)
    byTopic.set(q.topicId, list)
  }
  const topics = shuffleInPlace([...byTopic.entries()]).map(([id, list]) => ({
    weight: Math.max(0.1, topicWeight(examId, id)),
    taken: 0,
    list: [
      ...list.filter((q) => !seen.has(q.id)),
      ...list.filter((q) => seen.has(q.id)),
    ],
  }))
  const out: BankQuestion[] = []
  while (out.length < count) {
    const open = topics.filter((t) => t.taken < t.list.length)
    if (!open.length) break
    const fresh = open.filter((t) => !seen.has(t.list[t.taken]!.id))
    const next = (fresh.length ? fresh : open).reduce((best, t) =>
      (t.taken + 1) / t.weight < (best.taken + 1) / best.weight ? t : best,
    )
    out.push(next.list[next.taken]!)
    next.taken += 1
  }
  return out
}

export function buildSimulationAttempt(
  t: SimulationTemplate,
  questions: BankQuestion[],
  seen: Set<string>,
): PracticeAttempt {
  const sections: AttemptSection[] = []
  const ids: string[] = []
  for (const s of t.sections) {
    const picked = pickBalanced(sectionPool(s, questions), s.count, t.examId, seen)
    if (picked.length < s.count) {
      throw new Error(`Not enough ${s.name} questions (${picked.length}/${s.count}).`)
    }
    sections.push({
      name: s.name,
      area: s.sectionKey,
      start: ids.length,
      count: s.count,
      durationSec: s.minutes * 60,
      marksCorrect: s.marksCorrect,
      marksWrong: s.marksWrong,
    })
    ids.push(...picked.map((q) => q.id))
  }
  const durationSec = sections.reduce((n, s) => n + s.durationSec, 0)
  const now = new Date()
  const first = sections[0]!
  return {
    id: newId('att'),
    topicId: `sim:${t.id}`,
    topicTitle: t.title,
    config: {
      questionCount: ids.length,
      durationSec,
      marksCorrect: first.marksCorrect,
      marksWrong: first.marksWrong,
      shuffle: true,
    },
    questionIds: ids,
    answers: Object.fromEntries(ids.map((id) => [id, emptyAttemptState()])),
    startedAt: now.toISOString(),
    endsAt: new Date(now.getTime() + durationSec * 1000).toISOString(),
    status: 'in_progress',
    simulation: {
      templateId: t.id,
      examId: t.examId,
      stage: t.stage,
      sections,
      active: 0,
    },
  }
}

/** Open section `index` and start its timer. */
export function openSection(
  attempt: PracticeAttempt,
  index: number,
  startMs = Date.now(),
): PracticeAttempt {
  const sim = attempt.simulation
  if (!sim) return attempt
  const s = sim.sections[index]!
  const sectionEndsAt = new Date(startMs + s.durationSec * 1000).toISOString()
  const rest = sim.sections.slice(index).reduce((n, x) => n + x.durationSec, 0)
  const firstId = attempt.questionIds[s.start]!
  return {
    ...attempt,
    endsAt: new Date(startMs + rest * 1000).toISOString(),
    answers: {
      ...attempt.answers,
      [firstId]: { ...(attempt.answers[firstId] ?? emptyAttemptState()), visited: true },
    },
    simulation: { ...sim, active: index, sectionEndsAt },
  }
}

/**
 * Advance past every section whose time ran out. Returns null once the last
 * section has ended.
 */
export function catchUpSections(
  attempt: PracticeAttempt,
  now = Date.now(),
): PracticeAttempt | null {
  let cur = attempt
  while (cur.simulation?.sectionEndsAt) {
    const end = new Date(cur.simulation.sectionEndsAt).getTime()
    if (end > now) return cur
    const next = cur.simulation.active + 1
    if (next >= cur.simulation.sections.length) return null
    cur = openSection(cur, next, end)
  }
  return cur
}

export function sectionResults(attempt: PracticeAttempt, score: AttemptScore) {
  return (attempt.simulation?.sections ?? []).map((s) => {
    const rows = score.perQuestion.slice(s.start, s.start + s.count)
    const correct = rows.filter((r) => r.isCorrect).length
    const wrong = rows.filter((r) => !r.isCorrect && !r.isSkipped).length
    const answered = correct + wrong
    return {
      name: s.name,
      key: s.area as SectionKey,
      correct,
      wrong,
      skipped: s.count - answered,
      marks: Math.round((correct * s.marksCorrect - wrong * s.marksWrong) * 100) / 100,
      maxMarks: Math.round(s.count * s.marksCorrect * 100) / 100,
      accuracy: answered ? Math.round((correct / answered) * 100) : 0,
    }
  })
}

export function formatMarks(n: number): string {
  return String(Math.round(n * 100) / 100)
}
