/**
 * PDF files via Appwrite Storage — same free-plan bucket as note screenshots
 * (player_photos / VITE_APPWRITE_NOTE_BUCKET). A second bucket is not allowed.
 *
 *   VITE_APPWRITE_ENDPOINT / PROJECT_ID / API_KEY  (shared with notes)
 *   VITE_APPWRITE_PDF_BUCKET  optional override; defaults to note bucket
 */

import {
  appwriteFetchWithTimeout,
  appwriteFileExists,
  appwriteStorageHeaders,
  ensureSharedAppwriteBucket,
  isAppwriteNoteImagesConfigured,
  parseAppwriteStoragePath,
  readAppwriteStorageConfig,
  recallAppwritePath,
  rememberAppwritePath,
  toAppwriteFileId,
} from './appwriteNoteImages'

/** Appwrite free plan hard-caps at 50MB per file. */
const MAX_PDF_BYTES = 50 * 1000 * 1000

function pdfBucketId(): string {
  const override = String(
    import.meta.env.VITE_APPWRITE_PDF_BUCKET || '',
  ).trim()
  // Prefer explicit override only when set; otherwise the shared note bucket
  return override || readAppwriteStorageConfig().bucketId
}

export function isAppwritePdfsConfigured(): boolean {
  return isAppwriteNoteImagesConfigured() && Boolean(pdfBucketId())
}

export async function ensurePdfBucket(): Promise<void> {
  // Widens player_photos for pdf + 210MB (cannot create a second bucket)
  await ensureSharedAppwriteBucket()
}

/** Stable Appwrite file id for a user's PDF doc (≤36 chars). */
export function pdfAppwriteFileId(uid: string, docId: string): string {
  return toAppwriteFileId(`p${uid.slice(0, 6)}_${docId}`)
}

const inflightUploads = new Map<string, Promise<string>>()

/**
 * Upload a PDF blob. Returns `appwrite:bucket/fileId` for Firestore meta.
 * Existing files are skipped (GET / 409) so re-sync does not storm.
 */
export async function uploadPdfToAppwrite(
  uid: string,
  docId: string,
  blob: Blob,
): Promise<string> {
  await ensurePdfBucket()
  const { endpoint } = readAppwriteStorageConfig()
  const bucketId = pdfBucketId()
  const fileId = pdfAppwriteFileId(uid, docId)
  const key = `${bucketId}/${fileId}`
  const cached = recallAppwritePath(bucketId, fileId)
  if (cached) return cached
  const pending = inflightUploads.get(key)
  if (pending) return pending

  const run = (async () => {
    if (blob.size > MAX_PDF_BYTES) {
      throw new Error('PDF is larger than 50MB (Appwrite free plan limit)')
    }
    if (await appwriteFileExists(bucketId, fileId)) {
      return rememberAppwritePath(bucketId, fileId)
    }

    const file = new File([blob], `${fileId}.pdf`, {
      type: blob.type || 'application/pdf',
    })
    const form = new FormData()
    form.append('fileId', fileId)
    form.append('file', file)

    const res = await appwriteFetchWithTimeout(
      `${endpoint}/storage/buckets/${bucketId}/files`,
      { method: 'POST', headers: appwriteStorageHeaders(), body: form },
      120_000,
    )
    if (res.status === 409 || res.ok) {
      return rememberAppwritePath(bucketId, fileId)
    }
    const text = await res.text()
    throw new Error(`Appwrite PDF upload failed: ${res.status} ${text}`)
  })().finally(() => {
    inflightUploads.delete(key)
  })

  inflightUploads.set(key, run)
  return run
}

/** Download a PDF from an `appwrite:…` storage path. */
export async function downloadPdfFromAppwrite(
  storagePath: string,
): Promise<Blob | null> {
  const parsed = parseAppwriteStoragePath(storagePath)
  if (!parsed) return null
  if (!isAppwritePdfsConfigured()) return null
  const { endpoint } = readAppwriteStorageConfig()
  const res = await appwriteFetchWithTimeout(
    `${endpoint}/storage/buckets/${parsed.bucketId}/files/${parsed.fileId}/view`,
    { headers: appwriteStorageHeaders() },
    120_000,
  )
  if (!res.ok) return null
  return res.blob()
}

export async function deletePdfFromAppwrite(
  storagePath: string,
): Promise<void> {
  const parsed = parseAppwriteStoragePath(storagePath)
  if (!parsed || !isAppwritePdfsConfigured()) return
  const { endpoint } = readAppwriteStorageConfig()
  await appwriteFetchWithTimeout(
    `${endpoint}/storage/buckets/${parsed.bucketId}/files/${parsed.fileId}`,
    { method: 'DELETE', headers: appwriteStorageHeaders() },
    30_000,
  ).catch(() => undefined)
}
