/**
 * PDF files via Appwrite Storage (same project as note screenshots).
 * Firestore still holds pdfDocs metadata; only the binary moves to Appwrite.
 *
 *   VITE_APPWRITE_ENDPOINT / PROJECT_ID / API_KEY  (shared with notes)
 *   VITE_APPWRITE_PDF_BUCKET  (default exam_pdfs — created on first upload)
 */

import {
  encodeAppwriteStoragePath,
  isAppwriteNoteImagesConfigured,
  parseAppwriteStoragePath,
  toAppwriteFileId,
} from './appwriteNoteImages'

const DEFAULT_ENDPOINT = 'https://nyc.cloud.appwrite.io/v1'
const DEFAULT_PROJECT = '69916a1f0034b93fdd9a'
const DEFAULT_PDF_BUCKET = 'exam_pdfs'
const MAX_PDF_BYTES = 210 * 1024 * 1024

function readConfig() {
  const endpoint = String(
    import.meta.env.VITE_APPWRITE_ENDPOINT || DEFAULT_ENDPOINT,
  )
    .trim()
    .replace(/\/$/, '')
  const projectId = String(
    import.meta.env.VITE_APPWRITE_PROJECT_ID || DEFAULT_PROJECT,
  ).trim()
  const apiKey = String(import.meta.env.VITE_APPWRITE_API_KEY || '').trim()
  const bucketId = String(
    import.meta.env.VITE_APPWRITE_PDF_BUCKET || DEFAULT_PDF_BUCKET,
  ).trim()
  return { endpoint, projectId, apiKey, bucketId }
}

export function isAppwritePdfsConfigured(): boolean {
  // Same credentials as note images; PDF bucket is separate
  return isAppwriteNoteImagesConfigured() && Boolean(readConfig().bucketId)
}

function headers(json = false): HeadersInit {
  const { projectId, apiKey } = readConfig()
  const h: Record<string, string> = {
    'X-Appwrite-Project': projectId,
    'X-Appwrite-Key': apiKey,
  }
  if (json) h['Content-Type'] = 'application/json'
  return h
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  ms: number,
): Promise<Response> {
  const ctrl = new AbortController()
  const t = window.setTimeout(() => ctrl.abort(), ms)
  try {
    return await fetch(input, { ...init, signal: ctrl.signal })
  } finally {
    window.clearTimeout(t)
  }
}

let bucketReady: Promise<void> | null = null

export async function ensurePdfBucket(): Promise<void> {
  if (!isAppwritePdfsConfigured()) {
    throw new Error('Appwrite PDF storage is not configured')
  }
  if (!bucketReady) {
    bucketReady = (async () => {
      const { endpoint, bucketId } = readConfig()
      const get = await fetchWithTimeout(
        `${endpoint}/storage/buckets/${bucketId}`,
        { headers: headers() },
        12_000,
      )
      if (get.ok) return
      if (get.status !== 404) {
        const text = await get.text()
        throw new Error(`Appwrite PDF bucket check failed: ${get.status} ${text}`)
      }
      const create = await fetchWithTimeout(
        `${endpoint}/storage/buckets`,
        {
          method: 'POST',
          headers: headers(true),
          body: JSON.stringify({
            bucketId,
            name: 'ExamPulse PDFs',
            permissions: ['read("any")', 'write("any")'],
            fileSecurity: false,
            enabled: true,
            maximumFileSize: MAX_PDF_BYTES,
            allowedFileExtensions: ['pdf'],
            compression: 'none',
            encryption: false,
            antivirus: false,
          }),
        },
        12_000,
      )
      if (!create.ok && create.status !== 409) {
        const text = await create.text()
        throw new Error(
          `Appwrite create PDF bucket failed: ${create.status} ${text}`,
        )
      }
    })().catch((e) => {
      bucketReady = null
      throw e
    })
  }
  await bucketReady
}

/** Stable Appwrite file id for a user's PDF doc (≤36 chars). */
export function pdfAppwriteFileId(uid: string, docId: string): string {
  return toAppwriteFileId(`p${uid.slice(0, 6)}_${docId}`)
}

const inflightUploads = new Map<string, Promise<string>>()

/**
 * Upload a PDF blob. Returns `appwrite:bucket/fileId` for Firestore meta.
 * 409 = already uploaded — treat as success.
 */
export async function uploadPdfToAppwrite(
  uid: string,
  docId: string,
  blob: Blob,
): Promise<string> {
  await ensurePdfBucket()
  const { endpoint, bucketId } = readConfig()
  const fileId = pdfAppwriteFileId(uid, docId)
  const key = `${bucketId}/${fileId}`
  const pending = inflightUploads.get(key)
  if (pending) return pending

  const run = (async () => {
    if (blob.size > MAX_PDF_BYTES) {
      throw new Error('PDF is larger than 210MB')
    }
    const file = new File([blob], `${fileId}.pdf`, {
      type: blob.type || 'application/pdf',
    })
    const form = new FormData()
    form.append('fileId', fileId)
    form.append('file', file)

    const res = await fetchWithTimeout(
      `${endpoint}/storage/buckets/${bucketId}/files`,
      { method: 'POST', headers: headers(), body: form },
      120_000,
    )
    if (res.status === 409) {
      return encodeAppwriteStoragePath(bucketId, fileId)
    }
    if (!res.ok) {
      const text = await res.text()
      throw new Error(`Appwrite PDF upload failed: ${res.status} ${text}`)
    }
    return encodeAppwriteStoragePath(bucketId, fileId)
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
  const { endpoint } = readConfig()
  const res = await fetchWithTimeout(
    `${endpoint}/storage/buckets/${parsed.bucketId}/files/${parsed.fileId}/view`,
    { headers: headers() },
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
  const { endpoint } = readConfig()
  await fetchWithTimeout(
    `${endpoint}/storage/buckets/${parsed.bucketId}/files/${parsed.fileId}`,
    { method: 'DELETE', headers: headers() },
    30_000,
  ).catch(() => undefined)
}
