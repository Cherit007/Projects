/** Compare mock scores with an exam cutoff. */

import type { MockScore } from '../hooks/useProgress'

export type CutoffStage = 'prelims' | 'mains'

export type CutoffTarget = {
  score: number
  maxScore: number
  updatedAt: string
}

/** Keyed by `${examId}:${stage}`. */
export type CutoffTargets = Record<string, CutoffTarget>

export const CUTOFF_STAGES: Array<[CutoffStage, string]> = [
  ['prelims', 'Prelims / Tier-I'],
  ['mains', 'Mains / Tier-II'],
]

export function cutoffKey(examId: string, stage: CutoffStage): string {
  return `${examId}:${stage}`
}

export function normalizeCutoffTargets(v: unknown): CutoffTargets {
  if (!v || typeof v !== 'object') return {}
  const out: CutoffTargets = {}
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    const t = raw as Partial<CutoffTarget> | null
    if (!t || typeof t.score !== 'number' || typeof t.maxScore !== 'number') continue
    if (!(t.maxScore > 0) || t.score < 0) continue
    out[k] = {
      score: t.score,
      maxScore: t.maxScore,
      updatedAt: typeof t.updatedAt === 'string' ? t.updatedAt : '',
    }
  }
  return out
}

export function mergeCutoffTargets(local: CutoffTargets, cloud: CutoffTargets) {
  const out = { ...cloud }
  for (const [k, t] of Object.entries(local)) {
    const other = out[k]
    if (!other || t.updatedAt >= other.updatedAt) out[k] = t
  }
  return out
}

/** Pull numeric cutoffs out of free text such as "Prelims OBC ~52–58/125". */
export function parseCutoffText(text: string): Partial<Record<CutoffStage, CutoffTarget>> {
  const out: Partial<Record<CutoffStage, CutoffTarget>> = {}
  for (const part of text.split('·')) {
    const stage: CutoffStage | null = /prelim|\bP1\b|tier[- ]?(1|i)\b/i.test(part)
      ? 'prelims'
      : /mains|\bP2\b|tier[- ]?(2|ii)\b/i.test(part)
        ? 'mains'
        : null
    const m = part.match(/(\d+(?:\.\d+)?)(?:\s*[–-]\s*(\d+(?:\.\d+)?))?\s*\/\s*(\d+(?:\.\d+)?)/)
    if (!stage || !m) continue
    // For a range, aim for the upper end.
    const score = Number(m[2] ?? m[1])
    const maxScore = Number(m[3])
    if (maxScore > 0 && score <= maxScore) {
      out[stage] = { score, maxScore, updatedAt: '' }
    }
  }
  return out
}

export function resolveCutoff(
  examId: string,
  stage: CutoffStage,
  cutoffText: string,
  saved: CutoffTargets,
): CutoffTarget | null {
  return saved[cutoffKey(examId, stage)] ?? parseCutoffText(cutoffText)[stage] ?? null
}

export type CutoffGap = {
  points: Array<{ id: string; date: string; score: number }>
  latest: number
  average: number
  /** Marks still needed; negative means above the cutoff. */
  gap: number
}

export function cutoffGap(
  mocks: MockScore[],
  examId: string,
  stage: CutoffStage,
  target: CutoffTarget,
): CutoffGap | null {
  const points = mocks
    .filter((m) => m.examId === examId && m.stage === stage && m.maxScore > 0)
    .reverse()
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-8)
    .map((m) => ({
      id: m.id,
      date: m.date,
      score: Math.round((m.score / m.maxScore) * target.maxScore * 100) / 100,
    }))
  if (!points.length) return null
  const recent = points.slice(-3)
  const average =
    Math.round((recent.reduce((n, p) => n + p.score, 0) / recent.length) * 100) / 100
  return {
    points,
    latest: points[points.length - 1]!.score,
    average,
    gap: Math.round((target.score - average) * 100) / 100,
  }
}
