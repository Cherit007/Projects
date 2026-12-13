import {
  browserLocalPersistence,
  getRedirectResult,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth'
import {
  captureGoogleAccessToken,
  clearGoogleAccessToken,
  createGoogleProvider,
  ensureDriveAccessForSync,
} from '../lib/googleDriveAuth'
import { clearDriveFolderCache } from '../lib/googleDriveStorage'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  beginCloudHydrate,
  endCloudHydrate,
  flushCloudSave,
  getCloudUser,
  mergeAppState,
  pullCloudState,
  setCloudUser,
} from '../lib/cloudSync'
import { reconcileAllCloud } from '../lib/cloudReconcile'
import { emitCloudReconciled } from '../lib/cloudEvents'
import { getFirebaseAuth, isFirebaseConfigured } from '../lib/firebase'
import {
  exportProgressSnapshot,
  replaceProgressState,
  type AppState,
} from '../hooks/useProgress'

type AuthContextValue = {
  configured: boolean
  user: User | null
  loading: boolean
  syncing: boolean
  error: string | null
  signInWithGoogle: () => Promise<void>
  signOutUser: () => Promise<void>
  /** Re-pull cloud progress + notes/PDFs into this device. */
  syncNow: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

/**
 * In-app webviews (Instagram, Facebook, Gmail…) cannot open the Google popup.
 * Redirect is no fallback either: the app (github.io) and the Firebase
 * authDomain (firebaseapp.com) differ, so partitioned storage drops the result.
 */
function isInAppWebView(): boolean {
  if (typeof navigator === 'undefined') return false
  return /FBAN|FBAV|Instagram|Line\/|; wv\)|GSA\//i.test(navigator.userAgent || '')
}

async function runCloudHydrate(next: User): Promise<string | null> {
  setCloudUser(next.uid)
  beginCloudHydrate()
  const warnings: string[] = []
  try {
    let cloud: AppState | null = null
    try {
      cloud = await pullCloudState(next.uid)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      throw new Error(`Could not read cloud progress (${msg})`)
    }
    const local = exportProgressSnapshot()
    const merged: AppState = cloud ? mergeAppState(local, cloud) : local
    // Apply YouTube library / progress before ending hydrate lock
    replaceProgressState(merged)
    endCloudHydrate()
    try {
      await flushCloudSave(merged, {
        email: next.email,
        displayName: next.displayName,
      })
    } catch (e) {
      // Local already has the merged view — don't fail the whole sync
      const msg = e instanceof Error ? e.message : String(e)
      warnings.push(`upload progress: ${msg}`)
      console.warn('Cloud progress flush failed', e)
    }
    // Progress + YouTube library live in `app` above.
    // Reconcile PDFs, notes/links, notebooks, and practice bank into IDB
    // (each collection isolated so one failure cannot blank the rest).
    try {
      const r = await reconcileAllCloud(next.uid)
      emitCloudReconciled({
        uid: next.uid,
        notesPulled: r.notes.pulled,
        notebooksPulled: r.notebooks.pulled,
        pdfsPulled: r.pdfs.pulled,
      })
      if (r.errors.length) {
        warnings.push(...r.errors)
        console.warn('Partial cloud reconcile', r.errors)
      } else if (
        r.notes.pulled === 0 &&
        r.notes.pushed === 0 &&
        r.pdfs.pulled === 0 &&
        r.pdfs.pushed === 0
      ) {
        // Not an error — helps debug "other device empty" when nothing moved
        console.info(
          'Cloud reconcile: nothing to pull/push (already in sync or both empty)',
          r,
        )
      }
    } catch (e) {
      console.warn('Cloud collections reconcile failed', e)
      // Still notify hooks so they re-read whatever local state exists
      emitCloudReconciled({ uid: next.uid })
      const msg = e instanceof Error ? e.message : String(e)
      warnings.push(`collections: ${msg}`)
    }
  } finally {
    endCloudHydrate()
  }
  return warnings.length ? warnings.slice(0, 3).join(' · ') : null
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(isFirebaseConfigured)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const lastHydrateAt = useRef(0)

  useEffect(() => {
    const auth = getFirebaseAuth()
    if (!auth) {
      setLoading(false)
      return
    }

    // Persist session across mobile Chrome process kills / tab discards
    void setPersistence(auth, browserLocalPersistence).catch(() => undefined)

    // Surface redirect sign-in result / failures (rare popup-blocked path)
    void getRedirectResult(auth)
      .then((result) => {
        if (result) captureGoogleAccessToken(result)
      })
      .catch((e) => {
        const msg = e instanceof Error ? e.message : 'Sign-in failed'
        console.warn('Google redirect sign-in failed', e)
        setError(msg)
      })

    const unsub = onAuthStateChanged(auth, (next) => {
      void (async () => {
        setUser(next)
        setError(null)
        if (!next) {
          setCloudUser(null)
          clearGoogleAccessToken()
          setLoading(false)
          return
        }

        setSyncing(true)
        try {
          const warn = await runCloudHydrate(next)
          lastHydrateAt.current = Date.now()
          setError(
            warn
              ? `Partial sync: ${warn}. Tap Sync issue for a full report.`
              : null,
          )
        } catch (e) {
          console.warn(e)
          const detail =
            e instanceof Error && e.message
              ? e.message
              : 'Could not reach Firebase'
          setError(
            `Cloud sync failed: ${detail}. Tap Sync, or open Prep lab → Run sync check.`,
          )
          // Ensure hooks still refresh local IDB even if pull failed
          emitCloudReconciled({ uid: next.uid })
        } finally {
          setSyncing(false)
          setLoading(false)
        }
      })()
    })

    // Mobile Chrome suspends tabs — occasional re-pull when returning.
    // 5 min floor so flipping apps does not re-hit every Firestore collection.
    const onVis = () => {
      if (document.visibilityState !== 'visible') return
      const u = auth.currentUser
      if (!u) return
      const age = Date.now() - lastHydrateAt.current
      if (age < 5 * 60_000) return
      void (async () => {
        setSyncing(true)
        try {
          await runCloudHydrate(u)
          lastHydrateAt.current = Date.now()
          setError(null)
        } catch (e) {
          console.warn('Resume cloud hydrate failed', e)
        } finally {
          setSyncing(false)
        }
      })()
    }
    document.addEventListener('visibilitychange', onVis)

    return () => {
      unsub()
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])

  const signInWithGoogle = useCallback(async () => {
    const auth = getFirebaseAuth()
    if (!auth) {
      setError(
        'Firebase is not configured yet. Add your project keys to enable login.',
      )
      return
    }
    setError(null)
    setSyncing(true)
    if (isInAppWebView()) {
      setError(
        'Open ExamPulse in Chrome (⋮ → Open in Chrome) to sign in — in-app browsers block Google login.',
      )
      setSyncing(false)
      return
    }
    // Include drive.file once at sign-in; token is cached so Sync stays quiet
    const provider = createGoogleProvider({ pickAccount: true })
    try {
      // Popup on every device: mobile Chrome opens it as a tab and returns
      // the result via postMessage, which survives cross-site storage partitioning.
      const result = await signInWithPopup(auth, provider)
      captureGoogleAccessToken(result)
    } catch (e) {
      const code = (e as { code?: string })?.code ?? ''
      const msg = e instanceof Error ? e.message : 'Sign-in failed'
      if (code === 'auth/popup-blocked') {
        try {
          await signInWithRedirect(auth, provider)
          return
        } catch (e2) {
          setError(e2 instanceof Error ? e2.message : msg)
          setSyncing(false)
          return
        }
      }
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        setSyncing(false)
        return
      }
      setError(msg)
      setSyncing(false)
    }
  }, [])

  const syncNow = useCallback(async () => {
    const auth = getFirebaseAuth()
    const next = auth?.currentUser
    if (!next) {
      setError('Sign in to sync notes and videos across devices.')
      return
    }
    setError(null)
    setSyncing(true)
    try {
      // At most one Drive permission popup per Sync (token then reused)
      await ensureDriveAccessForSync()
      const warn = await runCloudHydrate(next)
      lastHydrateAt.current = Date.now()
      setError(
        warn
          ? `Partial sync: ${warn}. Tap Sync issue for a full report.`
          : null,
      )
    } catch (e) {
      console.warn(e)
      const detail =
        e instanceof Error && e.message ? e.message : 'Check your connection'
      setError(`Sync failed: ${detail}`)
    } finally {
      setSyncing(false)
    }
  }, [])

  const signOutUser = useCallback(async () => {
    const auth = getFirebaseAuth()
    if (!auth) return
    if (getCloudUser()) {
      try {
        await flushCloudSave(exportProgressSnapshot())
      } catch {
        /* ignore */
      }
    }
    await signOut(auth)
    clearGoogleAccessToken()
    clearDriveFolderCache()
    setCloudUser(null)
  }, [])

  const value = useMemo(
    () => ({
      configured: isFirebaseConfigured,
      user,
      loading,
      syncing,
      error,
      signInWithGoogle,
      signOutUser,
      syncNow,
    }),
    [user, loading, syncing, error, signInWithGoogle, signOutUser, syncNow],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
