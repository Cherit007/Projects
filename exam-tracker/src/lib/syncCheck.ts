/** Side-by-side local vs cloud counts so a device can show why data is missing. */

import { collection, doc, getDoc, getDocs } from 'firebase/firestore'
import { getFirebaseAuth, getFirebaseDb } from './firebase'
import { googleDriveStatus } from './googleDriveStorage'
import { exportProgressSnapshot } from '../hooks/useProgress'
import { listVideoNotes } from '../utils/videoNotesDb'
import { listPdfDocs } from '../utils/pdfStudyDb'
import { normalizeVideoEntries } from '../utils/videoLibrary'

declare const __EXAMPULSE_BUILD__: string

export type SyncCheckReport = {
  build: string
  checkedAt: string
  online: boolean
  userAgent: string
  account: string | null
  uid: string | null
  local: { videos: number; notes: number; pdfs: number }
  cloud: {
    videos: number | null
    notes: number | null
    pdfs: number | null
  }
  appwrite: string
  googleDrive: string
  errors: string[]
}

function errText(label: string, e: unknown): string {
  const code = (e as { code?: string })?.code
  const msg = e instanceof Error ? e.message : String(e)
  return `${label}: ${code ? `${code} — ` : ''}${msg}`
}

async function appwriteStatus(): Promise<string> {
  const endpoint = String(
    import.meta.env.VITE_APPWRITE_ENDPOINT || 'https://nyc.cloud.appwrite.io/v1',
  ).replace(/\/$/, '')
  const project = String(
    import.meta.env.VITE_APPWRITE_PROJECT_ID || '69916a1f0034b93fdd9a',
  )
  try {
    const res = await fetch(`${endpoint}/health/version`, {
      headers: { 'X-Appwrite-Project': project },
    })
    if (res.ok) return 'ok'
    const body = (await res.json().catch(() => ({}))) as { type?: string }
    if (body.type === 'project_paused') {
      return 'PAUSED — restore the project in the Appwrite console (screenshots/PDFs won’t sync)'
    }
    return `HTTP ${res.status}${body.type ? ` (${body.type})` : ''}`
  } catch (e) {
    return errText('unreachable', e)
  }
}

export async function runSyncCheck(): Promise<SyncCheckReport> {
  const errors: string[] = []
  const user = getFirebaseAuth()?.currentUser ?? null

  const local = { videos: 0, notes: 0, pdfs: 0 }
  local.videos = exportProgressSnapshot().videoLibrary.length
  try {
    local.notes = (await listVideoNotes()).length
  } catch (e) {
    errors.push(errText('local notes (IndexedDB)', e))
  }
  try {
    local.pdfs = (await listPdfDocs()).length
  } catch (e) {
    errors.push(errText('local PDFs (IndexedDB)', e))
  }

  const cloud: SyncCheckReport['cloud'] = { videos: null, notes: null, pdfs: null }
  const db = getFirebaseDb()
  if (user && db) {
    try {
      const snap = await getDoc(doc(db, 'users', user.uid))
      const data = snap.exists() ? snap.data() : null
      const app = (data?.app ?? data ?? {}) as { videoLibrary?: unknown }
      cloud.videos = normalizeVideoEntries(app.videoLibrary).length
    } catch (e) {
      errors.push(errText('cloud videos', e))
    }
    try {
      const snap = await getDocs(collection(db, 'users', user.uid, 'notes'))
      cloud.notes = snap.docs.filter((d) => !d.data().deleted).length
    } catch (e) {
      errors.push(errText('cloud notes', e))
    }
    try {
      const snap = await getDocs(collection(db, 'users', user.uid, 'pdfDocs'))
      cloud.pdfs = snap.docs.filter((d) => !d.data().deleted).length
    } catch (e) {
      errors.push(errText('cloud PDFs', e))
    }
  }

  return {
    build: typeof __EXAMPULSE_BUILD__ === 'string' ? __EXAMPULSE_BUILD__ : 'dev',
    checkedAt: new Date().toISOString(),
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    userAgent: typeof navigator === 'undefined' ? '' : navigator.userAgent,
    account: user ? user.email || user.displayName || '(no email)' : null,
    uid: user?.uid ?? null,
    local,
    cloud,
    appwrite: await appwriteStatus(),
    googleDrive: await googleDriveStatus(),
    errors,
  }
}

export function formatSyncCheck(r: SyncCheckReport): string {
  const c = (n: number | null) => (n == null ? '—' : String(n))
  return [
    `ExamPulse sync check · build ${r.build}`,
    `Account: ${r.account ?? 'NOT SIGNED IN'}${r.uid ? ` (uid …${r.uid.slice(-6)})` : ''}`,
    `Online: ${r.online ? 'yes' : 'no'}`,
    `Videos  — this device ${r.local.videos} · cloud ${c(r.cloud.videos)}`,
    `Notes   — this device ${r.local.notes} · cloud ${c(r.cloud.notes)}`,
    `PDFs    — this device ${r.local.pdfs} · cloud ${c(r.cloud.pdfs)}`,
    `Google Drive (PDFs + screenshots): ${r.googleDrive}`,
    `Appwrite (legacy fallback): ${r.appwrite}`,
    ...(r.errors.length ? ['Errors:', ...r.errors.map((e) => `  ${e}`)] : []),
    `Checked ${r.checkedAt}`,
    r.userAgent,
  ].join('\n')
}
