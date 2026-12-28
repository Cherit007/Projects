/**
 * Upsert Gagan Practice King packs into Firestore shared catalog.
 *
 * Source of truth for the website: Firestore
 *   catalog/gaganQbank/questions/{id}
 *
 * Pack TS files under src/data are authoring input for this script only —
 * the web app does not import them at runtime.
 *
 * Auth: Firebase Admin (service account). Set one of:
 *   FIREBASE_SERVICE_ACCOUNT_JSON  — raw JSON string
 *   FIREBASE_SERVICE_ACCOUNT_PATH  — path to JSON key file
 *   GOOGLE_APPLICATION_CREDENTIALS — path to JSON key file
 *
 * Usage:
 *   npm run seed:qbank
 *   npm run seed:qbank:dry
 */

import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { GAGAN_BATCH1_PACKS } from '../src/data/gaganBatch1'
import { GAGAN_BATCH2_PACKS } from '../src/data/gaganBatch2'
import { GAGAN_BATCH3_PACKS } from '../src/data/gaganBatch3'
import { GAGAN_BATCH4_PACKS } from '../src/data/gaganBatch4'
import type { GaganSeedPack } from '../src/data/gaganBatch1'
import { isRetiredCatalogQuestion } from '../src/data/gaganCatalogMeta'

const dryRun = process.argv.includes('--dry-run')

type PackWithBatch = GaganSeedPack & { batch: 1 | 2 | 3 | 4 }

function loadServiceAccount(): Record<string, unknown> | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  if (raw?.trim()) {
    return JSON.parse(raw) as Record<string, unknown>
  }
  const path =
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS
  if (path?.trim()) {
    return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
  }
  return null
}

function gaganSeedQuestionId(packId: string, number: number): string {
  return `${packId}-q${number}`
}

function buildQuestions(packs: PackWithBatch[]) {
  const now = new Date().toISOString()
  const out: Array<Record<string, unknown>> = []
  for (const pack of packs) {
    for (const it of pack.items) {
      out.push({
        id: gaganSeedQuestionId(pack.packId, it.number),
        topicId: pack.topicId,
        packId: pack.packId,
        batch: pack.batch,
        answerKey: it.answerKey,
        stem: it.stem,
        options: it.options,
        explanation: it.explanation || null,
        prompt: `${pack.promptPrefix}${it.number} · ${pack.packId}${
          it.sourceTag ? ` · ${it.sourceTag}` : ''
        }`,
        source: 'catalog',
        imageDataUrl: '',
        createdAt: now,
        updatedAt: now,
      })
    }
  }
  return out
}

async function main() {
  console.log('Loading Gagan packs…')
  const packs: PackWithBatch[] = [
    ...GAGAN_BATCH1_PACKS.map((p) => ({ ...p, batch: 1 as const })),
    ...GAGAN_BATCH2_PACKS.map((p) => ({ ...p, batch: 2 as const })),
    ...GAGAN_BATCH3_PACKS.map((p) => ({ ...p, batch: 3 as const })),
    ...GAGAN_BATCH4_PACKS.map((p) => ({ ...p, batch: 4 as const })),
  ]
  const questions = buildQuestions(packs)
  console.log(
    `Prepared ${questions.length} questions across ${packs.length} packs.`,
  )
  if (dryRun) {
    const byTopic = new Map<string, number>()
    for (const q of questions) {
      const topicId = String(q.topicId)
      byTopic.set(topicId, (byTopic.get(topicId) || 0) + 1)
    }
    for (const [topicId, n] of [...byTopic.entries()].sort()) {
      console.log(`  ${topicId}: ${n}`)
    }
    console.log('Dry run only — no Firestore writes.')
    return
  }

  const sa = loadServiceAccount()
  if (!sa) {
    console.error(`
Missing Firebase Admin credentials.

Export a service account key from Firebase Console → Project settings →
Service accounts → Generate new private key, then:

  export FIREBASE_SERVICE_ACCOUNT_PATH=/path/to/key.json
  # or
  export FIREBASE_SERVICE_ACCOUNT_JSON="$(cat /path/to/key.json)"

Then re-run: npm run seed:qbank

Also publish firestore.rules so signed-in users can read catalog/gaganQbank/**.
`)
    process.exit(1)
  }

  const require = createRequire(import.meta.url)
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const admin = require('firebase-admin') as typeof import('firebase-admin')

  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(sa as admin.ServiceAccount),
    })
  }
  const db = admin.firestore()
  const col = db.collection('catalog').doc('gaganQbank').collection('questions')

  const BATCH_LIMIT = 400
  let written = 0
  for (let i = 0; i < questions.length; i += BATCH_LIMIT) {
    const slice = questions.slice(i, i + BATCH_LIMIT)
    const batch = db.batch()
    for (const q of slice) {
      const { id, ...rest } = q
      batch.set(
        col.doc(String(id)),
        {
          ...rest,
          cloudUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true },
      )
    }
    await batch.commit()
    written += slice.length
    console.log(`Upserted ${written}/${questions.length}`)
  }

  const existing = await col.select().get()
  const retired = existing.docs.filter((d) => isRetiredCatalogQuestion(d.id))
  for (let i = 0; i < retired.length; i += BATCH_LIMIT) {
    const batch = db.batch()
    for (const d of retired.slice(i, i + BATCH_LIMIT)) batch.delete(d.ref)
    await batch.commit()
  }
  if (retired.length) console.log(`Removed ${retired.length} retired questions`)

  await db
    .collection('catalog')
    .doc('gaganQbank')
    .set(
      {
        questionCount: questions.length,
        packCount: packs.length,
        packs: packs.map((p) => ({
          packId: p.packId,
          topicId: p.topicId,
          label: p.label,
          batch: p.batch,
          count: p.items.length,
        })),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true },
    )

  console.log(
    `Done. Catalog ready at catalog/gaganQbank/questions (${questions.length} docs).`,
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
