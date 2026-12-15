import { collection, deleteDoc, doc, getDoc, getDocs, setDoc } from 'firebase/firestore'
import { deleteObject, getBlob, ref, uploadBytes } from 'firebase/storage'
import type {
  PdfBookmark,
  PdfDocMeta,
  PdfStickyNote,
  PdfStroke,
} from '../utils/pdfStudy'
import { hashPdfMarks } from '../utils/contentHash'
import {
  getPdfBlob,
  getPdfBookmarks,
  getPdfInk,
  getPdfNotes,
  listPdfDocs,
  putPdfDoc,
  putPdfMetaStub,
  updatePdfMeta,
} from '../utils/pdfStudyDb'
import {
  deletePdfFromAppwrite,
  downloadPdfFromAppwrite,
  isAppwritePdfsConfigured,
  uploadPdfToAppwrite,
} from './appwritePdfStorage'
import { parseAppwriteStoragePath } from './appwriteNoteImages'
import {
  deleteFromDrive,
  downloadFromDrive,
  parseGdriveStoragePath,
  uploadPdfToDrive,
} from './googleDriveStorage'
import { getFirebaseDb, getFirebaseStorage } from './firebase'

type CloudPdfMeta = PdfDocMeta & {
  strokes?: PdfStroke[]
  bookmarks?: PdfBookmark[]
  notes?: PdfStickyNote[]
  deleted?: boolean
  /** `gdrive:fileId` or legacy `appwrite:bucket/fileId`; omit for Firebase Storage. */
  storagePath?: string
  marksSyncHash?: string
}

/** Firestore rejects `undefined` field values — that was orphaning Drive uploads. */
function stripUndefinedDeep<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as T
  }
  const proto = Object.getPrototypeOf(value)
  if (proto !== Object.prototype && proto !== null) return value
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === undefined) continue
    out[k] = stripUndefinedDeep(v)
  }
  return out as T
}

/** Fields safe to mirror into users/{uid}/pdfDocs (no covers / local-only flags). */
function cloudPdfPayload(
  meta: PdfDocMeta,
  extra: {
    storagePath?: string
    marksSyncHash: string
    strokes: PdfStroke[]
    bookmarks: PdfBookmark[]
    notes: PdfStickyNote[]
  },
): CloudPdfMeta {
  return stripUndefinedDeep({
    id: meta.id,
    name: meta.name,
    sizeBytes: meta.sizeBytes,
    pageCount: meta.pageCount,
    lastPage: meta.lastPage,
    zoom: meta.zoom,
    spread: meta.spread,
    folder: meta.folder,
    tags: meta.tags,
    theme: meta.theme,
    fitMode: meta.fitMode,
    visitedPages: meta.visitedPages,
    layers: meta.layers,
    activeLayerId: meta.activeLayerId,
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
    storagePath: extra.storagePath,
    marksSyncHash: extra.marksSyncHash,
    strokes: extra.strokes,
    bookmarks: extra.bookmarks,
    notes: extra.notes,
    deleted: false,
  })
}

function metaDoc(uid: string, docId: string) {
  const db = getFirebaseDb()
  if (!db) return null
  return doc(db, 'users', uid, 'pdfDocs', docId)
}

function fileRef(uid: string, docId: string) {
  const storage = getFirebaseStorage()
  if (!storage) return null
  return ref(storage, `users/${uid}/pdfs/${docId}/file.pdf`)
}

async function uploadPdfBinary(
  uid: string,
  docId: string,
  blob: Blob,
): Promise<{ storagePath?: string }> {
  try {
    const storagePath = await uploadPdfToDrive(uid, docId, blob)
    return { storagePath }
  } catch (e) {
    console.warn('Google Drive PDF upload failed; trying Appwrite/Firebase', e)
  }
  if (isAppwritePdfsConfigured()) {
    try {
      const storagePath = await uploadPdfToAppwrite(uid, docId, blob)
      return { storagePath }
    } catch (e) {
      console.warn('Appwrite PDF upload failed; falling back to Firebase', e)
    }
  }
  const fr = fileRef(uid, docId)
  if (!fr) throw new Error('Cloud PDF storage unavailable')
  await uploadBytes(fr, blob, { contentType: 'application/pdf' })
  return {}
}

async function downloadPdfBinary(
  uid: string,
  docId: string,
  storagePath?: string,
): Promise<Blob | null> {
  if (parseGdriveStoragePath(storagePath)) {
    try {
      const blob = await downloadFromDrive(storagePath!)
      if (blob) return blob
    } catch (e) {
      console.warn('Drive PDF download failed', docId, e)
    }
  }
  if (parseAppwriteStoragePath(storagePath)) {
    try {
      const blob = await downloadPdfFromAppwrite(storagePath!)
      if (blob) return blob
    } catch (e) {
      console.warn('Appwrite PDF download failed', docId, e)
    }
  }
  const fr = fileRef(uid, docId)
  if (!fr) return null
  try {
    return await getBlob(fr)
  } catch {
    return null
  }
}

export async function pushPdfToCloud(
  uid: string,
  meta: PdfDocMeta,
  blob: Blob,
  strokes: PdfStroke[],
  bookmarks: PdfBookmark[],
  notes: PdfStickyNote[] = [],
): Promise<void> {
  const mr = metaDoc(uid, meta.id)
  if (!mr) throw new Error('Cloud PDF storage unavailable')

  // Prefer existing Drive/Appwrite path — never re-upload immutable PDF bytes
  let storagePath = meta.storagePath
  if (!storagePath) {
    const uploaded = await uploadPdfBinary(uid, meta.id, blob)
    storagePath = uploaded.storagePath
  }

  const marksSyncHash = await hashPdfMarks({ strokes, bookmarks, notes })
  // Avoid huge Firestore docs — no coverDataUrl; strip undefined so setDoc can't fail
  // after Drive already uploaded (that left cloud PDF count at 0).
  await setDoc(
    mr,
    cloudPdfPayload(meta, {
      storagePath,
      marksSyncHash,
      strokes,
      bookmarks,
      notes,
    }),
    { merge: true },
  )
  // Persist canonical Drive id + hash locally so later ink saves skip binary path
  if (storagePath || marksSyncHash !== meta.marksSyncHash) {
    await updatePdfMeta({
      ...meta,
      storagePath: storagePath || meta.storagePath,
      marksSyncHash,
      blobMissing: false,
    })
  }
}

/**
 * Lightweight sidecar sync: strokes / bookmarks / stickies only.
 * Never touches the PDF binary on Drive.
 */
export async function pushPdfMarksToCloud(
  uid: string,
  meta: PdfDocMeta,
  strokes: PdfStroke[],
  bookmarks: PdfBookmark[],
  notes: PdfStickyNote[] = [],
): Promise<void> {
  const mr = metaDoc(uid, meta.id)
  if (!mr) throw new Error('Cloud PDF storage unavailable')
  const marksSyncHash = await hashPdfMarks({ strokes, bookmarks, notes })
  if (meta.marksSyncHash && meta.marksSyncHash === marksSyncHash) {
    return
  }
  await setDoc(
    mr,
    cloudPdfPayload(meta, {
      storagePath: meta.storagePath,
      marksSyncHash,
      strokes,
      bookmarks,
      notes,
    }),
    { merge: true },
  )
  await updatePdfMeta({ ...meta, marksSyncHash })
}

async function pullOne(
  uid: string,
  docId: string,
  data: CloudPdfMeta,
): Promise<boolean> {
  if (data.deleted) return false
  const {
    strokes = [],
    bookmarks = [],
    notes = [],
    deleted: _d,
    storagePath,
    ...rest
  } = data
  const meta: PdfDocMeta = {
    ...(rest as PdfDocMeta),
    storagePath: storagePath || (rest as PdfDocMeta).storagePath,
  }
  const strokeList = Array.isArray(strokes) ? strokes : []
  const bookmarkList = Array.isArray(bookmarks) ? bookmarks : []
  const noteList = Array.isArray(notes) ? notes : []

  // Already have bytes locally — refresh marks/meta only (no re-download)
  const existingBlob = await getPdfBlob(docId)
  if (existingBlob) {
    await putPdfDoc(meta, existingBlob, strokeList, bookmarkList, noteList)
    return true
  }

  // Bulk sync never hits Drive/Appwrite for PDF bytes — list shows immediately;
  // PdfReader calls ensureLocalPdfBlob when the user opens the file.
  void uid
  await putPdfMetaStub(meta, strokeList, bookmarkList, noteList)
  return true
}

/** Fetch PDF bytes when the reader opens a cloud stub. */
export async function ensureLocalPdfBlob(
  uid: string,
  docId: string,
): Promise<Blob | null> {
  const existing = await getPdfBlob(docId)
  if (existing) return existing
  const docs = await listPdfDocs()
  const meta = docs.find((d) => d.id === docId)
  if (!meta) return null
  let storagePath = meta.storagePath
  const mr = metaDoc(uid, docId)
  if (mr) {
    try {
      const snap = await getDoc(mr)
      if (snap.exists()) {
        storagePath =
          (snap.data() as CloudPdfMeta).storagePath || storagePath
      }
    } catch {
      /* ignore */
    }
  }
  const blob = await downloadPdfBinary(uid, docId, storagePath)
  if (!blob) return null
  const strokes = await getPdfInk(docId)
  const bookmarks = await getPdfBookmarks(docId)
  const notes = await getPdfNotes(docId)
  await putPdfDoc(
    { ...meta, storagePath, blobMissing: false },
    blob,
    strokes,
    bookmarks,
    notes,
  )
  return blob
}

export async function syncPdfsFromCloud(uid: string): Promise<{
  imported: number
  /** remote updatedAt by doc id — reused so push skips per-doc getDoc */
  cloudUpdated: Map<string, string>
}> {
  const empty = { imported: 0, cloudUpdated: new Map<string, string>() }
  const db = getFirebaseDb()
  if (!db) return empty
  let snap
  try {
    snap = await getDocs(collection(db, 'users', uid, 'pdfDocs'))
  } catch (e) {
    console.warn('PDF cloud list failed', e)
    return empty
  }
  const local = await listPdfDocs()
  const localMap = new Map(local.map((d) => [d.id, d]))
  const cloudUpdated = new Map<string, string>()
  let imported = 0

  // Sequential meta stubs — no Drive downloads during list sync
  for (const row of snap.docs) {
    const data = row.data() as CloudPdfMeta
    if (data.deleted) continue
    cloudUpdated.set(row.id, data.updatedAt || '')
    const existing = localMap.get(row.id)
    if (existing && existing.updatedAt >= (data.updatedAt || '')) continue
    try {
      const ok = await pullOne(uid, row.id, { ...data, id: row.id })
      if (ok) imported += 1
    } catch (e) {
      console.warn('PDF cloud pull failed', row.id, e)
    }
  }
  return { imported, cloudUpdated }
}

export async function deletePdfFromCloud(
  uid: string,
  docId: string,
): Promise<void> {
  const mr = metaDoc(uid, docId)
  let storagePath: string | undefined
  if (mr) {
    try {
      const snap = await getDoc(mr)
      if (snap.exists()) {
        storagePath = (snap.data() as CloudPdfMeta).storagePath
      }
    } catch {
      /* ignore */
    }
    try {
      await deleteDoc(mr)
    } catch {
      await setDoc(mr, { deleted: true }, { merge: true })
    }
  }
  if (parseGdriveStoragePath(storagePath)) {
    await deleteFromDrive(storagePath!).catch(() => undefined)
  }
  if (parseAppwriteStoragePath(storagePath)) {
    await deletePdfFromAppwrite(storagePath!).catch(() => undefined)
  }
  const fr = fileRef(uid, docId)
  if (fr) await deleteObject(fr).catch(() => undefined)
}

/** Push every local PDF that is missing or older on cloud (file + marks). */
export async function pushLocalPdfsToCloud(
  uid: string,
  cloudUpdated?: Map<string, string>,
): Promise<number> {
  const local = await listPdfDocs()
  let n = 0
  for (const meta of local) {
    // Cloud stubs (mobile hydrate) have no bytes — never upload/Drive-hit those
    if (meta.blobMissing) continue
    const remoteAt = cloudUpdated?.get(meta.id)
    if (remoteAt != null && remoteAt >= meta.updatedAt) continue
    const blob = await getPdfBlob(meta.id)
    if (!blob) continue
    const strokes = await getPdfInk(meta.id)
    const bookmarks = await getPdfBookmarks(meta.id)
    const notes = await getPdfNotes(meta.id)
    const result = await ensurePdfCloudBackup(
      uid,
      meta.id,
      strokes,
      bookmarks,
      notes,
      { knownRemoteUpdatedAt: remoteAt },
    )
    if (result === 'ok') n += 1
  }
  return n
}

/** Pull newer cloud PDFs then push local desk so both devices converge. */
export async function reconcilePdfsCloud(uid: string): Promise<{
  pulled: number
  pushed: number
}> {
  const { imported, cloudUpdated } = await syncPdfsFromCloud(uid)
  const pushed = await pushLocalPdfsToCloud(uid, cloudUpdated)
  return { pulled: imported, pushed }
}

/** In-flight backup coalescing — hide + debounce must not double-hit Drive. */
const backupInflight = new Map<string, Promise<'ok' | 'skipped' | 'error'>>()

export async function ensurePdfCloudBackup(
  uid: string,
  docId: string,
  strokes: PdfStroke[],
  bookmarks: PdfBookmark[],
  notes?: PdfStickyNote[],
  opts?: { knownRemoteUpdatedAt?: string },
): Promise<'ok' | 'skipped' | 'error'> {
  const existing = backupInflight.get(docId)
  if (existing) return existing

  const job = (async (): Promise<'ok' | 'skipped' | 'error'> => {
    try {
      const meta = (await listPdfDocs()).find((d) => d.id === docId)
      if (!meta) return 'skipped'
      const noteList = notes ?? (await getPdfNotes(docId))
      const marksHash = await hashPdfMarks({
        strokes,
        bookmarks,
        notes: noteList,
      })

      // Marks unchanged and binary already on cloud — zero network
      if (
        meta.storagePath &&
        meta.marksSyncHash &&
        meta.marksSyncHash === marksHash
      ) {
        return 'skipped'
      }

      if (
        opts?.knownRemoteUpdatedAt != null &&
        opts.knownRemoteUpdatedAt >= meta.updatedAt &&
        meta.storagePath
      ) {
        return 'skipped'
      }

      const mr = metaDoc(uid, docId)
      let remotePath = meta.storagePath
      let remoteMarksHash: string | undefined
      if (mr) {
        try {
          const snap = await getDoc(mr)
          if (snap.exists()) {
            const remote = snap.data() as CloudPdfMeta & {
              marksSyncHash?: string
            }
            if (remote.deleted) {
              /* fall through to re-upload */
            } else {
              remotePath = remote.storagePath || remotePath
              remoteMarksHash = remote.marksSyncHash
              if (
                remotePath &&
                (remote.updatedAt || '') >= meta.updatedAt &&
                remoteMarksHash === marksHash
              ) {
                if (!meta.storagePath || meta.marksSyncHash !== marksHash) {
                  await updatePdfMeta({
                    ...meta,
                    storagePath: remotePath,
                    marksSyncHash: marksHash,
                  })
                }
                return 'skipped'
              }
            }
          }
        } catch {
          /* ignore getDoc failure; try push */
        }
      }

      // Binary already known (local or remote) — marks sidecar only
      if (remotePath || meta.storagePath) {
        const withPath = {
          ...meta,
          storagePath: remotePath || meta.storagePath,
        }
        await pushPdfMarksToCloud(
          uid,
          withPath,
          strokes,
          bookmarks,
          noteList,
        )
        return 'ok'
      }

      const blob = await getPdfBlob(docId)
      if (!blob) return 'skipped'
      await pushPdfToCloud(uid, meta, blob, strokes, bookmarks, noteList)
      return 'ok'
    } catch (e) {
      console.warn('PDF cloud backup failed', e)
      return 'error'
    }
  })().finally(() => {
    backupInflight.delete(docId)
  })

  backupInflight.set(docId, job)
  return job
}
