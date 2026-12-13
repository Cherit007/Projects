/**
 * Note screenshots via Appwrite Storage (Cloud NYC).
 * Uses the REST API with a storage-scoped API key (same credentials as the
 * Appwrite S3 gateway: project id = access key, API key = secret).
 *
 * Free plan = 1 bucket. Notes + PDFs share player_photos:
 *   VITE_APPWRITE_ENDPOINT      (default https://nyc.cloud.appwrite.io/v1)
 *   VITE_APPWRITE_PROJECT_ID
 *   VITE_APPWRITE_API_KEY
 *   VITE_APPWRITE_NOTE_BUCKET    (default 699f53cc002ac8e00a61 = player_photos)
 */

const DEFAULT_ENDPOINT = 'https://nyc.cloud.appwrite.io/v1'
const DEFAULT_PROJECT = '69916a1f0034b93fdd9a'
/** Appwrite bucket id for "player_photos" (name ≠ id). Shared with PDFs. */
const DEFAULT_BUCKET = '699f53cc002ac8e00a61'

/** Image + PDF extensions — free plan only allows one bucket. */
const SHARED_EXTENSIONS = [
  'jpg',
  'jpeg',
  'png',
  'webp',
  'gif',
  'pdf',
]
/** Appwrite free plan max file size is 50MB (not 210MB). */
const SHARED_MAX_BYTES = 50 * 1000 * 1000

export type AppwriteImageRef = {
  bucketId: string
  fileId: string
}

export function readAppwriteStorageConfig() {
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
    import.meta.env.VITE_APPWRITE_NOTE_BUCKET || DEFAULT_BUCKET,
  ).trim()
  return { endpoint, projectId, apiKey, bucketId }
}

export function isAppwriteNoteImagesConfigured(): boolean {
  const { endpoint, projectId, apiKey, bucketId } = readAppwriteStorageConfig()
  return Boolean(endpoint && projectId && apiKey && bucketId)
}

/** Encode / parse storagePath stored on VideoNoteImage */
export function encodeAppwriteStoragePath(
  bucketId: string,
  fileId: string,
): string {
  return `appwrite:${bucketId}/${fileId}`
}

export function parseAppwriteStoragePath(
  path: string | undefined,
): AppwriteImageRef | null {
  if (!path) return null
  const m = /^appwrite:([^/]+)\/(.+)$/.exec(path)
  if (!m) return null
  return { bucketId: m[1]!, fileId: m[2]! }
}

/** Appwrite file ids: ≤36 chars, [a-zA-Z0-9._-], not starting with special. */
export function toAppwriteFileId(raw: string): string {
  let id = raw.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^[._-]+/, 'f')
  if (!id) id = `f${Date.now().toString(36)}`
  if (id.length > 36) id = id.slice(0, 36)
  return id
}

export function appwriteStorageHeaders(json = false): HeadersInit {
  const { projectId, apiKey } = readAppwriteStorageConfig()
  const h: Record<string, string> = {
    'X-Appwrite-Project': projectId,
    'X-Appwrite-Key': apiKey,
  }
  if (json) h['Content-Type'] = 'application/json'
  return h
}

/** Mobile networks can hang forever on Appwrite — fail soft with a deadline. */
export async function appwriteFetchWithTimeout(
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

async function dataUrlToFile(dataUrl: string, fileId: string): Promise<File | null> {
  if (!dataUrl.startsWith('data:')) return null
  try {
    const res = await fetch(dataUrl)
    const blob = await res.blob()
    const type = blob.type || 'image/jpeg'
    const ext = type.includes('png') ? 'png' : 'jpg'
    return new File([blob], `${fileId}.${ext}`, { type })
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

let bucketReady: Promise<void> | null = null

/**
 * Ensure the shared player_photos bucket exists and accepts images + PDFs
 * (free plan cannot create a second bucket).
 */
export async function ensureSharedAppwriteBucket(): Promise<void> {
  if (!isAppwriteNoteImagesConfigured()) {
    throw new Error('Appwrite storage is not configured')
  }
  if (!bucketReady) {
    bucketReady = (async () => {
      const { endpoint, bucketId } = readAppwriteStorageConfig()
      const get = await appwriteFetchWithTimeout(
        `${endpoint}/storage/buckets/${bucketId}`,
        { headers: appwriteStorageHeaders() },
        12_000,
      )
      if (get.ok) {
        await widenSharedBucket(bucketId, await get.json().catch(() => null))
        return
      }
      if (get.status !== 404) {
        const text = await get.text()
        throw new Error(`Appwrite bucket check failed: ${get.status} ${text}`)
      }
      const create = await appwriteFetchWithTimeout(
        `${endpoint}/storage/buckets`,
        {
          method: 'POST',
          headers: appwriteStorageHeaders(true),
          body: JSON.stringify({
            bucketId,
            name: 'player_photos',
            permissions: ['read("any")', 'write("any")'],
            fileSecurity: false,
            enabled: true,
            maximumFileSize: SHARED_MAX_BYTES,
            allowedFileExtensions: SHARED_EXTENSIONS,
            compression: 'none',
            encryption: false,
            antivirus: false,
          }),
        },
        12_000,
      )
      if (!create.ok && create.status !== 409) {
        const text = await create.text()
        throw new Error(`Appwrite create bucket failed: ${create.status} ${text}`)
      }
      if (create.status === 409) {
        await widenSharedBucket(bucketId, null)
      }
    })().catch((e) => {
      bucketReady = null
      throw e
    })
  }
  await bucketReady
}

/** @deprecated Prefer ensureSharedAppwriteBucket */
export async function ensureNoteImagesBucket(): Promise<void> {
  return ensureSharedAppwriteBucket()
}

type BucketInfo = {
  maximumFileSize?: number
  allowedFileExtensions?: string[]
  name?: string
  $id?: string
}

async function widenSharedBucket(
  bucketId: string,
  info: BucketInfo | null,
): Promise<void> {
  const { endpoint } = readAppwriteStorageConfig()
  const currentExt = Array.isArray(info?.allowedFileExtensions)
    ? info!.allowedFileExtensions!
    : []
  const needExt = SHARED_EXTENSIONS.some((e) => !currentExt.includes(e))
  const needSize = (info?.maximumFileSize ?? 0) < SHARED_MAX_BYTES
  if (info && !needExt && !needSize) return

  const extensions = [
    ...new Set([...currentExt, ...SHARED_EXTENSIONS].filter(Boolean)),
  ]
  const put = await appwriteFetchWithTimeout(
    `${endpoint}/storage/buckets/${bucketId}`,
    {
      method: 'PUT',
      headers: appwriteStorageHeaders(true),
      body: JSON.stringify({
        name: info?.name || 'player_photos',
        permissions: ['read("any")', 'write("any")'],
        fileSecurity: false,
        enabled: true,
        maximumFileSize: SHARED_MAX_BYTES,
        allowedFileExtensions: extensions,
        compression: 'none',
        encryption: false,
        antivirus: false,
      }),
    },
    12_000,
  )
  // Non-fatal — uploads may still work if settings already allow the file
  if (!put.ok) {
    console.warn(
      'Could not widen Appwrite bucket for PDFs',
      put.status,
      await put.text().catch(() => ''),
    )
  }
}

/** In-memory path cache so 409 re-syncs do not POST again this session. */
const knownStoragePaths = new Map<string, string>()

export function rememberAppwritePath(bucketId: string, fileId: string): string {
  const path = encodeAppwriteStoragePath(bucketId, fileId)
  knownStoragePaths.set(`${bucketId}/${fileId}`, path)
  return path
}

export function recallAppwritePath(
  bucketId: string,
  fileId: string,
): string | undefined {
  return knownStoragePaths.get(`${bucketId}/${fileId}`)
}

/** True if the file already exists in the bucket (avoids 409 POST storms). */
export async function appwriteFileExists(
  bucketId: string,
  fileId: string,
): Promise<boolean> {
  if (knownStoragePaths.has(`${bucketId}/${fileId}`)) return true
  const { endpoint } = readAppwriteStorageConfig()
  const res = await appwriteFetchWithTimeout(
    `${endpoint}/storage/buckets/${bucketId}/files/${fileId}`,
    { headers: appwriteStorageHeaders() },
    12_000,
  )
  if (res.ok) {
    rememberAppwritePath(bucketId, fileId)
    return true
  }
  return false
}

/** Dedupe concurrent uploads of the same file id (avoids 409 storms). */
const inflightUploads = new Map<string, Promise<string>>()

/**
 * Upload a note screenshot. Returns storagePath for Firestore stub.
 * Existing file ids are skipped (GET / 409) — safe for re-save.
 */
export async function uploadNoteImageToAppwrite(
  imageId: string,
  dataUrl: string,
): Promise<string> {
  await ensureSharedAppwriteBucket()
  const { endpoint, bucketId } = readAppwriteStorageConfig()
  const fileId = toAppwriteFileId(imageId)
  const key = `${bucketId}/${fileId}`
  const cached = recallAppwritePath(bucketId, fileId)
  if (cached) return cached
  const pending = inflightUploads.get(key)
  if (pending) return pending

  const run = (async () => {
    if (await appwriteFileExists(bucketId, fileId)) {
      return rememberAppwritePath(bucketId, fileId)
    }

    const file = await dataUrlToFile(dataUrl, fileId)
    if (!file) throw new Error('Invalid image data URL')

    const form = new FormData()
    form.append('fileId', fileId)
    form.append('file', file)

    const res = await appwriteFetchWithTimeout(
      `${endpoint}/storage/buckets/${bucketId}/files`,
      {
        method: 'POST',
        headers: appwriteStorageHeaders(),
        body: form,
      },
      45_000,
    )
    // Already uploaded on a prior sync / parallel save — keep existing object
    if (res.status === 409 || res.ok) {
      return rememberAppwritePath(bucketId, fileId)
    }
    const text = await res.text()
    throw new Error(`Appwrite upload failed: ${res.status} ${text}`)
  })().finally(() => {
    inflightUploads.delete(key)
  })

  inflightUploads.set(key, run)
  return run
}

/** Download a note screenshot to a data URL. */
export async function downloadNoteImageFromAppwrite(
  storagePath: string,
): Promise<string> {
  const parsed = parseAppwriteStoragePath(storagePath)
  if (!parsed) return ''
  if (!isAppwriteNoteImagesConfigured()) return ''
  const { endpoint } = readAppwriteStorageConfig()
  const res = await appwriteFetchWithTimeout(
    `${endpoint}/storage/buckets/${parsed.bucketId}/files/${parsed.fileId}/view`,
    { headers: appwriteStorageHeaders() },
    30_000,
  )
  if (!res.ok) return ''
  const blob = await res.blob()
  return blobToDataUrl(blob)
}
