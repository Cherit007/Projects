/**
 * Pull shared Gagan qbank from Firestore catalog into IndexedDB.
 * Website never imports pack TS files — catalog is the runtime source.
 */

import { collection, getDocs } from 'firebase/firestore'
import { getFirebaseDb } from '../lib/firebase'
import { getCloudUser } from '../lib/cloudSync'
import {
  GAGAN_CATALOG_DOC,
  GAGAN_CATALOG_QUESTIONS,
  GAGAN_CATALOG_ROOT,
  isRetiredCatalogQuestion,
} from '../data/gaganCatalogMeta'
import type { AnswerKey, BankQuestion } from './questionBank'
import { listQuestions, putQuestions } from './questionBankDb'

export type CatalogPullResult = {
  pulled: number
  added: number
  updated: number
  totalCatalog: number
  signedIn: boolean
}

type CatalogRow = {
  topicId?: string
  answerKey?: AnswerKey
  stem?: string
  options?: BankQuestion['options']
  explanation?: string
  prompt?: string
  source?: BankQuestion['source']
  difficulty?: BankQuestion['difficulty']
  createdAt?: string
  updatedAt?: string
  deleted?: boolean
}

let pullInFlight: Promise<CatalogPullResult> | null = null

function rowToQuestion(id: string, raw: CatalogRow): BankQuestion | null {
  if (raw.deleted) return null
  if (!raw.topicId || !raw.answerKey) return null
  const now = new Date().toISOString()
  return {
    id,
    topicId: raw.topicId,
    imageDataUrl: '',
    answerKey: raw.answerKey,
    stem: raw.stem,
    options: raw.options,
    explanation: raw.explanation,
    prompt: raw.prompt,
    source: raw.source === 'seed' ? 'seed' : 'catalog',
    difficulty: raw.difficulty,
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
  }
}

/**
 * Fetch catalog/gaganQbank/questions into IndexedDB.
 * No-op (signedIn:false) when logged out — prior IDB cache still used for drills.
 */
export async function pullCatalogQbank(): Promise<CatalogPullResult> {
  if (pullInFlight) return pullInFlight
  pullInFlight = (async () => {
    const uid = getCloudUser()
    const db = getFirebaseDb()
    if (!uid || !db) {
      return {
        pulled: 0,
        added: 0,
        updated: 0,
        totalCatalog: 0,
        signedIn: false,
      }
    }

    let snap
    try {
      snap = await getDocs(
        collection(
          db,
          GAGAN_CATALOG_ROOT,
          GAGAN_CATALOG_DOC,
          GAGAN_CATALOG_QUESTIONS,
        ),
      )
    } catch (e) {
      const code = (e as { code?: string })?.code
      if (code === 'permission-denied') {
        throw new Error(
          'Firebase rules are missing catalog read access. In exam-tracker run: npx firebase-tools deploy --only firestore:rules (or paste firestore.rules into Firebase Console → Firestore → Rules → Publish), then Pull bank.',
        )
      }
      throw e
    }

    const local = await listQuestions()
    const byId = new Map(local.map((q) => [q.id, q]))
    const upserts: BankQuestion[] = []
    let added = 0
    let updated = 0
    let retired = 0

    for (const row of snap.docs) {
      if (isRetiredCatalogQuestion(row.id)) {
        retired += 1
        continue
      }
      const next = rowToQuestion(row.id, row.data() as CatalogRow)
      if (!next) continue
      const prev = byId.get(row.id)
      if (!prev) {
        upserts.push(next)
        added += 1
        continue
      }
      // Catalog wins for catalog/seed rows; never clobber user photo/OCR uploads
      // that happen to share an id (shouldn't).
      if (prev.source === 'catalog' || prev.source === 'seed') {
        if (
          prev.updatedAt !== next.updatedAt ||
          prev.stem !== next.stem ||
          prev.answerKey !== next.answerKey
        ) {
          upserts.push({
            ...next,
            // Keep any locally hydrated image bytes
            imageDataUrl: prev.imageDataUrl || '',
            solutionImageDataUrl: prev.solutionImageDataUrl,
          })
          updated += 1
        }
      }
    }

    if (upserts.length) {
      await putQuestions(upserts)
    }

    return {
      pulled: snap.size - retired,
      added,
      updated,
      totalCatalog: snap.size - retired,
      signedIn: true,
    }
  })().finally(() => {
    pullInFlight = null
  })

  return pullInFlight
}
