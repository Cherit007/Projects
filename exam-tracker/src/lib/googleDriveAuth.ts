/**
 * Google OAuth access tokens for Drive (drive.file scope).
 * Firebase keeps you signed in; Drive needs a separate Google access token.
 * We persist that token in sessionStorage so Sync does not pop login every time.
 */

import {
  GoogleAuthProvider,
  reauthenticateWithPopup,
  signInWithPopup,
  type User,
  type UserCredential,
} from 'firebase/auth'
import { getFirebaseAuth } from './firebase'

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file'

/** localStorage so a refresh / second tab reuses the Drive token (~1h). */
const STORAGE_KEY = 'exampulse-gdrive-token'

type TokenCache = { token: string; expiresAt: number; uid: string }

let memory: TokenCache | null = null
let inflightInteractive: Promise<string> | null = null
/** After a failed interactive grant this session, don't keep popping. */
let deniedThisSession = false

function readStored(uid: string): TokenCache | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as TokenCache
    if (
      parsed?.token &&
      parsed.uid === uid &&
      typeof parsed.expiresAt === 'number' &&
      Date.now() < parsed.expiresAt - 30_000
    ) {
      return parsed
    }
  } catch {
    /* ignore */
  }
  return null
}

function writeStored(entry: TokenCache | null) {
  memory = entry
  try {
    if (!entry) localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(entry))
  } catch {
    /* ignore */
  }
}

export function createGoogleProvider(opts?: {
  forceConsent?: boolean
  pickAccount?: boolean
}): GoogleAuthProvider {
  const provider = new GoogleAuthProvider()
  provider.addScope(DRIVE_FILE_SCOPE)
  if (opts?.forceConsent) {
    provider.setCustomParameters({ prompt: 'consent' })
  } else if (opts?.pickAccount) {
    provider.setCustomParameters({ prompt: 'select_account' })
  }
  // Otherwise: no prompt param — returning users stay quiet
  return provider
}

/** Persist token from a Firebase Google credential result. */
export function captureGoogleAccessToken(
  result: UserCredential,
): string | null {
  const cred = GoogleAuthProvider.credentialFromResult(result)
  const token = cred?.accessToken || null
  const uid = result.user?.uid
  if (token && uid) {
    deniedThisSession = false
    writeStored({
      token,
      uid,
      expiresAt: Date.now() + 55 * 60 * 1000,
    })
  }
  return token
}

export function clearGoogleAccessToken() {
  memory = null
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
}

export function peekGoogleAccessToken(): string | null {
  const uid = getFirebaseAuth()?.currentUser?.uid
  if (!uid) return null
  if (memory && memory.uid === uid && Date.now() < memory.expiresAt - 30_000) {
    return memory.token
  }
  const stored = readStored(uid)
  if (stored) {
    memory = stored
    return stored.token
  }
  return null
}

async function interactiveDriveToken(forceConsent: boolean): Promise<string> {
  const auth = getFirebaseAuth()
  const user = auth?.currentUser
  if (!auth || !user) {
    throw new Error('Sign in with Google to sync files to Drive')
  }
  if (deniedThisSession && !forceConsent) {
    throw new Error('Google Drive permission was declined this session')
  }

  const provider = createGoogleProvider({ forceConsent })
  let result: UserCredential
  try {
    result = await reauthenticateWithPopup(user, provider)
  } catch (e) {
    const code = (e as { code?: string })?.code ?? ''
    if (
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request'
    ) {
      deniedThisSession = true
      throw new Error('Google Drive permission popup was closed')
    }
    try {
      result = await signInWithPopup(auth, provider)
    } catch (e2) {
      const code2 = (e2 as { code?: string })?.code ?? ''
      if (
        code2 === 'auth/popup-closed-by-user' ||
        code2 === 'auth/cancelled-popup-request'
      ) {
        deniedThisSession = true
      }
      throw e2
    }
  }
  const token = captureGoogleAccessToken(result)
  if (!token) {
    deniedThisSession = true
    throw new Error(
      'Google Drive access not granted — allow Drive when the Google prompt appears',
    )
  }
  return token
}

/**
 * @param interactive - if true, may open a Google popup once.
 *   Background sync must pass false so hydrate never spam-logins.
 */
export async function getGoogleDriveAccessToken(opts?: {
  interactive?: boolean
  forceConsent?: boolean
}): Promise<string> {
  const interactive = Boolean(opts?.interactive || opts?.forceConsent)
  const existing = peekGoogleAccessToken()
  if (existing && !opts?.forceConsent) return existing

  if (!interactive) {
    throw new Error('Google Drive token not available (non-interactive)')
  }

  if (opts?.forceConsent) clearGoogleAccessToken()

  if (inflightInteractive) return inflightInteractive
  inflightInteractive = interactiveDriveToken(
    Boolean(opts?.forceConsent),
  ).finally(() => {
    inflightInteractive = null
  })
  return inflightInteractive
}

/**
 * One quiet attempt to obtain Drive access for a user-initiated Sync.
 * Returns false if the user closed the popup — callers should continue
 * with Appwrite/Firebase fallbacks instead of retrying.
 */
export async function ensureDriveAccessForSync(): Promise<boolean> {
  if (peekGoogleAccessToken()) return true
  if (deniedThisSession) return false
  try {
    await getGoogleDriveAccessToken({ interactive: true })
    return true
  } catch (e) {
    console.warn('Drive access not granted for sync', e)
    return false
  }
}

export function canUseGoogleDrive(user: User | null | undefined): boolean {
  return Boolean(user)
}
