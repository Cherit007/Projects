import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { formatSyncCheck, runSyncCheck } from '../lib/syncCheck'
import { showToast } from '../utils/toastBus'

async function reportAfterSync() {
  try {
    const r = await runSyncCheck()
    const c = (n: number | null) => (n == null ? '?' : n)
    const cloudEmpty =
      (r.cloud.notes === 0 && r.local.notes > 0) ||
      (r.cloud.pdfs === 0 && r.local.pdfs > 0)
    const localBehind =
      (typeof r.cloud.notes === 'number' &&
        r.cloud.notes > r.local.notes) ||
      (typeof r.cloud.pdfs === 'number' && r.cloud.pdfs > r.local.pdfs)
    let hint = ''
    if (r.errors.length) hint = ' — tap Sync issue'
    else if (cloudEmpty)
      hint = ' — cloud empty: Sync again on the device that has the files'
    else if (localBehind) hint = ' — pull done; open Notes/PDFs to refresh list'
    showToast(
      `Here: ${r.local.videos} videos · ${r.local.notes} notes · ${r.local.pdfs} PDFs — Cloud: ${c(r.cloud.videos)} · ${c(r.cloud.notes)} · ${c(r.cloud.pdfs)}${hint}`,
    )
    return r
  } catch {
    return null
  }
}

export function AuthBar() {
  const {
    configured,
    user,
    loading,
    syncing,
    error,
    signInWithGoogle,
    signOutUser,
    syncNow,
  } = useAuth()

  if (!configured) {
    return (
      <div className="auth-bar">
        <Link className="btn ghost-btn auth-setup" to="/prep">
          Setup cloud login
        </Link>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="auth-bar">
        <span className="auth-muted">
          {syncing ? 'Syncing…' : 'Checking login…'}
        </span>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="auth-bar">
        <button
          type="button"
          className="btn primary auth-login"
          onClick={() => void signInWithGoogle()}
          disabled={syncing}
        >
          <span className="auth-login-full">
            {syncing ? 'Signing in…' : 'Sign in with Google'}
          </span>
          <span className="auth-login-short">
            {syncing ? '…' : 'Sign in'}
          </span>
        </button>
        {error && (
          <button
            type="button"
            className="auth-error"
            title={error}
            onClick={() => window.alert(error)}
          >
            Sign-in issue
          </button>
        )}
      </div>
    )
  }

  const label = user.displayName?.split(' ')[0] || user.email || 'You'

  return (
    <div className="auth-bar">
      {user.photoURL ? (
        <img
          className="auth-avatar"
          src={user.photoURL}
          alt=""
          title={user.email ?? label}
          referrerPolicy="no-referrer"
        />
      ) : (
        <span className="auth-avatar fallback" title={user.email ?? label}>
          {label.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="auth-name" title={user.email ?? undefined}>
        {label}
        {syncing ? ' · syncing' : ''}
      </span>
      <button
        type="button"
        className="ghost auth-sync"
        disabled={syncing}
        title="Pull YouTube library, notes, and PDFs from cloud onto this device"
        onClick={() => {
          void (async () => {
            await syncNow()
            await reportAfterSync()
          })()
        }}
      >
        {syncing ? 'Syncing…' : 'Sync'}
      </button>
      {error && (
        <button
          type="button"
          className="auth-error"
          title={error}
          onClick={() => {
            void (async () => {
              const r = await runSyncCheck()
              const detail = r
                ? `${error}\n\n${formatSyncCheck(r)}`
                : error
              window.alert(detail)
            })()
          }}
        >
          Sync issue
        </button>
      )}
      <button
        type="button"
        className="ghost auth-signout"
        onClick={() => {
          if (
            typeof window !== 'undefined' &&
            !window.confirm('Sign out of ExamPulse on this device?')
          ) {
            return
          }
          void signOutUser()
        }}
        title="Sign out of ExamPulse on this device"
        aria-label="Sign out"
      >
        <span className="auth-signout-full">Sign out</span>
        <span className="auth-signout-short">Out</span>
      </button>
    </div>
  )
}
