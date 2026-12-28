import { Link, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useId, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { useProgress } from '../hooks/useProgress'
import { AppNavLink } from './AppNavLink'
import { AuthBar } from './AuthBar'
import { GlobalSearch } from './GlobalSearch'
import {
  QuickScratchpad,
  useQuickScratchpadShortcut,
} from './QuickScratchpad'
import { ScrollToTop } from './ScrollToTop'
import { ToastHost } from './ToastHost'
import { WeeklyDigestHost } from './WeeklyDigestHost'

const PRIMARY = [
  { to: '/', end: true, label: 'Home', short: 'Home' },
  { to: '/topics', end: false, label: 'Topics', short: 'Topics' },
  { to: '/notes', end: false, label: 'Notes', short: 'Notes' },
  { to: '/pdf', end: false, label: 'PDF', short: 'PDF' },
  { to: '/practice', end: false, label: 'Practice', short: 'Drill' },
  { to: '/youtube', end: false, label: 'YouTube', short: 'Watch' },
] as const

const MORE = [
  { to: '/prep', label: 'Prep lab' },
  { to: '/roadmap', label: 'Roadmap' },
  { to: '/compare', label: 'Compare' },
  { to: '/focus', label: 'Focus' },
] as const

const BOTTOM = [
  { to: '/', end: true, label: 'Home', icon: 'home' },
  { to: '/notes', end: false, label: 'Notes', icon: 'notes' },
  { to: '/practice', end: false, label: 'Drill', icon: 'prep' },
  { to: '/pdf', end: false, label: 'PDF', icon: 'pdf' },
  { to: '/youtube', end: false, label: 'Watch', icon: 'watch' },
] as const

function NavIcon({ name }: { name: (typeof BOTTOM)[number]['icon'] }) {
  const common = {
    width: 20,
    height: 20,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
  }
  switch (name) {
    case 'home':
      return (
        <svg {...common}>
          <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9.5Z" />
        </svg>
      )
    case 'notes':
      return (
        <svg {...common}>
          <path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
          <path d="M14 3v5h5M9 13h6M9 17h4" />
        </svg>
      )
    case 'watch':
      return (
        <svg {...common}>
          <rect x="3" y="6" width="18" height="13" rx="2.5" />
          <path d="m10 10 5 2.5L10 15v-5Z" fill="currentColor" stroke="none" />
        </svg>
      )
    case 'prep':
      return (
        <svg {...common}>
          <path d="M8 4h8a2 2 0 0 1 2 2v14l-6-3-6 3V6a2 2 0 0 1 2-2Z" />
        </svg>
      )
    case 'pdf':
      return (
        <svg {...common}>
          <path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
          <path d="M14 3v5h5" />
          <path d="M9 13h6M9 17h4" />
        </svg>
      )
  }
}

export function Layout() {
  const { stats, resetAll } = useProgress()
  const { user, syncing, error: syncError } = useAuth()
  const location = useLocation()
  const moreId = useId()
  const moreRef = useRef<HTMLDetailsElement>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const [scratchOpen, setScratchOpen] = useState(false)
  useQuickScratchpadShortcut(scratchOpen, setScratchOpen)

  const notesPad =
    location.pathname.startsWith('/notes/workspace') ||
    (location.pathname.includes('/youtube/capture') &&
      new URLSearchParams(location.search).get('pad') === '1')
  const studioShell =
    location.pathname === '/notes' ||
    location.pathname === '/youtube' ||
    location.pathname === '/youtube/notes'
  const notesStudioPage = location.pathname === '/notes'

  useEffect(() => {
    document.documentElement.classList.toggle('notes-pad-active', notesPad)
    document.documentElement.classList.toggle('notes-studio-active', studioShell)
    // Viewport-locked scroll only on /notes (not YouTube library chrome)
    document.documentElement.classList.toggle(
      'notes-studio-page',
      notesStudioPage,
    )
    return () => {
      document.documentElement.classList.remove('notes-pad-active')
      document.documentElement.classList.remove('notes-studio-active')
      document.documentElement.classList.remove('notes-studio-page')
    }
  }, [notesPad, studioShell, notesStudioPage])

  const moreActive = MORE.some(
    (item) =>
      location.pathname === item.to ||
      location.pathname.startsWith(`${item.to}/`),
  )

  useEffect(() => {
    setMoreOpen(false)
    const el = moreRef.current
    if (el) el.open = false
  }, [location.pathname])

  useEffect(() => {
    if (!moreOpen) return
    const onPointer = (e: MouseEvent) => {
      if (!moreRef.current?.contains(e.target as Node)) {
        setMoreOpen(false)
        if (moreRef.current) moreRef.current.open = false
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false)
        if (moreRef.current) moreRef.current.open = false
      }
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [moreOpen])

  if (notesPad) {
    return (
      <div className="app-shell notes-pad-shell">
        <ScrollToTop />
        <main className="main notes-pad-main">
          <Outlet />
        </main>
        <QuickScratchpad
          open={scratchOpen}
          onClose={() => setScratchOpen(false)}
        />
        <ToastHost />
      </div>
    )
  }

  return (
    <div className={`app-shell${studioShell ? ' notes-studio-shell' : ''}`}>
      <ScrollToTop />
      <div className="bg-atmosphere" aria-hidden />
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand">
            <span className="brand-mark">EP</span>
            <span className="brand-text">
              <strong>ExamPulse</strong>
              <em>
                {user?.displayName
                  ? `${user.displayName.split(' ')[0]} · OBC track`
                  : 'OBC · ECE/SDE · Officer track'}
              </em>
            </span>
          </Link>

          <nav
            className={`nav-rail nav-desktop${studioShell ? ' nav-rail--segmented' : ''}`}
            aria-label="Primary"
          >
            <div className="nav-rail-links">
              {PRIMARY.map((item) => (
                <AppNavLink key={item.to} to={item.to} end={item.end}>
                  {item.label}
                </AppNavLink>
              ))}
              <details
                ref={moreRef}
                className={`nav-more${moreActive ? ' has-active' : ''}`}
                open={moreOpen}
                onToggle={(e) =>
                  setMoreOpen((e.target as HTMLDetailsElement).open)
                }
              >
                <summary aria-controls={moreId}>
                  More
                  <span className="nav-more-caret" aria-hidden />
                </summary>
                <div id={moreId} className="nav-more-panel" role="menu">
                  {MORE.map((item) => (
                    <AppNavLink
                      key={item.to}
                      to={item.to}
                      className="nav-more-item"
                    >
                      {item.label}
                    </AppNavLink>
                  ))}
                </div>
              </details>
            </div>
          </nav>

          <div className="topbar-aside">
            <GlobalSearch />
            <div className="pulse-meter" aria-label="Today’s pulse">
              <span className="pulse-pct">{stats.pct}%</span>
              <span className="pulse-sep" aria-hidden />
              <span>{stats.minutesToday}m</span>
              <span className="pulse-sep" aria-hidden />
              <span className="pulse-streak" title="Streak">
                {stats.streak}d
              </span>
            </div>
            <AuthBar />
            <button
              type="button"
              className={`qs-launch${scratchOpen ? ' on' : ''}`}
              title="Quick Scratchpad (⌘.)"
              aria-label="Quick Scratchpad"
              aria-pressed={scratchOpen}
              onClick={() => setScratchOpen((v) => !v)}
            >
              <span className="qs-launch-bolt" aria-hidden>
                ⚡
              </span>
              <kbd>⌘.</kbd>
            </button>
            {studioShell ? (
              <span
                className={`ns-sync-pill${
                  syncError ? ' is-error' : syncing ? ' is-busy' : ''
                }`}
                title={
                  syncError
                    ? syncError
                    : syncing
                      ? 'Syncing with cloud…'
                      : 'Cloud sync'
                }
              >
                {syncError ? 'Sync issue' : syncing ? 'Syncing' : 'Synced'}
              </span>
            ) : (
              <button
                type="button"
                className="ghost topbar-reset"
                onClick={resetAll}
                title="Reset all local progress"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="main">
        <Outlet />
      </main>
      <QuickScratchpad
        open={scratchOpen}
        onClose={() => setScratchOpen(false)}
      />
      <nav className="bottom-nav" aria-label="Primary">
        {BOTTOM.map((item) => (
          <AppNavLink key={item.to} to={item.to} end={item.end} className="bottom-nav-link">
            <NavIcon name={item.icon} />
            <span>{item.label}</span>
          </AppNavLink>
        ))}
      </nav>
      <ToastHost />
      <WeeklyDigestHost />
      <footer className="footer">
        <p>
          Data from your OBC target jobs canvas · Syllabus aligned with EduTap,
          Oliveboard, Adda247, GATE Academy patterns · Verify each official
          notification.
        </p>
      </footer>
    </div>
  )
}
