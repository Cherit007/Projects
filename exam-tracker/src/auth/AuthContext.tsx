import {
  GoogleAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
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

/** Popups are unreliable on mobile / in-app browsers — use redirect there. */
function prefersRedirectAuth(): boolean {
  if (typeof window === 'undefined') return false
  const ua = navigator.userAgent || ''
  if (/Android|iPhone|iPad|iPod|Mobile|CriOS|FxiOS/i.test(ua)) return true
  // Touch-first narrow viewports (phones / small tablets)
  try {
    if (window.matchMedia('(max-width: 820px) and (pointer: coarse)').matches) {
      return true
    }
  } catch {
    /* ignore */
  }
  return false
}

async function runCloudHydrate(next: User): Promise<void> {
  setCloudUser(next.uid)
  const cloud = await pullCloudState(next.uid)
  const local = exportProgressSnapshot()
  const merged: AppState = cloud ? mergeAppState(local, cloud) : local
  replaceProgressState(merged)
  await flushCloudSave(merged, {
    email: next.email,
    displayName: next.displayName,
  })
  // Progress + YouTube library live in `app` above.
  // Reconcile PDFs, notes/links, notebooks, and practice bank into IDB.
  try {
    const r = await reconcileAllCloud(next.uid)
    emitCloudReconciled({
      uid: next.uid,
      notesPulled: r.notes.pulled,
      notebooksPulled: r.notebooks.pulled,
      pdfsPulled: r.pdfs.pulled,
    })
  } catch (e) {
    console.warn('Cloud collections reconcile failed', e)
    // Still notify hooks so they re-read whatever local state exists
    emitCloudReconciled({ uid: next.uid })
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(isFirebaseConfigured)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const auth = getFirebaseAuth()
    if (!auth) {
      setLoading(false)
      return
    }

    // Surface redirect sign-in failures (mobile Chrome path)
    void getRedirectResult(auth).catch((e) => {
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
          setLoading(false)
          return
        }

        setSyncing(true)
        try {
          await runCloudHydrate(next)
        } catch (e) {
          console.warn(e)
          setError(
            'Could not sync your cloud progress. Using this device for now.',
          )
        } finally {
          setSyncing(false)
          setLoading(false)
        }
      })()
    })

    return () => unsub()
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
    try {
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ prompt: 'select_account' })
      if (prefersRedirectAuth()) {
        // Full-page redirect — syncing stays true until return (auth state change)
        await signInWithRedirect(auth, provider)
        return
      }
      await signInWithPopup(auth, provider)
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Sign-in failed'
      // Popup blocked → fall back to redirect once
      if (
        /popup|blocked|cancelled|canceled/i.test(msg) &&
        !prefersRedirectAuth()
      ) {
        try {
          const provider = new GoogleAuthProvider()
          provider.setCustomParameters({ prompt: 'select_account' })
          await signInWithRedirect(auth, provider)
          return
        } catch (e2) {
          setError(e2 instanceof Error ? e2.message : msg)
          setSyncing(false)
          return
        }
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
      await runCloudHydrate(next)
    } catch (e) {
      console.warn(e)
      setError('Sync failed. Check your connection and try again.')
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
