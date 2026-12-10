/**
 * Note screenshots via Appwrite Storage (Cloud NYC).
 * Uses the REST API with a storage-scoped API key (same credentials as the
 * Appwrite S3 gateway: project id = access key, API key = secret).
 *
 * Set at build time:
 *   VITE_APPWRITE_ENDPOINT      (default https://nyc.cloud.appwrite.io/v1)
 *   VITE_APPWRITE_PROJECT_ID
 *   VITE_APPWRITE_API_KEY
 *   VITE_APPWRITE_NOTE_BUCKET    (default 699f53cc002ac8e00a61 = player_photos)
 */

const DEFAULT_ENDPOINT = 'https://nyc.cloud.appwrite.io/v1'
const DEFAULT_PROJECT = '69916a1f0034b93fdd9a'
/** Appwrite bucket id for "player_photos" (name ≠ id). */
const DEFAULT_BUCKET = '699f53cc002ac8e00a61'

export type AppwriteImageRef = {
  bucketId: string
  fileId: string
}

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
    import.meta.env.VITE_APPWRITE_NOTE_BUCKET || DEFAULT_BUCKET,
  ).trim()
  return { endpoint, projectId, apiKey, bucketId }
}

export function isAppwriteNoteImagesConfigured(): boolean {
  const { endpoint, projectId, apiKey, bucketId } = readConfig()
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

function headers(json = false): HeadersInit {
  const { projectId, apiKey } = readConfig()
  const h: Record<string, string> = {
    'X-Appwrite-Project': projectId,
    'X-Appwrite-Key': apiKey,
  }
  if (json) h['Content-Type'] = 'application/json'
  return h
}

/** Mobile networks can hang forever on Appwrite — fail soft with a deadline. */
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

/** Ensure the note screenshot bucket exists (idempotent). */
export async function ensureNoteImagesBucket(): Promise<void> {
  if (!isAppwriteNoteImagesConfigured()) {
    throw new Error('Appwrite note images are not configured')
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
        throw new Error(`Appwrite bucket check failed: ${get.status} ${text}`)
      }
      const create = await fetchWithTimeout(
        `${endpoint}/storage/buckets`,
        {
          method: 'POST',
          headers: headers(true),
          body: JSON.stringify({
            bucketId,
            name: 'Note screenshots',
            permissions: ['read("any")', 'write("any")'],
            fileSecurity: false,
            enabled: true,
            maximumFileSize: 8 * 1024 * 1024,
            allowedFileExtensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'],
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
    })().catch((e) => {
      bucketReady = null
      throw e
    })
  }
  await bucketReady
}

/** Dedupe concurrent uploads of the same file id (avoids 409 storms). */
const inflightUploads = new Map<string, Promise<string>>()

/**
 * Upload a note screenshot. Returns storagePath for Firestore stub.
 * Existing file ids (409) are treated as already synced — safe for re-save.
 */
export async function uploadNoteImageToAppwrite(
  imageId: string,
  dataUrl: string,
): Promise<string> {
  await ensureNoteImagesBucket()
  const { endpoint, bucketId } = readConfig()
  const fileId = toAppwriteFileId(imageId)
  const key = `${bucketId}/${fileId}`
  const pending = inflightUploads.get(key)
  if (pending) return pending

  const run = (async () => {
    const file = await dataUrlToFile(dataUrl, fileId)
    if (!file) throw new Error('Invalid image data URL')

    const form = new FormData()
    form.append('fileId', fileId)
    form.append('file', file)

    const res = await fetchWithTimeout(
      `${endpoint}/storage/buckets/${bucketId}/files`,
      {
        method: 'POST',
        headers: headers(),
        body: form,
      },
      45_000,
    )
    // Already uploaded on a prior sync / parallel save — keep existing object
    if (res.status === 409) {
      return encodeAppwriteStoragePath(bucketId, fileId)
    }
    if (!res.ok) {
      const text = await res.text()
      throw new Error(`Appwrite upload failed: ${res.status} ${text}`)
    }
    return encodeAppwriteStoragePath(bucketId, fileId)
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
  const { endpoint } = readConfig()
  const res = await fetchWithTimeout(
    `${endpoint}/storage/buckets/${parsed.bucketId}/files/${parsed.fileId}/view`,
    { headers: headers() },
    30_000,
  )
  if (!res.ok) return ''
  const blob = await res.blob()
  return blobToDataUrl(blob)
}
