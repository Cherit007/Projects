/**
 * Ensure Gagan Practice King seed packs live in IndexedDB (and sync to Firebase).
 * Pack TS files are the authoring source; runtime drills always read the DB.
 */

import { GAGAN_BATCH1_PACKS } from '../data/gaganBatch1'
import { GAGAN_BATCH2_PACKS } from '../data/gaganBatch2'
import { GAGAN_BATCH3_PACKS } from '../data/gaganBatch3'
import { STEM_ONLY_IMAGE } from '../data/percentageChampionPack'
import type { BankQuestion } from './questionBank'
import { listQuestions, putQuestions } from './questionBankDb'
import { scheduleQbankCloudSave } from './qbankCloudSync'

const ALL_GAGAN_PACKS = [
  ...GAGAN_BATCH1_PACKS,
  ...GAGAN_BATCH2_PACKS,
  ...GAGAN_BATCH3_PACKS,
]

/** Stable id so re-runs / devices merge instead of duplicating. */
export function gaganSeedQuestionId(packId: string, number: number): string {
  return `${packId}-q${number}`
}

function buildSeedQuestions(): BankQuestion[] {
  const now = new Date().toISOString()
  const out: BankQuestion[] = []
  for (const pack of ALL_GAGAN_PACKS) {
    for (const it of pack.items) {
      out.push({
        id: gaganSeedQuestionId(pack.packId, it.number),
        topicId: pack.topicId,
        imageDataUrl: STEM_ONLY_IMAGE,
        answerKey: it.answerKey,
        stem: it.stem,
        options: it.options,
        explanation: it.explanation,
        source: 'seed',
        prompt: `${pack.promptPrefix}${it.number} · ${pack.packId}${
          it.sourceTag ? ` · ${it.sourceTag}` : ''
        }`,
        createdAt: now,
        updatedAt: now,
      })
    }
  }
  return out
}

export type GaganSeedEnsureResult = {
  added: number
  totalSeed: number
  already: number
}

let ensureInFlight: Promise<GaganSeedEnsureResult> | null = null

/**
 * Upsert any missing Gagan seed questions into IndexedDB, then schedule
 * Firebase sync when signed in. Safe to call on Practice mount / before drills.
 */
export async function ensureGaganSeedsInDb(): Promise<GaganSeedEnsureResult> {
  if (ensureInFlight) return ensureInFlight
  ensureInFlight = (async () => {
    const seeds = buildSeedQuestions()
    const local = await listQuestions()
    const byId = new Map(local.map((q) => [q.id, q]))
    // Also treat legacy random-id seeds (same pack+number in prompt) as present
    const legacyKeys = new Set<string>()
    for (const q of local) {
      if (q.source !== 'seed' || !q.prompt) continue
      for (const pack of ALL_GAGAN_PACKS) {
        if (q.topicId !== pack.topicId) continue
        if (!q.prompt.includes(pack.packId) && !q.prompt.startsWith(pack.promptPrefix))
          continue
        const m = q.prompt.match(
          new RegExp(
            `${pack.promptPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\d+)`,
          ),
        )
        if (m) legacyKeys.add(`${pack.packId}:${m[1]}`)
      }
    }

    const missing: BankQuestion[] = []
    for (const q of seeds) {
      if (byId.has(q.id)) continue
      const packId = q.id.replace(/-q\d+$/, '')
      const n = q.id.match(/-q(\d+)$/)?.[1]
      if (n && legacyKeys.has(`${packId}:${n}`)) continue
      missing.push(q)
    }

    if (missing.length) {
      await putQuestions(missing)
      scheduleQbankCloudSave()
    }

    return {
      added: missing.length,
      totalSeed: seeds.length,
      already: seeds.length - missing.length,
    }
  })().finally(() => {
    ensureInFlight = null
  })

  return ensureInFlight
}
