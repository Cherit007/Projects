/**
 * Firebase sync for practice question bank + attempts.
 * Question/solution images go to Storage; Firestore holds text + paths.
 */

import {
  collection,
  doc,
  getDocs,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore'
import { getBlob, ref, uploadBytes } from 'firebase/storage'
import { getFirebaseDb, getFirebaseStorage } from '../lib/firebase'
import { getCloudUser } from '../lib/cloudSync'
import type { BankQuestion, PracticeAttempt } from './questionBank'
import {
  listAttempts,
  listQuestions,
  putAttempt,
  putQuestions,
} from './questionBankDb'

type CloudQuestion = Omit<BankQuestion, 'imageDataUrl' | 'solutionImageDataUrl'> & {
  imageDataUrl?: string
  solutionImageDataUrl?: string
  imagePath?: string
  solutionImagePath?: string
  deleted?: boolean
}

let qTimer: ReturnType<typeof setTimeout> | null = null

async function dataUrlToBlob(dataUrl: string): Promise<Blob | null> {
  if (!dataUrl?.startsWith('data:')) return null
  try {
    const res = await fetch(dataUrl)
    return await res.blob()
  } catch {
    return null
  }
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(blob)
  })
}

async function uploadImage(
  uid: string,
  questionId: string,
  kind: 'image' | 'solution',
  dataUrl: string | undefined,
): Promise<string | undefined> {
  if (!dataUrl?.startsWith('data:')) return undefined
  const storage = getFirebaseStorage()
  if (!storage) return undefined
  const blob = await dataUrlToBlob(dataUrl)
  if (!blob) return undefined
  // Rules require image/* — empty/octet-stream blobs get storage/unknown
  const contentType =
    blob.type && blob.type.startsWith('image/')
      ? blob.type
      : 'image/jpeg'
  const path = `users/${uid}/qbank/${questionId}/${kind}`
  try {
    await uploadBytes(ref(storage, path), blob, { contentType })
    return path
  } catch (e) {
    console.warn('Qbank Storage upload failed', path, e)
    return undefined
  }
}

/** Firestore rejects `undefined` field values. */
function stripUndefinedDeep<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as T
  }
  // Never walk FieldValue / Timestamp / Date — Object.entries corrupts them
  const proto = Object.getPrototypeOf(value)
  if (proto !== Object.prototype && proto !== null) return value
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === undefined) continue
    out[k] = stripUndefinedDeep(v)
  }
  return out as T
}

/** Paths that 404'd — never hammer Storage again this session. */
const missingStoragePaths = new Set<string>()

async function downloadImage(path: string | undefined): Promise<string> {
  if (!path) return ''
  if (missingStoragePaths.has(path)) return ''
  const storage = getFirebaseStorage()
  if (!storage) return ''
  try {
    const blob = await getBlob(ref(storage, path))
    return await blobToDataUrl(blob)
  } catch (e) {
    const code = (e as { code?: string })?.code ?? ''
    const msg = e instanceof Error ? e.message : String(e)
    if (
      code === 'storage/object-not-found' ||
      /object-not-found|404|Not Found/i.test(msg)
    ) {
      missingStoragePaths.add(path)
    }
    return ''
  }
}

/**
 * Pull Storage bytes for questions that only have imagePath stubs.
 * Call when opening practice — never during Sync (avoids 404 storms).
 */
export async function ensureQuestionImages(
  questions: BankQuestion[],
): Promise<BankQuestion[]> {
  const out: BankQuestion[] = []
  let changed = false
  for (const q of questions) {
    let imageDataUrl = q.imageDataUrl
    let solutionImageDataUrl = q.solutionImageDataUrl
    if (!imageDataUrl?.startsWith('data:') && q.imagePath) {
      const dl = await downloadImage(q.imagePath)
      if (dl) {
        imageDataUrl = dl
        changed = true
      }
    }
    if (!solutionImageDataUrl?.startsWith('data:') && q.solutionImagePath) {
      const dl = await downloadImage(q.solutionImagePath)
      if (dl) {
        solutionImageDataUrl = dl
        changed = true
      }
    }
    out.push({
      ...q,
      imageDataUrl: imageDataUrl || '',
      ...(solutionImageDataUrl
        ? { solutionImageDataUrl }
        : {}),
    })
  }
  if (changed) {
    try {
      await putQuestions(out)
    } catch (e) {
      console.warn('Could not persist hydrated qbank images', e)
    }
  }
  return out
}

function isSharedCatalogQuestion(q: BankQuestion): boolean {
  return q.source === 'catalog' || q.source === 'seed'
}

export async function pushQuestionsToCloud(
  questions?: BankQuestion[],
): Promise<number> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return 0
  // Shared Gagan catalog lives under catalog/gaganQbank — never copy into user docs
  const list = (questions ?? (await listQuestions())).filter(
    (q) => !isSharedCatalogQuestion(q),
  )
  let n = 0
  for (const q of list) {
    const imagePath = await uploadImage(uid, q.id, 'image', q.imageDataUrl)
    const solutionImagePath = await uploadImage(
      uid,
      q.id,
      'solution',
      q.solutionImageDataUrl,
    )
    const {
      imageDataUrl: _i,
      solutionImageDataUrl: _s,
      ...meta
    } = q
    // Text meta still syncs even if Storage upload fails (rules / CORS)
    await setDoc(
      doc(db, 'users', uid, 'questions', q.id),
      stripUndefinedDeep({
        ...meta,
        ...(imagePath ? { imagePath } : {}),
        ...(solutionImagePath ? { solutionImagePath } : {}),
        // Keep tiny text-only payloads; never write megabyte dataURLs
        imageDataUrl: q.imageDataUrl?.startsWith('data:')
          ? ''
          : q.imageDataUrl || '',
        solutionImageDataUrl: q.solutionImageDataUrl?.startsWith('data:')
          ? ''
          : q.solutionImageDataUrl || '',
        deleted: false,
        cloudUpdatedAt: serverTimestamp(),
      }),
      { merge: true },
    )
    n += 1
  }
  return n
}

export async function pushAttemptsToCloud(
  attempts?: PracticeAttempt[],
): Promise<number> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return 0
  const list = attempts ?? (await listAttempts())
  let n = 0
  for (const a of list) {
    await setDoc(
      doc(db, 'users', uid, 'attempts', a.id),
      stripUndefinedDeep({ ...a, cloudUpdatedAt: serverTimestamp() }),
      { merge: true },
    )
    n += 1
  }
  return n
}

export function scheduleQbankCloudSave() {
  if (!getCloudUser()) return
  if (qTimer) clearTimeout(qTimer)
  qTimer = setTimeout(() => {
    void (async () => {
      try {
        await pushQuestionsToCloud()
        await pushAttemptsToCloud()
      } catch (e) {
        console.warn('Qbank cloud sync failed', e)
      }
    })()
  }, 1200)
}

export async function syncQuestionsFromCloud(
  existingSnap?: Awaited<ReturnType<typeof getDocs>>,
): Promise<number> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return 0
  const snap =
    existingSnap ?? (await getDocs(collection(db, 'users', uid, 'questions')))
  if (snap.empty) return 0

  const local = await listQuestions()
  const map = new Map(local.map((q) => [q.id, q]))
  const merged: BankQuestion[] = []
  let changed = 0

  for (const row of snap.docs) {
    const raw = row.data() as CloudQuestion
    if (raw.deleted) continue
    const prev = map.get(row.id)
    const preferCloud = !prev || (raw.updatedAt || '') >= prev.updatedAt
    // Lazy images: Sync never hits Storage. Keep local bytes; remember paths.
    const imagePath = raw.imagePath || prev?.imagePath
    const solutionImagePath =
      raw.solutionImagePath || prev?.solutionImagePath
    const imageDataUrl = prev?.imageDataUrl?.startsWith('data:')
      ? prev.imageDataUrl
      : ''
    const solutionImageDataUrl = prev?.solutionImageDataUrl?.startsWith('data:')
      ? prev.solutionImageDataUrl
      : undefined
    const next: BankQuestion = preferCloud
      ? {
          id: row.id,
          topicId: raw.topicId,
          imageDataUrl,
          answerKey: raw.answerKey,
          prompt: raw.prompt,
          stem: raw.stem,
          options: raw.options,
          explanation: raw.explanation,
          solutionImageDataUrl,
          ...(imagePath ? { imagePath } : {}),
          ...(solutionImagePath ? { solutionImagePath } : {}),
          source: raw.source,
          difficulty: raw.difficulty,
          examTag: raw.examTag,
          examYear: raw.examYear,
          createdAt: raw.createdAt || new Date().toISOString(),
          updatedAt: raw.updatedAt || new Date().toISOString(),
        }
      : {
          ...prev!,
          ...(imagePath ? { imagePath } : {}),
          ...(solutionImagePath ? { solutionImagePath } : {}),
        }
    if (!prev || preferCloud) {
      if (
        !prev ||
        prev.updatedAt !== next.updatedAt ||
        prev.imagePath !== next.imagePath
      ) {
        changed += 1
      }
      merged.push(next)
    } else {
      merged.push(next)
    }
    map.delete(row.id)
  }
  for (const leftover of map.values()) merged.push(leftover)
  if (changed > 0 || merged.length !== local.length) {
    await putQuestions(merged)
  }
  return changed
}

function attemptStamp(a: PracticeAttempt | undefined): string {
  return a?.updatedAt || a?.submittedAt || a?.startedAt || ''
}

export async function syncAttemptsFromCloud(
  existingSnap?: Awaited<ReturnType<typeof getDocs>>,
): Promise<number> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return 0
  const snap =
    existingSnap ?? (await getDocs(collection(db, 'users', uid, 'attempts')))
  if (snap.empty) return 0
  const local = await listAttempts()
  const map = new Map(local.map((a) => [a.id, a]))
  let changed = 0
  for (const row of snap.docs) {
    const remote = { ...(row.data() as PracticeAttempt), id: row.id }
    const prev = map.get(row.id)
    const remoteStamp = attemptStamp(remote)
    const localStamp = attemptStamp(prev)
    if (!prev || remoteStamp >= localStamp) {
      await putAttempt(remote)
      if (!prev || remoteStamp !== localStamp) changed += 1
    }
  }
  return changed
}

/** Push only questions that are missing, newer, or still have unuploaded images. */
export async function pushQuestionsNeedingCloud(
  existingSnap?: Awaited<ReturnType<typeof getDocs>>,
): Promise<number> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return 0
  const snap =
    existingSnap ?? (await getDocs(collection(db, 'users', uid, 'questions')))
  const cloudUpdated = new Map<string, string>()
  for (const row of snap.docs) {
    const raw = row.data() as CloudQuestion
    if (raw.deleted) continue
    cloudUpdated.set(row.id, raw.updatedAt || '')
  }
  const local = await listQuestions()
  const need = local.filter((q) => {
    if (isSharedCatalogQuestion(q)) return false
    const remoteAt = cloudUpdated.get(q.id)
    const needsImage =
      Boolean(q.imageDataUrl?.startsWith('data:')) ||
      Boolean(q.solutionImageDataUrl?.startsWith('data:'))
    return remoteAt == null || remoteAt < q.updatedAt || needsImage
  })
  if (!need.length) return 0
  return pushQuestionsToCloud(need)
}

export async function pushAttemptsNeedingCloud(
  existingSnap?: Awaited<ReturnType<typeof getDocs>>,
): Promise<number> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return 0
  const snap =
    existingSnap ?? (await getDocs(collection(db, 'users', uid, 'attempts')))
  const cloudStamp = new Map<string, string>()
  for (const row of snap.docs) {
    const remote = row.data() as PracticeAttempt
    cloudStamp.set(row.id, attemptStamp(remote))
  }
  const local = await listAttempts()
  const need = local.filter((a) => {
    const remoteAt = cloudStamp.get(a.id)
    const localAt = attemptStamp(a)
    return remoteAt == null || remoteAt < localAt
  })
  if (!need.length) return 0
  return pushAttemptsToCloud(need)
}

export async function reconcileQbankCloud(): Promise<{
  pulledQ: number
  pulledA: number
  pushedQ: number
  pushedA: number
  catalogAdded: number
}> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) {
    return {
      pulledQ: 0,
      pulledA: 0,
      pushedQ: 0,
      pushedA: 0,
      catalogAdded: 0,
    }
  }
  const { pullCatalogQbank } = await import('./qbankCatalogSync')
  let catalogAdded = 0
  try {
    const cat = await pullCatalogQbank()
    catalogAdded = cat.added + cat.updated
  } catch (e) {
    console.warn('Catalog qbank pull failed', e)
  }
  const qSnap = await getDocs(collection(db, 'users', uid, 'questions'))
  const aSnap = await getDocs(collection(db, 'users', uid, 'attempts'))
  const pulledQ = await syncQuestionsFromCloud(qSnap)
  const pulledA = await syncAttemptsFromCloud(aSnap)
  const pushedQ = await pushQuestionsNeedingCloud(qSnap)
  const pushedA = await pushAttemptsNeedingCloud(aSnap)
  return { pulledQ, pulledA, pushedQ, pushedA, catalogAdded }
}
