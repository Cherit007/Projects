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

async function downloadImage(path: string | undefined): Promise<string> {
  if (!path) return ''
  const storage = getFirebaseStorage()
  if (!storage) return ''
  try {
    const blob = await getBlob(ref(storage, path))
    return await blobToDataUrl(blob)
  } catch {
    return ''
  }
}

export async function pushQuestionsToCloud(
  questions?: BankQuestion[],
): Promise<number> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return 0
  const list = questions ?? (await listQuestions())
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
    let imageDataUrl = prev?.imageDataUrl || ''
    let solutionImageDataUrl = prev?.solutionImageDataUrl || ''
    if (preferCloud || !imageDataUrl) {
      const dl = await downloadImage(raw.imagePath)
      if (dl) imageDataUrl = dl
    }
    if (preferCloud || !solutionImageDataUrl) {
      const dl = await downloadImage(raw.solutionImagePath)
      if (dl) solutionImageDataUrl = dl
    }
    const next: BankQuestion = {
      id: row.id,
      topicId: raw.topicId,
      imageDataUrl,
      answerKey: raw.answerKey,
      prompt: raw.prompt,
      stem: raw.stem,
      options: raw.options,
      explanation: raw.explanation,
      solutionImageDataUrl: solutionImageDataUrl || undefined,
      source: raw.source,
      difficulty: raw.difficulty,
      createdAt: raw.createdAt || new Date().toISOString(),
      updatedAt: raw.updatedAt || new Date().toISOString(),
    }
    if (!prev || preferCloud) {
      if (!prev || prev.updatedAt !== next.updatedAt) changed += 1
      merged.push(next)
    } else {
      merged.push(prev)
    }
    map.delete(row.id)
  }
  for (const leftover of map.values()) merged.push(leftover)
  if (changed > 0 || merged.length !== local.length) {
    await putQuestions(merged)
  }
  return changed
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
    const remoteStamp = remote.submittedAt || remote.startedAt || ''
    const localStamp = prev?.submittedAt || prev?.startedAt || ''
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
    cloudStamp.set(
      row.id,
      remote.submittedAt || remote.startedAt || '',
    )
  }
  const local = await listAttempts()
  const need = local.filter((a) => {
    const remoteAt = cloudStamp.get(a.id)
    const localAt = a.submittedAt || a.startedAt || ''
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
}> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) {
    return { pulledQ: 0, pulledA: 0, pushedQ: 0, pushedA: 0 }
  }
  const qSnap = await getDocs(collection(db, 'users', uid, 'questions'))
  const aSnap = await getDocs(collection(db, 'users', uid, 'attempts'))
  const pulledQ = await syncQuestionsFromCloud(qSnap)
  const pulledA = await syncAttemptsFromCloud(aSnap)
  const pushedQ = await pushQuestionsNeedingCloud(qSnap)
  const pushedA = await pushAttemptsNeedingCloud(aSnap)
  return { pulledQ, pulledA, pushedQ, pushedA }
}
