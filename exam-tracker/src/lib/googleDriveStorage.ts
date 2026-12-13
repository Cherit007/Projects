/**
 * ExamPulse binaries on the signed-in user's Google Drive (drive.file).
 * Creates/uses an "ExamPulse" folder; Firestore keeps metadata + storagePath.
 *
 * storagePath format: `gdrive:<fileId>`
 */

import {
  clearGoogleAccessToken,
  getGoogleDriveAccessToken,
  peekGoogleAccessToken,
} from './googleDriveAuth'

const DRIVE_API = 'https://www.googleapis.com/drive/v3'
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
const FOLDER_NAME = 'ExamPulse'
const FOLDER_LS_KEY = 'exampulse-gdrive-folder'
/** Firebase project number — Drive API must be enabled here (not Appwrite). */
export const DRIVE_API_ENABLE_URL =
  'https://console.developers.google.com/apis/api/drive.googleapis.com/overview?project=89705982194'

export type GdriveRef = { fileId: string }

/** When Drive API is disabled, stop all further calls this session. */
let driveDisabledUntil = 0
let folderEnsureInflight: Promise<string> | null = null
/** Trust cached folder id without a GET for this long (cuts Sync spam). */
const FOLDER_TRUST_MS = 6 * 60 * 60 * 1000
const FOLDER_TRUST_KEY = 'exampulse-gdrive-folder-trusted'
/** In-memory name→fileId so re-saves don't list Drive again. */
const nameIdCache = new Map<string, string>()
/** Coalesce parallel uploads of the same Drive filename (prevents duplicates). */
const inflightUploads = new Map<string, Promise<string>>()
/** Sequential/low-concurrency upload gate so large PDFs don't stampede the API. */
const UPLOAD_CONCURRENCY = 1
let uploadActive = 0
const uploadWaiters: Array<() => void> = []

async function withUploadSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (uploadActive >= UPLOAD_CONCURRENCY) {
    await new Promise<void>((resolve) => uploadWaiters.push(resolve))
  }
  uploadActive += 1
  try {
    return await fn()
  } finally {
    uploadActive -= 1
    const next = uploadWaiters.shift()
    if (next) next()
  }
}

export function isDriveCircuitOpen(): boolean {
  return Date.now() < driveDisabledUntil
}

/** Call on sign-out so the next account does not reuse folder ids. */
export function clearDriveFolderCache() {
  nameIdCache.clear()
  inflightUploads.clear()
  try {
    localStorage.removeItem(FOLDER_LS_KEY)
    localStorage.removeItem(FOLDER_TRUST_KEY)
  } catch {
    /* ignore */
  }
}

function assertDriveEnabled() {
  if (Date.now() < driveDisabledUntil) {
    throw new Error(
      `Google Drive API is disabled — enable it at ${DRIVE_API_ENABLE_URL} then hard-refresh and Sync`,
    )
  }
}

function tripDriveDisabled(detail?: string) {
  // Don't hammer the API — wait 10 minutes (or until reload)
  driveDisabledUntil = Date.now() + 10 * 60 * 1000
  console.warn('Google Drive API disabled for this session', detail || '')
}

export function encodeGdriveStoragePath(fileId: string): string {
  return `gdrive:${fileId}`
}

export function parseGdriveStoragePath(
  path: string | undefined,
): GdriveRef | null {
  if (!path) return null
  const m = /^gdrive:([a-zA-Z0-9_-]+)$/.exec(path.trim())
  if (!m) return null
  return { fileId: m[1]! }
}

export function isGdriveOrAppwritePath(path: string | undefined): boolean {
  if (!path) return false
  return path.startsWith('gdrive:') || path.startsWith('appwrite:')
}

let consentRetryUsed = false

async function driveFetch(
  url: string,
  init: RequestInit = {},
  timeoutMs = 60_000,
  retriedConsent = false,
): Promise<Response> {
  assertDriveEnabled()
  // Non-interactive: never open a login popup from background sync / parallel uploads
  const token = await getGoogleDriveAccessToken({ interactive: false })
  const ctrl = new AbortController()
  const t = window.setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const headers = new Headers(init.headers)
    headers.set('Authorization', `Bearer ${token}`)
    const res = await fetch(url, { ...init, headers, signal: ctrl.signal })
    if (res.status === 401 && !retriedConsent) {
      clearGoogleAccessToken()
      // Soft fail — caller falls back; user Sync can grant again once
      return res
    }
    if (res.status === 403) {
      const body = await res.clone().text().catch(() => '')
      // API not enabled — trip circuit breaker; do NOT pop login or retry
      if (
        /accessNotConfigured|SERVICE_DISABLED|has not been used/i.test(body)
      ) {
        tripDriveDisabled(body.slice(0, 200))
        return res
      }
      if (!retriedConsent && !consentRetryUsed) {
        // Missing drive.file scope — one interactive grant per page load max
        consentRetryUsed = true
        clearGoogleAccessToken()
        try {
          await getGoogleDriveAccessToken({
            interactive: true,
            forceConsent: true,
          })
          return driveFetch(url, init, timeoutMs, true)
        } catch {
          return res
        }
      }
    }
    return res
  } finally {
    window.clearTimeout(t)
  }
}

function rememberFolder(id: string) {
  try {
    localStorage.setItem(FOLDER_LS_KEY, id)
    localStorage.setItem(FOLDER_TRUST_KEY, String(Date.now()))
  } catch {
    /* ignore */
  }
}

function trustedCachedFolder(): string | null {
  try {
    const id = localStorage.getItem(FOLDER_LS_KEY)
    const trustedAt = Number(localStorage.getItem(FOLDER_TRUST_KEY) || 0)
    if (id && trustedAt && Date.now() - trustedAt < FOLDER_TRUST_MS) {
      return id
    }
  } catch {
    /* ignore */
  }
  return null
}

async function ensureExamPulseFolder(): Promise<string> {
  assertDriveEnabled()
  const trusted = trustedCachedFolder()
  if (trusted) return trusted
  if (folderEnsureInflight) return folderEnsureInflight

  folderEnsureInflight = (async () => {
  const cached = localStorage.getItem(FOLDER_LS_KEY)
  if (cached) {
    const check = await driveFetch(
      `${DRIVE_API}/files/${cached}?fields=id,trashed`,
      {},
      15_000,
    )
    if (check.ok) {
      const meta = (await check.json()) as { id?: string; trashed?: boolean }
      if (meta.id && !meta.trashed) {
        rememberFolder(meta.id)
        return meta.id
      }
    }
    localStorage.removeItem(FOLDER_LS_KEY)
    localStorage.removeItem(FOLDER_TRUST_KEY)
  }

  const q = encodeURIComponent(
    `name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
  )
  const list = await driveFetch(
    `${DRIVE_API}/files?q=${q}&spaces=drive&fields=files(id,name)&pageSize=5`,
    {},
    15_000,
  )
  if (!list.ok) {
    const text = await list.text()
    if (list.status === 403 && /accessNotConfigured|SERVICE_DISABLED|has not been used/i.test(text)) {
      tripDriveDisabled(text.slice(0, 200))
      throw new Error(
        `Enable Google Drive API for ExamPulse (project 89705982194): ${DRIVE_API_ENABLE_URL}`,
      )
    }
    throw new Error(`Drive folder list failed: ${list.status} ${text}`)
  }
  const body = (await list.json()) as { files?: { id: string }[] }
  const existing = body.files?.[0]?.id
  if (existing) {
    rememberFolder(existing)
    return existing
  }

  const create = await driveFetch(
    `${DRIVE_API}/files?fields=id`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    },
    15_000,
  )
  if (!create.ok) {
    const text = await create.text()
    throw new Error(
      `Drive create folder failed: ${create.status} ${text}. Enable the Google Drive API for this Firebase project if needed.`,
    )
  }
  const created = (await create.json()) as { id: string }
  rememberFolder(created.id)
  return created.id
  })().finally(() => {
    folderEnsureInflight = null
  })

  return folderEnsureInflight
}

async function findFileByName(
  folderId: string,
  name: string,
): Promise<string | null> {
  const cacheKey = `${folderId}:${name}`
  const hit = nameIdCache.get(cacheKey)
  if (hit) return hit
  const q = encodeURIComponent(
    `name='${name.replace(/'/g, "\\'")}' and '${folderId}' in parents and trashed=false`,
  )
  const res = await driveFetch(
    `${DRIVE_API}/files?q=${q}&spaces=drive&fields=files(id)&pageSize=1`,
    {},
    15_000,
  )
  if (!res.ok) return null
  const body = (await res.json()) as { files?: { id: string }[] }
  const id = body.files?.[0]?.id ?? null
  if (id) nameIdCache.set(cacheKey, id)
  return id
}

const APP_PROPS = { exampulse: '1' }

/** Multipart upload (screenshots / small files). Deduped by folder+name. */
async function uploadMultipart(
  folderId: string,
  name: string,
  blob: Blob,
  mime: string,
): Promise<string> {
  const cacheKey = `${folderId}:${name}`
  const inflight = inflightUploads.get(cacheKey)
  if (inflight) return inflight

  const job = withUploadSlot(async () => {
    const existing = await findFileByName(folderId, name)
    if (existing) return existing

    const meta = JSON.stringify({
      name,
      parents: [folderId],
      appProperties: APP_PROPS,
    })
    const boundary = `exampulse_${Date.now().toString(36)}`
    const preamble =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${meta}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: ${mime}\r\n\r\n`
    const epilogue = `\r\n--${boundary}--`
    const head = new TextEncoder().encode(preamble)
    const tail = new TextEncoder().encode(epilogue)
    const body = new Blob([head, blob, tail], {
      type: `multipart/related; boundary=${boundary}`,
    })

    const res = await driveFetch(
      `${DRIVE_UPLOAD}/files?uploadType=multipart&fields=id`,
      { method: 'POST', body },
      90_000,
    )
    if (!res.ok) {
      const text = await res.text()
      // Race: another tab created it
      if (res.status === 403 || res.status === 409 || res.status === 429) {
        if (res.status === 429) {
          await new Promise((r) => setTimeout(r, 1500))
        }
        const again = await findFileByName(folderId, name)
        if (again) return again
      }
      throw new Error(`Drive upload failed: ${res.status} ${text}`)
    }
    const created = (await res.json()) as { id: string }
    nameIdCache.set(cacheKey, created.id)
    return created.id
  }).finally(() => {
    inflightUploads.delete(cacheKey)
  })

  inflightUploads.set(cacheKey, job)
  return job
}

/** Resumable upload for large PDFs. Deduped by folder+name; concurrency-gated. */
async function uploadResumable(
  folderId: string,
  name: string,
  blob: Blob,
  mime: string,
): Promise<string> {
  const cacheKey = `${folderId}:${name}`
  const inflight = inflightUploads.get(cacheKey)
  if (inflight) return inflight

  const job = withUploadSlot(async () => {
    const existing = await findFileByName(folderId, name)
    if (existing) return existing

    const token = await getGoogleDriveAccessToken({ interactive: false })
    const init = await fetch(
      `${DRIVE_UPLOAD}/files?uploadType=resumable&fields=id`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': mime,
          'X-Upload-Content-Length': String(blob.size),
        },
        body: JSON.stringify({
          name,
          parents: [folderId],
          appProperties: APP_PROPS,
        }),
      },
    )
    if (!init.ok) {
      const text = await init.text()
      if (init.status === 403 || init.status === 409 || init.status === 429) {
        const again = await findFileByName(folderId, name)
        if (again) return again
      }
      throw new Error(`Drive resumable init failed: ${init.status} ${text}`)
    }
    const location = init.headers.get('Location')
    if (!location) throw new Error('Drive resumable upload missing Location')

    const put = await fetch(location, {
      method: 'PUT',
      headers: {
        'Content-Type': mime,
        'Content-Length': String(blob.size),
      },
      body: blob,
    })
    if (!put.ok) {
      const text = await put.text()
      const again = await findFileByName(folderId, name)
      if (again) return again
      throw new Error(`Drive resumable upload failed: ${put.status} ${text}`)
    }
    const created = (await put.json()) as { id: string }
    nameIdCache.set(cacheKey, created.id)
    return created.id
  }).finally(() => {
    inflightUploads.delete(cacheKey)
  })

  inflightUploads.set(cacheKey, job)
  return job
}

function safeName(raw: string, ext: string): string {
  const base = raw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80)
  return `${base || 'file'}.${ext}`
}

export async function uploadNoteImageToDrive(
  imageId: string,
  dataUrl: string,
): Promise<string> {
  if (isDriveCircuitOpen()) {
    throw new Error('Drive API disabled — skipping note image upload')
  }
  if (!dataUrl.startsWith('data:')) throw new Error('Invalid image data URL')
  if (!peekGoogleAccessToken()) {
    throw new Error('Drive token idle — tap Sync once to upload screenshots')
  }
  const res = await fetch(dataUrl)
  const blob = await res.blob()
  const mime = blob.type || 'image/jpeg'
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg'
  const folderId = await ensureExamPulseFolder()
  const fileId = await uploadMultipart(
    folderId,
    safeName(`note_${imageId}`, ext),
    blob,
    mime,
  )
  return encodeGdriveStoragePath(fileId)
}

export async function uploadPdfToDrive(
  uid: string,
  docId: string,
  blob: Blob,
): Promise<string> {
  if (isDriveCircuitOpen()) {
    throw new Error('Drive API disabled — skipping PDF upload')
  }
  if (!peekGoogleAccessToken()) {
    throw new Error('Drive token idle — tap Sync once to upload PDFs')
  }
  const folderId = await ensureExamPulseFolder()
  const mime = blob.type || 'application/pdf'
  const name = safeName(`pdf_${uid.slice(0, 8)}_${docId}`, 'pdf')
  // Multipart is fine under ~5MB; resumable for larger study PDFs
  const fileId =
    blob.size > 4 * 1024 * 1024
      ? await uploadResumable(folderId, name, blob, mime)
      : await uploadMultipart(folderId, name, blob, mime)
  return encodeGdriveStoragePath(fileId)
}

export async function downloadFromDrive(storagePath: string): Promise<Blob | null> {
  const parsed = parseGdriveStoragePath(storagePath)
  if (!parsed) return null
  if (isDriveCircuitOpen()) return null
  try {
    const res = await driveFetch(
      `${DRIVE_API}/files/${parsed.fileId}?alt=media`,
      {},
      120_000,
    )
    if (!res.ok) return null
    return res.blob()
  } catch (e) {
    console.warn('Drive download failed', e)
    return null
  }
}

export async function downloadNoteImageFromDrive(
  storagePath: string,
): Promise<string> {
  const blob = await downloadFromDrive(storagePath)
  if (!blob) return ''
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(blob)
  })
}

export async function deleteFromDrive(storagePath: string): Promise<void> {
  const parsed = parseGdriveStoragePath(storagePath)
  if (!parsed) return
  await driveFetch(`${DRIVE_API}/files/${parsed.fileId}`, { method: 'DELETE' }, 30_000).catch(
    () => undefined,
  )
}

/** Lightweight status for Sync check — no Drive API calls. */
export async function googleDriveStatus(): Promise<string> {
  try {
    if (Date.now() < driveDisabledUntil) {
      return `API DISABLED — enable then wait 2–5 min: ${DRIVE_API_ENABLE_URL}`
    }
    if (!peekGoogleAccessToken()) {
      return 'token idle — tap Sync once to connect Drive (then stays quiet ~1h)'
    }
    const trusted = trustedCachedFolder()
    if (trusted) {
      return `ok (cached folder …${trusted.slice(-6)})`
    }
    const cached = localStorage.getItem(FOLDER_LS_KEY)
    if (cached) {
      return `ok (folder …${cached.slice(-6)} — will verify on next save)`
    }
    return 'token ready — ExamPulse folder created on first PDF/screenshot save'
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return msg.slice(0, 160)
  }
}
