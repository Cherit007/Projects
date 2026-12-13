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

export type GdriveRef = { fileId: string }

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
    if (res.status === 403 && !retriedConsent && !consentRetryUsed) {
      const body = await res.clone().text().catch(() => '')
      // API not enabled / quota — do not pop login
      if (/accessNotConfigured|has not been used|API_KEY/i.test(body)) {
        return res
      }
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
    return res
  } finally {
    window.clearTimeout(t)
  }
}

async function ensureExamPulseFolder(): Promise<string> {
  const cached = localStorage.getItem(FOLDER_LS_KEY)
  if (cached) {
    const check = await driveFetch(
      `${DRIVE_API}/files/${cached}?fields=id,trashed`,
      {},
      15_000,
    )
    if (check.ok) {
      const meta = (await check.json()) as { id?: string; trashed?: boolean }
      if (meta.id && !meta.trashed) return meta.id
    }
    localStorage.removeItem(FOLDER_LS_KEY)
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
    if (list.status === 403 && /accessNotConfigured|has not been used/i.test(text)) {
      throw new Error(
        'Google Drive API is not enabled for this project — enable it in Google Cloud Console, then Sync again',
      )
    }
    throw new Error(`Drive folder list failed: ${list.status} ${text}`)
  }
  const body = (await list.json()) as { files?: { id: string }[] }
  const existing = body.files?.[0]?.id
  if (existing) {
    localStorage.setItem(FOLDER_LS_KEY, existing)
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
  localStorage.setItem(FOLDER_LS_KEY, created.id)
  return created.id
}

async function findFileByName(
  folderId: string,
  name: string,
): Promise<string | null> {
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
  return body.files?.[0]?.id ?? null
}

/** Multipart upload (screenshots / small files). */
async function uploadMultipart(
  folderId: string,
  name: string,
  blob: Blob,
  mime: string,
): Promise<string> {
  const existing = await findFileByName(folderId, name)
  if (existing) return existing

  const meta = JSON.stringify({
    name,
    parents: [folderId],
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
    if (res.status === 403 || res.status === 409) {
      const again = await findFileByName(folderId, name)
      if (again) return again
    }
    throw new Error(`Drive upload failed: ${res.status} ${text}`)
  }
  const created = (await res.json()) as { id: string }
  return created.id
}

/** Resumable upload for large PDFs. */
async function uploadResumable(
  folderId: string,
  name: string,
  blob: Blob,
  mime: string,
): Promise<string> {
  const existing = await findFileByName(folderId, name)
  if (existing) return existing

  const token = await getGoogleDriveAccessToken()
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
      body: JSON.stringify({ name, parents: [folderId] }),
    },
  )
  if (!init.ok) {
    const text = await init.text()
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
  return created.id
}

function safeName(raw: string, ext: string): string {
  const base = raw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80)
  return `${base || 'file'}.${ext}`
}

export async function uploadNoteImageToDrive(
  imageId: string,
  dataUrl: string,
): Promise<string> {
  if (!dataUrl.startsWith('data:')) throw new Error('Invalid image data URL')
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
  const res = await driveFetch(
    `${DRIVE_API}/files/${parsed.fileId}?alt=media`,
    {},
    120_000,
  )
  if (!res.ok) return null
  return res.blob()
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

/** Lightweight status for Sync check. */
export async function googleDriveStatus(): Promise<string> {
  try {
    if (!peekGoogleAccessToken()) {
      return 'token idle — tap Sync once to connect Drive (then stays quiet ~1h)'
    }
    const folderId = await ensureExamPulseFolder()
    return `ok (ExamPulse folder …${folderId.slice(-6)})`
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return msg.slice(0, 120)
  }
}
