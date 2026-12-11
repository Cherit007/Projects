import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'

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
          {syncing ? 'Syncing notes…' : 'Checking login…'}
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
          referrerPolicy="no-referrer"
        />
      ) : (
        <span className="auth-avatar fallback">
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
        title="Pull YouTube library, notes, and PDFs from cloud onto this phone"
        onClick={() => void syncNow()}
      >
        {syncing ? 'Syncing…' : 'Sync'}
      </button>
      <button type="button" className="ghost" onClick={() => void signOutUser()}>
        Sign out
      </button>
      {error && (
        <button
          type="button"
          className="auth-error"
          title={error}
          onClick={() => window.alert(error)}
        >
          Sync issue
        </button>
      )}
    </div>
  )
}
