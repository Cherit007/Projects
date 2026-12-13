/**
 * Google OAuth access tokens for Drive (drive.file scope).
 * Firebase ID tokens are not enough — Drive needs a Google access token
 * from the same Google sign-in.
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

type TokenCache = { token: string; expiresAt: number }

let cached: TokenCache | null = null
let inflight: Promise<string> | null = null

export function createGoogleProvider(opts?: {
  forceConsent?: boolean
}): GoogleAuthProvider {
  const provider = new GoogleAuthProvider()
  provider.addScope(DRIVE_FILE_SCOPE)
  provider.setCustomParameters(
    opts?.forceConsent
      ? { prompt: 'consent' }
      : { prompt: 'select_account' },
  )
  return provider
}

/** Persist token from a Firebase Google credential result. */
export function captureGoogleAccessToken(result: UserCredential): string | null {
  const cred = GoogleAuthProvider.credentialFromResult(result)
  const token = cred?.accessToken || null
  if (token) {
    // Google access tokens typically last ~1 hour
    cached = { token, expiresAt: Date.now() + 55 * 60 * 1000 }
  }
  return token
}

export function clearGoogleAccessToken() {
  cached = null
}

export function peekGoogleAccessToken(): string | null {
  if (cached && Date.now() < cached.expiresAt - 30_000) return cached.token
  return null
}

async function requestDriveToken(forceConsent: boolean): Promise<string> {
  const auth = getFirebaseAuth()
  const user = auth?.currentUser
  if (!auth || !user) {
    throw new Error('Sign in with Google to sync files to Drive')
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
      throw new Error('Google Drive permission popup was closed')
    }
    result = await signInWithPopup(auth, provider)
  }
  const token = captureGoogleAccessToken(result)
  if (!token) {
    throw new Error(
      'Google Drive access not granted — allow Drive when the Google prompt appears',
    )
  }
  return token
}

/**
 * Return a valid Google access token with Drive scope.
 * Reuses cache; otherwise reauthenticates with a popup.
 * Pass forceConsent after a 403 so Google shows the Drive permission screen.
 */
export async function getGoogleDriveAccessToken(
  opts?: { forceConsent?: boolean },
): Promise<string> {
  if (!opts?.forceConsent) {
    const existing = peekGoogleAccessToken()
    if (existing) return existing
  } else {
    clearGoogleAccessToken()
  }
  if (inflight) return inflight

  inflight = requestDriveToken(Boolean(opts?.forceConsent)).finally(() => {
    inflight = null
  })

  return inflight
}

/** Soft probe: true when signed in (token may still need a popup later). */
export function canUseGoogleDrive(user: User | null | undefined): boolean {
  return Boolean(user)
}
